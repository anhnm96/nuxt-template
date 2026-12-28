<script setup lang="ts">
import { injectColumnResize } from './useColumnResize'

const props = defineProps<{
  /** The column that this handle resizes, from 0. Put the handle in that column's header cell. */
  index: number
  /** Name the column, for example "Company". */
  label: string
  /** Locks this handle only. `disabled` on `useColumnResize` locks every handle. */
  disabled?: boolean
}>()

const resize = injectColumnResize()
const el = useTemplateRef<HTMLElement>('el')

const active = computed(() => !props.disabled && !resize.disabled())
const dragging = computed(() => resize.draggedIndex.value === props.index)

type AriaValues = Record<'aria-valuenow' | 'aria-valuemin', number> & { 'aria-valuemax': number | undefined }

const ariaValues = computed<AriaValues>((previous) => {
  const { min, max } = resize.range(props.index)
  const next: AriaValues = {
    'aria-valuenow': Math.round(resize.pixels.value[props.index] ?? 0),
    'aria-valuemin': Math.round(min),
    'aria-valuemax': max === undefined ? undefined : Math.round(max),
  }
  // A drag changes the widths every frame, but the rounded values of most handles stay the
  // same. The same object keeps those handles from rendering again.
  const keys = ['aria-valuenow', 'aria-valuemin', 'aria-valuemax'] as const
  return previous && keys.every(key => previous[key] === next[key]) ? previous : next
})

/** The guide line spans the table. The handle measures this box against itself when a drag starts. */
const guideBox = ref({ top: 0, height: 0 })
const guide = computed(() => {
  if (!dragging.value) return null
  const offset = resize.guideOffset.value
  if (offset === null) return null
  return { top: `${guideBox.value.top}px`, height: `${guideBox.value.height}px`, transform: `translateX(calc(-50% + ${offset}px))` }
})

function clearCursor() {
  document.documentElement.style.removeProperty('cursor')
}

// Sync: a press and a release in one task would otherwise leave the cursor.
watch(dragging, (value) => {
  if (!value) clearCursor()
}, { flush: 'sync' })
onScopeDispose(() => dragging.value && clearCursor())

function onPointerdown(event: PointerEvent) {
  if (!active.value || !resize.startDrag(event, props.index)) return
  const table = resize.table.value
  if (table && el.value) {
    const tableRect = table.getBoundingClientRect()
    guideBox.value = { top: tableRect.top - el.value.getBoundingClientRect().top, height: tableRect.height }
  }
  // Stops text selection. It also stops the focus that a press gives, so this code focuses the
  // handle: the keyboard can then continue from where the pointer stopped.
  event.preventDefault()
  ;(event.currentTarget as HTMLElement).focus({ focusVisible: false } as FocusOptions)
  // On the root element, so the cursor stays while the pointer is over other content.
  document.documentElement.style.cursor = 'col-resize'
}

function onKeydown(event: KeyboardEvent) {
  if (active.value) resize.onHandleKeydown(event, props.index)
}
</script>

<template>
  <!--
    A separator controls the column whose header cell holds it, as the APG Window Splitter
    pattern describes. The values are that column's width in pixels.
  -->
  <div
    v-if="resize.resizable(index)"
    ref="el"
    class="column-resize-handle"
    data-slot="column-resize-handle"
    role="separator"
    :tabindex="active ? 0 : undefined"
    aria-orientation="vertical"
    :aria-label="label"
    :aria-disabled="!active || undefined"
    v-bind="ariaValues"
    :data-dragging="dragging || undefined"
    @pointerdown="onPointerdown"
    @keydown="onKeydown"
  >
    <!-- guide -->
    <div v-if="guide" class="column-resize-guide" data-slot="column-resize-guide" :style="guide" />
  </div>
</template>

<style scoped>
@reference "#main.css";

/*
  The header cell must be `position: relative` and must not clip: no `overflow: hidden` on it.
  Put an ellipsis on an element inside the cell instead.
*/
.column-resize-handle {
  position: absolute;
  inset-block: 0;
  inset-inline-end: 0;
  width: var(--column-resize-handle-size, 6px);
  translate: 50% 0;
  z-index: 1;
  cursor: col-resize;

  @apply touch-none select-none;

  &:dir(rtl) {
    translate: -50% 0;
  }

  &:hover,
  &[data-dragging],
  &:focus-visible {
    background: var(--column-resize-active-color, var(--color-primary));
  }

  &:focus-visible {
    outline: 2px solid var(--column-resize-active-color, var(--color-primary));
    outline-offset: 1px;
  }

  &[aria-disabled] {
    @apply cursor-default;

    background: none;
  }
}

.column-resize-guide {
  position: absolute;
  left: 50%;
  width: 2px;
  background: var(--column-resize-active-color, var(--color-primary));
  pointer-events: none;
}

/* Forced colors, such as a Windows contrast theme, replace every background that is not a system color. */
@media (forced-colors: active) {
  .column-resize-handle {
    --column-resize-active-color: Highlight;
  }
}
</style>
