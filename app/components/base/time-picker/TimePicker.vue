<script setup lang="ts">
import type { SegmentValues } from '../segment-input/segmentModel'
import type { HourCycle, TimeFormat, TimeSegmentKey } from './timeSegments'
import { specsOf, textOf } from '../segment-input/segmentModel'
import { columnValues, hourCycleOf, parseTime, reachable, secondsOfDay, timeLayout, timeToValues, valuesToTime } from './timeSegments'

defineOptions({
  inheritAttrs: false,
})

const props = withDefaults(defineProps<{
  /** The interval between the hours in the hour column and for the arrow keys. */
  hourStep?: number
  /** The interval between the minutes in the minute column and for the arrow keys. */
  minuteStep?: number
  /** Defaults to the clock of `locale`. The model is always 24-hour. */
  hourCycle?: HourCycle
  /** Sets the order, the separators and the AM/PM names. Defaults to the i18n locale. */
  locale?: string
  /** Shows a second Segment. The model is then `HH:mm:ss`. */
  seconds?: boolean
  /** The earliest time, as `HH:mm`. An earlier time is invalid; the model is never changed. */
  min?: string
  /** The latest time, as `HH:mm`. A later time is invalid; the model is never changed. */
  max?: string
  /** Accessible names for the Segments and the columns. Defaults to the locale's names. */
  labels?: Partial<Record<TimeSegmentKey, string>>
  disabled?: boolean
  readonly?: boolean
}>(), { hourStep: 1, minuteStep: 1 })

/** A complete `HH:mm` (`HH:mm:ss` with `seconds`), or `''`. Never a Partial Entry. */
const time = defineModel<string>({ default: '' })

const { t, locale: i18nLocale } = useI18n()

const format = computed<TimeFormat>(() => {
  const locale = props.locale ?? i18nLocale.value
  return { locale, hourCycle: props.hourCycle ?? hourCycleOf(locale), seconds: props.seconds }
})
const layout = computed(() => timeLayout(format.value, {
  hourStep: props.hourStep,
  minuteStep: props.minuteStep,
  labels: props.labels,
}))
const specs = computed(() => specsOf(layout.value))
const parse = (text: string) => parseTime(text, format.value)

const open = ref(false)
const field = useTemplateRef('field')

// #region model
/**
 * The Segment values. They can hold a Partial Entry, such as an hour with no minute. `time`
 * carries only a complete time or `''`, so a schema never sees a Partial Entry.
 */
const values = ref<SegmentValues>(timeToValues(time.value, format.value))

const isEmpty = (next: SegmentValues) => Object.values(next).every(value => value === null)
function showModel() {
  values.value = timeToValues(time.value, format.value)
}

watch(values, (next) => {
  const complete = valuesToTime(next, format.value)
  if (complete !== null && complete !== time.value) time.value = complete
  else if (complete === null && isEmpty(next) && time.value !== '') time.value = ''
})

// A model value with seconds in a field without seconds is still the same time, so the
// comparison reads both through the same format. An empty model also clears a Partial Entry.
watch(time, (value) => {
  const wanted = valuesToTime(timeToValues(value, format.value), format.value)
  if (wanted !== valuesToTime(values.value, format.value) || (wanted === null && !isEmpty(values.value)))
    showModel()
})
watch(format, showModel)

/** A Partial Entry goes back to the model, so the field and the model agree again (ADR-0015). */
function onLeave() {
  open.value = false
  if (valuesToTime(values.value, format.value) === null && !isEmpty(values.value)) showModel()
}
// #endregion model

// #region range
const range = computed(() => ({ lo: secondsOfDay(props.min) ?? 0, hi: secondsOfDay(props.max) ?? 86399 }))
const hasRange = computed(() => props.min !== undefined || props.max !== undefined)

const invalid = computed(() => {
  const at = secondsOfDay(time.value)
  return at !== null && (at < range.value.lo || at > range.value.hi)
})
// #endregion range

// #region columns
/** The Segment that the columns mark. It keeps the last focused Segment after a leave. */
const activeKey = ref<string | null>(null)

const pickerId = useId()
/** Depends on the layout only, so a keystroke does not rebuild the options. */
const columns = computed(() => specs.value.map(spec => ({
  key: spec.key,
  label: spec.label,
  id: `${pickerId}-${spec.key}`,
  options: columnValues(spec, format.value).map(value => ({ value, text: textOf(spec, value) })),
})))

/** The options that no time in range can reach, as `key:value`. Empty without `min` and `max`. */
const unreachable = computed(() => {
  const keys = new Set<string>()
  if (!hasRange.value) return keys
  for (const column of columns.value) {
    for (const option of column.options) {
      if (!reachable({ ...values.value, [column.key]: option.value }, format.value, range.value))
        keys.add(`${column.key}:${option.value}`)
    }
  }
  return keys
})
const isDisabled = (key: string, value: number) => unreachable.value.has(`${key}:${value}`)

/** The column elements. Read only to scroll an option into view, so they are not reactive. */
const listEls: Record<string, HTMLElement | null> = {}

/**
 * Centres the selected option and scrolls at once, so the selection stays still while
 * `ArrowUp` moves the values under it. See DESIGN.md — The selection stays centred.
 */
function centreSelected(keys: string[]) {
  for (const key of keys) {
    const list = listEls[key]
    const column = columns.value.find(item => item.key === key)
    const index = column?.options.findIndex(option => option.value === values.value[key]) ?? -1
    const option = list?.children[index] as HTMLElement | undefined
    if (!list || !option) continue
    list.scrollTop = option.offsetTop - (list.clientHeight - option.offsetHeight) / 2
  }
}
watch(open, async (isOpen) => {
  if (!isOpen) return
  await nextTick()
  centreSelected(specs.value.map(spec => spec.key))
})
// Only the columns whose value changed scroll, because each scroll can force a layout.
watch(values, (next, previous) => {
  if (!open.value) return
  const changed = Object.keys(next).filter(key => next[key] !== previous[key])
  nextTick(() => centreSelected(changed))
})

/**
 * A pick sets one Segment and returns focus to it, so the next key acts on that Segment.
 * A disabled option keeps `aria-disabled` and not `disabled`: a press on a disabled button
 * may skip the column's `mousedown`, and focus would then leave the field.
 */
function pick(key: string, value: number) {
  if (isDisabled(key, value)) return
  values.value = { ...values.value, [key]: value }
  field.value?.focus(key)
}

function onKeydown(event: KeyboardEvent) {
  if (!event.altKey || (event.key !== 'ArrowDown' && event.key !== 'ArrowUp')) return
  event.preventDefault()
  open.value = event.key === 'ArrowDown' && !props.disabled && !props.readonly
}

function onClick() {
  if (!props.disabled && !props.readonly) open.value = true
}
// #endregion columns

defineExpose({
  /** Focuses the Segment with this key, such as `'minute'`, or the first Segment. */
  focus: (key?: string) => field.value?.focus(key),
  /** Empties every Segment. The model becomes `''`. */
  clear: () => field.value?.clear(),
})
</script>

<template>
  <!--
    A Field Popover: focus stays in the Segments, and the columns are a pointer aid. The
    Segments are spinbuttons, so the keyboard and screen readers need no popup. See
    DESIGN.md — The columns are a pointer aid.
    `id` in `$attrs` reaches the first Segment, because SegmentInput declares it as a prop.
  -->
  <Popover
    v-model:open="open"
    placement="bottom-start"
    slot-name="time-picker"
    :restore-focus="false"
    :disabled="disabled || readonly"
  >
    <template #default>
      <!-- trigger -->
      <SegmentInput
        v-bind="$attrs"
        ref="field"
        v-model="values"
        :layout="layout"
        :disabled="disabled"
        :readonly="readonly"
        :invalid="invalid"
        :empty-text="t('timepicker.empty')"
        :parse="parse"
        @focus-segment="activeKey = $event"
        @leave="onLeave"
        @click="onClick"
        @keydown="onKeydown"
      />
    </template>

    <template #popover>
      <!--
        `@mousedown.prevent` keeps focus in the Segments (CONTEXT.md — Field Popover). A press
        that moved focus would leave the field, and the leave would revert a Partial Entry.
      -->
      <!-- popover -->
      <div class="flex" @mousedown.prevent>
        <!-- `relative` makes the column the `offsetParent`, so `centreSelected` reads `offsetTop` from it. -->
        <!-- column -->
        <div
          v-for="column in columns"
          :id="column.id"
          :key="column.key"
          :ref="(el) => { listEls[column.key] = el as HTMLElement | null }"
          class="relative flex max-h-[200px] scrollbar-none flex-col overflow-y-auto border-elevated p-1 not-last:border-r"
          role="listbox"
          :aria-label="column.label"
        >
          <button
            v-for="option in column.options"
            :key="option.value"
            type="button"
            tabindex="-1"
            class="w-full rounded px-3 py-1.5 whitespace-nowrap tabular-nums not-aria-disabled:not-data-selected:hover:bg-elevated aria-disabled:opacity-40 data-selected:bg-primary data-selected:text-slate-900 data-focus:data-selected:ring-[3px] data-focus:data-selected:ring-ring forced-colors:data-selected:system-highlight"
            :data-selected="option.value === values[column.key] || undefined"
            :data-focus="activeKey === column.key || undefined"
            :data-value="option.text"
            role="option"
            :aria-selected="option.value === values[column.key]"
            :aria-disabled="isDisabled(column.key, option.value) || undefined"
            @click="pick(column.key, option.value)"
          >
            {{ option.text }}
          </button>
        </div>
      </div>
    </template>
  </Popover>
</template>
