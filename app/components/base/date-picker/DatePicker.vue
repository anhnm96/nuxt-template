<script setup lang="ts">
import type { FactoryOpts } from 'imask'
import type { CalendarLabels } from '~/components/base/calendar/useCalendar'
import type { CalendarPeriod } from '~/components/base/calendar/utils'
import MaskedRange from 'imask/masked/range'
import Calendar from '~/components/base/calendar/Calendar.vue'
import { quarterIndexOf } from '~/components/base/calendar/utils'

// The root is the box of the Popover, which has `display: contents` and no role. A name or a class does
// nothing there, so the attributes go to the field.
defineOptions({ inheritAttrs: false })

/**
 * A date input. It shows a masked text field above a `Calendar`, for the `period` you set.
 *
 * `Calendar` supplies the grid. `Popover` supplies the open state, the position, the
 * click-outside behaviour and the focus restore. A control supplies none of them. See
 * DESIGN.md.
 *
 * This component has no time support. `Calendar` has no time support, and `granularity` is
 * reserved for `Calendar` in the react-aria sense. A `showTime` prop here would do nothing.
 */
const props = withDefaults(defineProps<{
  period?: CalendarPeriod
  minDate?: Date
  maxDate?: Date
  inputId?: string
  disabled?: boolean
  /** Between the parts of the typed value: `2026.09.14`. Also the mask's literal. */
  separator?: string
}>(), { period: 'date', separator: '.' })

/** The first day of the period. `Calendar` emits the same value. See ADR-0008. */
const modelValue = defineModel<Date | undefined>()

const { t } = useI18n()
const isOpen = ref(false)
const calendarRef = useTemplateRef('calendarRef')

const generatedId = useId()
const fieldId = computed(() => props.inputId ?? generatedId)
/** Named so the field's `aria-controls` can point at the grid it opens. */
const calendarId = computed(() => `${fieldId.value}-calendar`)

/**
 * Focus moves into the grid only when the user presses `ArrowDown` or `ArrowUp`.
 *
 * The popover must not take focus from the field when it opens. The field is the primary
 * control. The mask stays usable while the popover is open. If the grid takes focus when the
 * popover opens, a user who clicked the field to type a date sends their keystrokes to the
 * grid. A screen-reader user also moves off the input that they just reached, with no
 * gesture of their own. This is the combobox contract: the popup is visible, DOM focus stays
 * on the input, and an explicit arrow key moves focus into the popup.
 *
 * This component handles the arrow keys, and nothing else competes for them: `usePopover`
 * has no Trigger and therefore no keyboard of its own (ADR-0013). `Escape` still dismisses,
 * because the Popover owns that in every configuration. So this component controls the full
 * hand-off. It opens the Popover if the Popover is closed. Then it asks the Calendar for the
 * cell that must receive focus. See ADR-0001, and the same method in `Select`.
 */
async function handleFieldKeydown(event: KeyboardEvent) {
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
  if (props.disabled) return

  // This stops two effects: the caret moves to the end of the mask, and the page scrolls.
  event.preventDefault()

  isOpen.value = true
  // Two ticks are necessary while the popover opens: one for the Teleport, one for Calendar.
  await nextTick()
  await nextTick()
  calendarRef.value?.focus()
}

/** `Calendar` uses `Date | null`. The date props in this app use `undefined`. */
const selected = computed<Date | null>({
  get: () => modelValue.value ?? null,
  set: value => (modelValue.value = value ?? undefined),
})

const labels = computed<Partial<CalendarLabels>>(() => ({
  quarters: [1, 2, 3, 4].map(no => t('datepicker.quarter_no', { no })) as
    [string, string, string, string],
}))

// #region mask
/**
 * Zero-padded to `width`. The mask reads fixed-width blocks, so `2026.9.4` does not round
 * trip, and an unpadded three-digit year shifts every field one place: `new Date(500, 8, 14)`
 * renders as `5000.11.3_` rather than `0500.09.14`.
 */
const pad = (value: number, width = 2) => String(value).padStart(width, '0')

/**
 * The upper bound is 9999, not 2099. A consumer may use a sentinel year to mean "no end
 * date" — `DateRangePicker` writes 9999 — and a mask that clamps to 2099 does more than
 * show that year incorrectly. `MaskedInput` writes the clamped value back, so the model
 * itself becomes 2099 and the sentinel stops being recognised on the next load.
 */
const YEAR_BLOCK = { mask: MaskedRange, from: 1900, to: 9999, placeholderChar: 'Y' }
/**
 * The empty mask is the placeholder: `YYYY.MM.DD`, `YYYY.MM`, `YYYY.Q_`, `YYYY`. The mask
 * has `lazy: false`, so the field always has a value and a native `placeholder` never shows.
 */
const MONTH_BLOCK = { mask: MaskedRange, from: 1, to: 12, maxLength: 2, placeholderChar: 'M' }
const DAY_BLOCK = { mask: MaskedRange, from: 1, to: 31, maxLength: 2, placeholderChar: 'D' }

/**
 * One entry for each period: how the user types the field, and how text and `Date` convert.
 *
 * `format` and `parse` are explicit. They do not use the built-in `Date` handling in imask.
 * Every period except `date` has a shape that imask does not know. imask has no quarter
 * mask. Also, the parsed value must land on the first day of the period, to match the value
 * that the Calendar emits.
 *
 * The code parses the text by hand. It does not use `dayjs(text, format, true)`. This app
 * does not load the `customParseFormat` plugin. Without that plugin, strict parsing falls
 * back to the lenient parser of `Date` and accepts invalid text.
 */
function buildMasks(S: string): Record<CalendarPeriod, {
  pattern: string
  blocks: Record<string, unknown>
  format: (value: Date) => string
  parse: (text: string) => Date | undefined
}> {
  return {
    date: {
      pattern: `Y${S}m${S}d`,
      blocks: { Y: YEAR_BLOCK, m: MONTH_BLOCK, d: DAY_BLOCK },
      format: value => `${pad(value.getFullYear(), 4)}${S}${pad(value.getMonth() + 1)}${S}${pad(value.getDate())}`,
      parse: (text) => {
        const [year, month, day] = text.split(S).map(Number)
        if (!(year && month && day)) return undefined
        const parsed = new Date(year, month - 1, day)
        // This rejects 2026.02.31. `new Date` changes that date to a date in March.
        const isReal = parsed.getFullYear() === year
          && parsed.getMonth() === month - 1
          && parsed.getDate() === day
        return isReal ? parsed : undefined
      },
    },
    month: {
      pattern: `Y${S}m`,
      blocks: { Y: YEAR_BLOCK, m: MONTH_BLOCK },
      format: value => `${pad(value.getFullYear(), 4)}${S}${pad(value.getMonth() + 1)}`,
      parse: (text) => {
        const [year, month] = text.split(S).map(Number)
        if (!(year && month) || month > 12) return undefined
        return new Date(year, month - 1, 1)
      },
    },
    quarter: {
      pattern: `Y${S}Qn`,
      blocks: { Y: YEAR_BLOCK, n: { mask: MaskedRange, from: 1, to: 4 } },
      format: value => `${pad(value.getFullYear(), 4)}${S}Q${quarterIndexOf(value) + 1}`,
      parse: (text) => {
        const [year, quarter] = text.split(`${S}Q`)
        const yearNo = Number(year)
        const quarterNo = Number(quarter)
        if (!yearNo || !quarterNo) return undefined
        return new Date(yearNo, (quarterNo - 1) * 3, 1)
      },
    },
    year: {
      pattern: 'Y',
      blocks: { Y: YEAR_BLOCK },
      format: value => pad(value.getFullYear(), 4),
      parse: (text) => {
        const year = Number(text)
        if (!year) return undefined
        return new Date(year, 0, 1)
      },
    },
  }
}

/** Rebuilt when `separator` changes; the `:key` on the field remounts the mask with it. */
const masks = computed(() => buildMasks(props.separator))

const maskOptions = computed<FactoryOpts>(() => {
  const config = masks.value[props.period]
  return {
    lazy: false,
    overwrite: true,
    autofix: true,
    mask: Date,
    /*
      There is no `min` or `max` here. This is deliberate. imask refuses the last character
      of a value that is outside those bounds. A valid but out-of-range value then shows as
      `2026.01.0_`. ADR-0007 is explicit: the component keeps such a value and shows it. The
      component does not correct it. Two better places already hold the bounds. The Calendar
      disables the cells, and the schema validates the value. The mask controls the shape of
      the input.

      `min` and `max` could not work reliably in any case. `MaskedInput` reads `maskOptions`
      one time only. A later change to `minDate` never reaches the mask.
    */
    pattern: config.pattern,
    blocks: config.blocks,
    format: (value: Date | null) => (value ? config.format(value) : ''),
    parse: config.parse,
  } as unknown as FactoryOpts
})

// #endregion mask
</script>

<template>
  <!--
    A Field Popover: the masked field owns `ArrowDown`/`ArrowUp` and keeps focus when the
    Calendar opens (ADR-0005). A bare `Popover` merges nothing onto its reference, so it
    never competes for either.
  -->
  <Popover v-model:open="isOpen" :disabled="disabled" slot-name="date-picker">
    <!--
      The combobox roles, not just `aria-expanded`. `aria-expanded` is not supported on the
      implicit `textbox` role, so without `role="combobox"` a screen reader ignores it and
      the popup is never announced. This popup is the Calendar's `role="grid"`, so it says
      so rather than leaving a reader to assume a menu.

      `aria-controls` only while the popover is up, because the id it names does not exist
      otherwise — the same reason `SelectControl` gates its own.

      The attributes after `v-bind` win, so `$attrs` cannot change the wiring of the field.

      A click opens and never closes. A user clicks in an open field to put the caret in the
      text; `Escape`, a pick and a click outside close the popover.
    -->
    <template #default="{ toggleShow }">
      <MaskedInput
        v-bind="$attrs"
        :id="fieldId"
        :key="`${period}${separator}`"
        v-model="modelValue"
        bound="typed"
        role="combobox"
        aria-haspopup="grid"
        :aria-expanded="isOpen"
        :aria-controls="isOpen ? calendarId : undefined"
        :disabled
        :mask-options
        @click="toggleShow(true)"
        @keydown="handleFieldKeydown"
      />
    </template>

    <template #popover="{ dismiss }">
      <!--
        The view that matches `period` is terminal. `Escape` therefore bubbles out of it and
        the Popover closes. A navigational panel consumes `Escape` to step back, and stops
        the propagation. See ADR-0005.
      -->
      <!--
        After focus is inside the popover, `Tab` cycles the tab ring of the popover: the six
        nav buttons and the one roving cell. Focus does not move to the page behind the open
        popup. The trap is inert while focus is still in the field, because its listener is
        on the Calendar. `Tab` from the field moves focus in the usual way.

        Use `.manual` because the default takes focus on mount. That default is correct for
        a modal dialog and incorrect here. The field must keep focus when the popover opens.
        Use `.no-restore` because the Popover restores focus itself, only when focus is in
        the grid at close. The trap's own restore would also pull focus back into the field
        after a click on empty page space.
      -->
      <Calendar
        :id="calendarId"
        ref="calendarRef"
        v-model="selected"
        v-trap-focus.manual.no-restore
        :period
        :min-date
        :max-date
        :disabled
        :labels
        @select="dismiss()"
      />
    </template>
  </Popover>
</template>
