<script setup lang="ts">
import type { SegmentLayout, SegmentValues } from './segmentModel'
import type { SegmentItem } from './useSegmentInput'
import { digitsOf } from './segmentModel'
import { SEGMENTS_SLOT, useSegmentInput } from './useSegmentInput'

const props = withDefaults(defineProps<{
  layout: SegmentLayout
  /** Goes to the first Segment, so a `<label for>` focuses it. */
  id?: string
  disabled?: boolean
  readonly?: boolean
  /** Sets `aria-invalid` on every Segment and `data-invalid` on the root. */
  invalid?: boolean
  /** What a screen reader hears for an empty Segment. Pass it in the language of the page. */
  emptyText?: string
  /** Reads pasted text as values for every Segment. Without it, a paste does nothing. */
  parse?: (text: string) => SegmentValues | null
}>(), { emptyText: 'Empty' })

const emit = defineEmits<{
  /** A Segment took focus. */
  focusSegment: [key: string]
  /** Focus left every Segment. A switch to another window is not a leave. */
  leave: []
}>()

const values = defineModel<SegmentValues>({ default: () => ({}) })

const rootRef = useTemplateRef<HTMLElement>('rootRef')

const { items, focus, clear, on, rootOn } = useSegmentInput({
  layout: () => props.layout,
  values,
  root: rootRef,
  disabled: () => props.disabled,
  readonly: () => props.readonly,
  parse: () => props.parse,
  onFocusSegment: key => emit('focusSegment', key),
  onLeave: () => emit('leave'),
})

const firstKey = computed(() => items.value.find(item => item.kind === 'segment')?.key)

/** An Option Segment holds names such as 午前, so its width is in `em`, not in digits. */
function widthOf(segment: SegmentItem) {
  const { options } = segment.spec
  if (options) return `${Math.max(...options.map(name => name.length))}em`
  return `${digitsOf(segment.spec)}ch`
}

function segmentProps(segment: SegmentItem) {
  const { spec } = segment
  const key = segment.key
  return {
    'id': key === firstKey.value ? props.id : undefined,
    'type': 'text',
    'role': 'spinbutton',
    'aria-label': spec.label,
    'aria-valuenow': segment.value ?? undefined,
    'aria-valuemin': spec.min,
    'aria-valuemax': spec.max,
    'aria-valuetext': segment.empty ? props.emptyText : segment.text,
    'aria-invalid': props.invalid || undefined,
    'inputmode': spec.options ? 'text' as const : 'numeric' as const,
    'placeholder': '–'.repeat(spec.options ? 2 : digitsOf(spec)),
    'value': segment.text,
    'autocomplete': 'off',
    'autocorrect': 'off',
    'autocapitalize': 'off',
    'spellcheck': false,
    'disabled': props.disabled,
    'readonly': props.readonly,
    'data-slot': 'segment-input-segment',
    'data-type': key,
    'data-empty': segment.empty || undefined,
    'data-pending': segment.pending || undefined,
    'style': { width: widthOf(segment) },
    'onKeydown': (event: KeyboardEvent) => on.keydown(event, key),
    'onBeforeinput': (event: InputEvent) => on.beforeinput(event, key),
    'onInput': (event: Event) => on.input(event, key),
    'onCompositionend': (event: CompositionEvent) => on.compositionend(event, key),
    'onPaste': on.paste,
    'onFocus': (event: FocusEvent) => on.focus(event, key),
    'onFocusout': (event: FocusEvent) => on.focusout(event, key),
  }
}

/** Read twice per Segment, by the `segment` slot and by the fallback input, so built once. */
const propsByKey = computed(() => Object.fromEntries(
  items.value.filter(item => item.kind === 'segment').map(item => [item.key, segmentProps(item)]),
))

defineExpose({
  /** Focuses the Segment with this key, or the first Segment. */
  focus,
  /** Empties every Segment. */
  clear,
})
</script>

<template>
  <div
    ref="rootRef"
    role="group"
    data-slot="segment-input"
    class="segment-input flex items-center gap-2"
    :data-disabled="disabled || undefined"
    :data-readonly="readonly || undefined"
    :data-invalid="invalid || undefined"
    @mousedown="rootOn.mousedown"
    @click="rootOn.click"
  >
    <!--
      The literals are hidden from screen readers, which hear each Segment's name instead.
      The Segments always run left to right, as their digits do: an RTL page mirrors the box,
      not the value. See DESIGN.md — Direction.
    -->
    <!-- segments -->
    <div dir="ltr" :data-slot="SEGMENTS_SLOT" class="flex min-w-0 flex-1 items-center">
      <template v-for="item in items" :key="item.key">
        <span
          v-if="item.kind === 'literal'"
          aria-hidden="true"
          data-slot="segment-input-literal"
          data-type="literal"
          class="whitespace-pre text-muted"
        >
          <slot name="literal" :text="item.text">{{ item.text }}</slot>
        </span>
        <slot v-else name="segment" :segment="item" :props="propsByKey[item.key]">
          <input
            v-bind="propsByKey[item.key]"
            class="rounded-sm bg-transparent text-center tabular-nums caret-transparent outline-none placeholder:text-muted focus:bg-primary focus:text-slate-900 focus:placeholder:text-current/70 forced-colors:focus:system-highlight"
          >
        </slot>
      </template>
    </div>
    <!-- suffix -->
    <slot name="suffix" />
  </div>
</template>
