<script setup lang="ts">
import type { SplitterHandleEntry, SplitterLanding } from './context'
import type { DragCallbacks } from './useSplitter'
import { injectSplitterContext, useSplitterEntry } from './context'
import { crossingHandles, useCrossingHandle } from './crossingHandles'

const props = defineProps<{
  /** Locks this handle only. `disabled` on the group locks every handle. */
  disabled?: boolean
  /** Defaults to the group's `handleLabel`. Name the region that the handle resizes. */
  ariaLabel?: string
}>()

const emit = defineEmits<{
  /** A drag of this handle starts (`true`) or ends (`false`). A press below 3px emits nothing. */
  dragging: [dragging: boolean]
}>()

defineSlots<{
  default?: (props: {
    dragging: boolean
    /** Where a drag of this handle that ends now puts the Panel below its minimum. */
    landing: SplitterLanding | undefined
  }) => any
}>()

const group = injectSplitterContext()
const { splitter } = group

const entry: SplitterHandleEntry = { kind: 'handle', el: null }
useSplitterEntry(group, entry, useTemplateRef<HTMLElement>('el'))

/** The Panel before this handle. */
const index = computed(() => group.handleIndex(entry))
const active = computed(() => index.value >= 0 && !props.disabled && !group.disabled())
const dragging = computed(() => splitter.draggedHandle.value === index.value)
const landing = computed(() => (dragging.value ? group.landing() : undefined))

/** With `lazy`, the dragged handle moves alone while the Panels keep their sizes. */
const style = computed(() => {
  const offset = dragging.value ? splitter.dragOffset.value : 0
  return offset ? { transform: `translate${group.orientation() === 'horizontal' ? 'X' : 'Y'}(${offset}px)` } : undefined
})

type AriaValues = Partial<Record<'aria-valuenow' | 'aria-valuemin' | 'aria-valuemax', number> & { 'aria-valuetext': string }>

/** The ARIA values describe the Panel before the handle, in whole percent. */
const values = computed<AriaValues>((previous) => {
  const panel = splitter.constraints.value?.[index.value]
  const size = splitter.layout.value?.[index.value]
  const next: AriaValues = panel && size != null
    ? {
        'aria-valuenow': Math.round(size),
        'aria-valuemin': Math.round(panel.collapsible ? panel.collapsedSize : panel.minSize),
        'aria-valuemax': Math.round(panel.maxSize),
        'aria-valuetext': splitter.collapsed(index.value) ? group.collapsedText() : undefined,
      }
    : {}
  // The Draft changes every frame of a drag, but the rounded values seldom do. The same
  // object keeps the handle from rendering again.
  const keys = ['aria-valuenow', 'aria-valuemin', 'aria-valuemax', 'aria-valuetext'] as const
  return previous && keys.every(key => previous[key] === next[key]) ? previous : next
})

/** Takes a press on this handle, and reports the start and the end of its drag. */
function startDrag(event: PointerEvent, callbacks: DragCallbacks = {}) {
  let started = false
  return splitter.startDrag(event, index.value, {
    onStart() {
      started = true
      emit('dragging', true)
      callbacks.onStart?.()
    },
    onEnd() {
      if (started) emit('dragging', false)
      callbacks.onEnd?.()
    },
  })
}

const crossing = useCrossingHandle({
  el: () => entry.el,
  orientation: group.orientation,
  active: () => active.value,
  start: event => startDrag(event),
})

/** Set while the pointer is where this handle crosses a handle of the other orientation. */
const crosses = ref(false)

function onPointermove(event: PointerEvent) {
  if (splitter.draggedHandle.value !== null) return
  crosses.value = active.value && crossingHandles(crossing, event.clientX, event.clientY).length > 0
}

/** Whether this handle set the cursor of the drag. The pressed handle owns it. */
let ownsCursor = false

function setCursor(cursor: string) {
  ownsCursor = true
  // On the root element, so the cursor stays while the pointer is over other content.
  document.documentElement.style.cursor = cursor
}

function clearCursor() {
  if (!ownsCursor) return
  ownsCursor = false
  document.documentElement.style.removeProperty('cursor')
}

onScopeDispose(clearCursor)

function onPointerdown(event: PointerEvent) {
  if (!active.value) return
  const others = crossingHandles(crossing, event.clientX, event.clientY)
  const cursor = others.length ? 'move' : group.orientation() === 'horizontal' ? 'col-resize' : 'row-resize'
  if (!startDrag(event, { onStart: () => setCursor(cursor), onEnd: clearCursor })) return
  // Each crossing handle drags its own group from the same press.
  others.forEach(other => other.start(event))
  // Stops text selection. It also stops the focus that a press gives, so the handle focuses
  // itself: the keyboard can then continue from where the pointer stopped.
  event.preventDefault()
  ;(event.currentTarget as HTMLElement).focus({ focusVisible: false } as FocusOptions)
}

function onKeydown(event: KeyboardEvent) {
  if (active.value) splitter.onHandleKeydown(event, index.value)
}
</script>

<template>
  <!--
    A separator controls the Panel before it, as the APG Window Splitter pattern describes. A
    horizontal group has vertical separators.
  -->
  <div
    ref="el"
    class="splitter-handle"
    data-slot="splitter-handle"
    role="separator"
    :tabindex="active ? 0 : undefined"
    :aria-orientation="group.orientation() === 'horizontal' ? 'vertical' : 'horizontal'"
    :aria-controls="group.panelId(index)"
    :aria-label="ariaLabel ?? group.handleLabel()"
    :aria-disabled="!active || undefined"
    v-bind="values"
    :data-dragging="dragging || undefined"
    :data-landing="landing"
    :data-crossing="crosses || undefined"
    :style="style"
    @pointermove="onPointermove"
    @pointerleave="crosses = false"
    @pointerdown="onPointerdown"
    @keydown="onKeydown"
  >
    <slot :dragging="dragging" :landing="landing" />
  </div>
</template>

<style scoped>
@reference "#main.css";

.splitter-handle {
  position: relative;
  flex: none;
  background: var(--splitter-handle-color);

  @apply touch-none select-none;

  &[aria-orientation='vertical'] {
    width: var(--splitter-handle-size);
    cursor: col-resize;
  }

  &[aria-orientation='horizontal'] {
    height: var(--splitter-handle-size);
    cursor: row-resize;
  }

  /* A larger hit area than the line that shows. */
  &::before {
    content: '';
    position: absolute;
    inset: calc(var(--splitter-hit-margin) * -1);
    z-index: 1;
  }

  &:hover,
  &[data-dragging],
  &:focus-visible {
    background: var(--splitter-handle-active-color);
  }

  &:focus-visible {
    outline: 2px solid var(--splitter-handle-active-color);
    outline-offset: 1px;
  }

  /* Where a row and a column of handles cross, a drag moves both. */
  &[data-crossing] {
    cursor: move;
  }

  &[aria-disabled] {
    @apply cursor-default;
  }
}

/* Forced colors, such as a Windows contrast theme, replace every background that is not a system color. */
@media (forced-colors: active) {
  .splitter-handle {
    --splitter-handle-color: CanvasText;
    --splitter-handle-active-color: Highlight;
  }
}
</style>
