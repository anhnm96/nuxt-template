<script setup lang="ts">
import type { SplitterEntry, SplitterHandleEntry, SplitterPanelEntry } from './context'
import type { SplitterOrientation } from './useSplitter'
import { provideSplitterContext } from './context'
import { useSplitter } from './useSplitter'

const props = withDefaults(defineProps<{
  orientation?: SplitterOrientation
  /** Locks the Layout. Handles are not focusable and do not move. */
  disabled?: boolean
  /** How far an arrow key moves a handle, in percent of the group. */
  keyboardStep?: number
  /** The accessible name of a handle that has no `aria-label` of its own. */
  handleLabel?: string
  /**
   * Saves the Layout in `localStorage` under this id, and restores it after mount. A
   * `v-model:layout` that fits the Panels has priority over the saved Layout.
   */
  autoSaveId?: string
  /** `aria-valuetext` of a handle whose Panel is collapsed. Pass `$t()` output to translate. */
  collapsedText?: string
  /**
   * During a drag, only the handle moves, and the Panels resize on release. Use it when the
   * Panels are expensive to lay out, such as a large table or an editor.
   */
  lazy?: boolean
  as?: string
}>(), {
  orientation: 'horizontal',
  keyboardStep: 10,
  handleLabel: 'Resize',
  collapsedText: 'Collapsed',
  as: 'div',
})

const emit = defineEmits<{
  collapse: [index: number]
  expand: [index: number]
}>()

defineSlots<{
  default?: (props: {
    /** The committed Layout. It does not follow a drag, so a drag does not render the slot again. */
    layout: readonly number[] | null
  }) => any
}>()

/** In percent, one size per Panel. Changes when a drag ends and on each keyboard change. */
const model = defineModel<number[]>('layout')

const root = useTemplateRef<HTMLElement>('root')

// The Panels and the handles in document order. See `useSplitterEntry` in `context.ts`.
const entries = shallowRef<SplitterEntry[]>([])
const panels = computed(() => entries.value.filter((entry): entry is SplitterPanelEntry => entry.kind === 'panel'))
const panelConstraints = computed(() => panels.value.map(panel => panel.constraints()))

let mounted = false
onMounted(() => {
  mounted = true
})

// A keyed `v-for` moves Panels and handles without a new mount, so each render sorts them again.
onUpdated(() => {
  const sorted = [...entries.value].sort((a, b) => (follows(a, b) ? 1 : follows(b, a) ? -1 : 0))
  if (sorted.some((entry, index) => entry !== entries.value[index])) entries.value = sorted
})

function follows(entry: SplitterEntry, other: SplitterEntry) {
  return !!entry.el && !!other.el && !!(entry.el.compareDocumentPosition(other.el) & Node.DOCUMENT_POSITION_PRECEDING)
}

/** An entry with an element goes before the first entry that follows it in the document. */
function register(entry: SplitterEntry) {
  const next = entry.el ? entries.value.findIndex(other => follows(other, entry)) : -1
  const at = next < 0 ? entries.value.length : next
  entries.value = [...entries.value.slice(0, at), entry, ...entries.value.slice(at)]
  return () => {
    entries.value = entries.value.filter(other => other !== entry)
  }
}

const splitter = useSplitter({
  panels: panelConstraints,
  keys: () => panels.value.map(panel => panel.id),
  orientation: () => props.orientation,
  keyboardStep: () => props.keyboardStep,
  autoSaveId: () => props.autoSaveId,
  disabled: () => props.disabled,
  lazy: () => props.lazy,
  root,
  handles: () => entries.value.flatMap(entry => (entry.kind === 'handle' && entry.el ? [entry.el] : [])),
  model,
  onCollapse(index) {
    panels.value[index]?.onCollapse()
    emit('collapse', index)
  },
  onExpand(index) {
    panels.value[index]?.onExpand()
    emit('expand', index)
  },
})

function handleIndex(entry: SplitterHandleEntry) {
  const position = entries.value.indexOf(entry)
  if (position < 0) return -1
  const before = entries.value.slice(0, position).filter(other => other.kind === 'panel').length
  return before > 0 && before < panels.value.length ? before - 1 : -1
}

/**
 * Before the first Layout, the flex values that come nearest to it. This happens only while a
 * pixel constraint waits for the group size, which includes the server render. A pixel Panel
 * gets its `defaultSize` as a fixed basis. The percent Panels share the rest: those with a
 * `defaultSize` in that ratio, and the others evenly in what is left of 100.
 */
const fallbackFlex = computed(() => {
  const all = panelConstraints.value
  const percent = all.filter(panel => panel.sizeUnit !== 'px')
  const given = percent.reduce((sum, panel) => sum + (panel.defaultSize ?? 0), 0)
  const unsized = percent.filter(panel => panel.defaultSize == null).length
  const share = unsized ? Math.max(0, 100 - given) / unsized : 0
  return all.map((panel) => {
    if (panel.sizeUnit === 'px') return panel.defaultSize != null ? `0 0 ${panel.defaultSize}px` : '1 1 0px'
    return `${panel.defaultSize ?? share} 1 0px`
  })
})

const landing = computed(() => {
  const value = splitter.landing.value
  return value ? (value.collapsed ? 'collapsed' : 'expanded') : undefined
})

provideSplitterContext({
  splitter,
  orientation: () => props.orientation,
  disabled: () => props.disabled,
  handleLabel: () => props.handleLabel,
  collapsedText: () => props.collapsedText,
  mounted: () => mounted,
  register,
  panelIndex: entry => panels.value.indexOf(entry),
  handleIndex,
  panelId: index => panels.value[index]?.id,
  // A Panel that mounts late has no index for one render, until it registers.
  fallbackFlex: index => fallbackFlex.value[index] ?? '1 1 0px',
  landing: () => landing.value,
})

defineExpose({
  collapse: (index: number) => splitter.collapse(index),
  expand: (index: number) => splitter.expand(index),
  /** In the Panel's `sizeUnit`. */
  resize: splitter.resize,
  /** The committed Layout, in percent. */
  layout: splitter.committed,
})
</script>

<template>
  <component
    :is="as"
    ref="root"
    class="splitter"
    data-slot="splitter"
    :data-orientation="orientation"
    :data-disabled="disabled || undefined"
    :data-lazy="lazy || undefined"
    :data-dragging="splitter.draggedHandle.value !== null || undefined"
    :data-landing="landing"
  >
    <slot :layout="splitter.committed.value" />
  </component>
</template>

<style scoped>
@reference "#main.css";

.splitter {
  --splitter-handle-size: 1px;
  --splitter-handle-color: var(--color-elevated);
  --splitter-handle-active-color: var(--color-primary);
  /* How far the hit area reaches past each side of the handle. A finger needs more. */
  --splitter-hit-margin: 4px;

  @variant pointer-coarse {
    --splitter-hit-margin: 12px;
  }

  @apply flex h-full w-full;

  &[data-orientation='vertical'] {
    @apply flex-col;
  }
}
</style>
