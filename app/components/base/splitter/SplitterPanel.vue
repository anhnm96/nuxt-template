<script setup lang="ts">
import type { SplitterLanding, SplitterPanelEntry } from './context'
import type { SizeUnit } from '~/utils/splitterLayout'
import { injectSplitterContext, useSplitterEntry } from './context'

const props = withDefaults(defineProps<{
  /** The element id. It is also the key of the size before a collapse, so keep it stable. */
  id?: string
  /** The first size. Panels with no `defaultSize` share the rest evenly. */
  defaultSize?: number
  minSize?: number
  maxSize?: number
  collapsible?: boolean
  /** Must not be more than `minSize`. */
  collapsedSize?: number
  /** The unit of every size above. */
  sizeUnit?: SizeUnit
  as?: string
}>(), {
  as: 'div',
})

const emit = defineEmits<{
  collapse: []
  expand: []
}>()

defineSlots<{
  default?: (props: {
    /** In percent of the group. */
    size: number
    collapsed: boolean
    collapse: () => void
    expand: () => void
    /** In the Panel's `sizeUnit`. */
    resize: (size: number) => void
    /** Where a drag that ends now puts this Panel. Set only while it is below its minimum. */
    landing: SplitterLanding | undefined
  }) => any
}>()

const group = injectSplitterContext()
const { splitter } = group
const generatedId = useId()

const entry: SplitterPanelEntry = {
  kind: 'panel',
  id: props.id ?? generatedId,
  el: null,
  constraints: () => ({
    defaultSize: props.defaultSize,
    minSize: props.minSize,
    maxSize: props.maxSize,
    collapsible: props.collapsible,
    collapsedSize: props.collapsedSize,
    sizeUnit: props.sizeUnit,
  }),
  onCollapse: () => emit('collapse'),
  onExpand: () => emit('expand'),
}
useSplitterEntry(group, entry, useTemplateRef<HTMLElement>('el'))

const index = computed(() => group.panelIndex(entry))
const size = computed(() => splitter.layout.value?.[index.value])
const collapsed = computed(() => splitter.collapsed(index.value))
const landing = computed(() => (splitter.landing.value?.index === index.value ? group.landing() : undefined))

/** `flex-grow` carries the size, so a change of group size needs no work. */
const flex = computed(() => (size.value != null ? `${size.value} 1 0px` : group.fallbackFlex(index.value)))

const collapse = () => splitter.collapse(index.value)
const expand = () => splitter.expand(index.value)
const resize = (value: number) => splitter.resize(index.value, value)

defineExpose({ collapse, expand, resize })
</script>

<template>
  <component
    :is="as"
    :id="entry.id"
    ref="el"
    class="splitter-panel"
    data-slot="splitter-panel"
    :data-collapsed="collapsed || undefined"
    :data-landing="landing"
    :style="{ flex }"
  >
    <slot
      :size="size ?? 0"
      :collapsed="collapsed"
      :collapse="collapse"
      :expand="expand"
      :resize="resize"
      :landing="landing"
    />
  </component>
</template>

<style scoped>
@reference "#main.css";

.splitter-panel {
  @apply min-h-0 min-w-0 overflow-hidden;

  /* An iframe in a Panel would take the pointer from the drag. */
  [data-dragging] > & {
    pointer-events: none;
  }
}
</style>
