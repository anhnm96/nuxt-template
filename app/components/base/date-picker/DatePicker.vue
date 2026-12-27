<script setup lang="ts">
import type { CalendarPeriod } from '~/components/base/calendar/utils'
import Calendar from '~/components/base/calendar/Calendar.vue'
import DateInput from './DateInput.vue'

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

const isOpen = ref(false)
const calendarRef = useTemplateRef('calendarRef')
useFocusInView(useTemplateRef<HTMLElement>('scrollBoxRef'))

const generatedId = useId()
const fieldId = computed(() => props.inputId ?? generatedId)
/** Named so the field's `aria-controls` can point at the grid it opens. */
const calendarId = computed(() => `${fieldId.value}-calendar`)

/**
 * The hand-off of the focus from the field to the grid. See `DateInput` for when it happens.
 */
async function enterCalendar() {
  isOpen.value = true
  // The popover must mount the Calendar first. `focus()` then waits for its own render.
  await nextTick()
  calendarRef.value?.focus()
}

/** `Calendar` uses `Date | null`. The date props in this app use `undefined`. */
const selected = computed<Date | null>({
  get: () => modelValue.value ?? null,
  set: value => (modelValue.value = value ?? undefined),
})
</script>

<template>
  <!--
    A Field Popover: the masked field owns `ArrowDown`/`ArrowUp` and keeps focus when the
    Calendar opens (ADR-0005). A bare `Popover` merges nothing onto its reference, so it
    never competes for either.
  -->
  <Popover v-model:open="isOpen" :disabled="disabled" slot-name="date-picker">
    <template #default="{ toggleShow }">
      <!-- An `id` in `$attrs` wins over the generated one. The attributes after `v-bind` win over `$attrs`. -->
      <DateInput
        :id="fieldId"
        v-bind="$attrs"
        v-model="modelValue"
        :period
        :separator
        :disabled
        :is-open
        :calendar-id
        @open="toggleShow(true)"
        @enter="enterCalendar"
      />
    </template>

    <template #popover="{ dismiss }">
      <!--
        The view that matches `period` is terminal. `Escape` therefore bubbles out of it and
        the Popover closes. A navigational panel consumes `Escape` to step back, and stops
        the propagation. See ADR-0005.
      -->
      <!-- In a short window the Calendar scrolls. -->
      <div ref="scrollBoxRef" class="popover-fit scrollbar-thin overflow-x-hidden overflow-y-auto overscroll-contain">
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
          @select="dismiss()"
        />
      </div>
    </template>
  </Popover>
</template>
