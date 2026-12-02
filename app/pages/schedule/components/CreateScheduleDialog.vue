<script setup lang="ts">
import type { RepeatForm } from '../utils/repeat-form'
import type { CalendarGroup, EditScope, ScheduleEvent, ScheduleEventInput } from '~/services/schedule'
import * as v from 'valibot'
import Dialog from '~/components/dialog/Dialog.vue'
import { API_DATE_FORMAT, EDIT_SCOPE } from '~/services/schedule'
import { useScheduleMutations } from '../composables/useScheduleMutations'
import { isSameRecurrence } from '../utils/recurrence'
import { describeRecurrence, recurrenceToRepeatForm, repeatFormToRecurrence } from '../utils/repeat-form'
import RecurrenceScopeDialog from './RecurrenceScopeDialog.vue'
import RepeatSettingsDialog from './RepeatSettingsDialog.vue'

const props = defineProps<{
  /** An event without an `id` is a draft, and the dialog creates it. */
  event: ScheduleEvent
  calendars: CalendarGroup[]
}>()

const emit = defineEmits<{
  afterLeave: []
  /** `true` after a save or a delete. */
  close: [value?: boolean]
}>()

const TITLE_MAX = 50
const DATE_FORMAT = 'YYYY-MM-DD'
const TIME_FORMAT = 'HH:mm'
/** The times that an all-day event gets when the user clears "All day". */
const DEFAULT_START_TIME = '09:00'
const DEFAULT_END_TIME = '10:00'

const { t } = useI18n()
const dialogStore = useDialogStore()
const mutations = useScheduleMutations()
const dialogRef = useTemplateRef('dialogRef')
const formEl = useTemplateRef('formEl')
const formId = useId()
const isDraft = !props.event.id
const isSeries = !!props.event.seriesId

const schema = toTypedSchema(v.pipe(
  v.object({
    title: v.pipe(
      v.string(),
      v.trim(),
      v.nonEmpty(t('schedule.validation.title_required')),
      v.maxLength(TITLE_MAX, t('schedule.validation.title_max', { max: TITLE_MAX })),
    ),
    startDate: v.pipe(v.string(), v.nonEmpty(t('schedule.validation.date_required'))),
    startTime: v.string(),
    endDate: v.pipe(v.string(), v.nonEmpty(t('schedule.validation.date_required'))),
    endTime: v.string(),
    allDay: v.boolean(),
    resourceId: v.pipe(v.string(), v.nonEmpty(t('schedule.validation.calendar_required'))),
  }),
  v.forward(
    v.partialCheck([['allDay'], ['startTime']], i => i.allDay || !!i.startTime, t('schedule.validation.time_required')),
    ['startTime'],
  ),
  v.forward(
    v.partialCheck([['allDay'], ['endTime']], i => i.allDay || !!i.endTime, t('schedule.validation.time_required')),
    ['endTime'],
  ),
  v.forward(
    v.partialCheck(
      [['allDay'], ['startDate'], ['endDate']],
      i => !i.allDay || i.endDate >= i.startDate,
      t('schedule.validation.end_date_before_start'),
    ),
    ['endDate'],
  ),
  // `YYYY-MM-DD` and `HH:mm` compare correctly as text.
  v.forward(
    v.partialCheck(
      [['allDay'], ['startDate'], ['startTime'], ['endDate'], ['endTime']],
      i => i.allDay || `${i.endDate} ${i.endTime}` > `${i.startDate} ${i.startTime}`,
      t('schedule.validation.end_before_start'),
    ),
    ['endTime'],
  ),
))

const start = $dayjs(props.event.start)
const end = $dayjs(props.event.end)
const allDay = !!props.event.allDay
const { values, errors, defineField, setFieldValue, handleSubmit, isSubmitting, submitCount, validate } = useForm({
  validationSchema: schema,
  initialValues: {
    title: props.event.title,
    startDate: start.format(DATE_FORMAT),
    startTime: allDay ? DEFAULT_START_TIME : start.format(TIME_FORMAT),
    endDate: end.format(DATE_FORMAT),
    endTime: allDay ? DEFAULT_END_TIME : end.format(TIME_FORMAT),
    allDay,
    resourceId: props.event.resourceId,
  },
})
const [title] = defineField('title')
const [allDayField] = defineField('allDay')
const [resourceId] = defineField('resourceId')

/** Cross-field rules use several fields. After a submit, a change to one field validates all of them again. */
function revalidate() {
  if (submitCount.value > 0) validate()
}

function toDateTime(date: string, time: string) {
  return $dayjs(`${date} ${time || '00:00'}`)
}

function toDate(date?: string) {
  return date ? $dayjs(date).toDate() : undefined
}

/** Moves the start. The end moves by the same amount, so the event keeps its length. */
function setStart(date: string, time: string) {
  const oldStart = toDateTime(values.startDate!, values.startTime!)
  const oldEnd = toDateTime(values.endDate!, values.endTime!)
  setFieldValue('startDate', date)
  setFieldValue('startTime', time)
  if (date && oldStart.isValid() && oldEnd.isValid() && (values.allDay || time)) {
    const newEnd = toDateTime(date, time).add(Math.max(0, oldEnd.diff(oldStart)), 'ms')
    setFieldValue('endDate', newEnd.format(DATE_FORMAT))
    setFieldValue('endTime', newEnd.format(TIME_FORMAT))
  }
  revalidate()
}

function setEnd(date: string, time: string) {
  setFieldValue('endDate', date)
  setFieldValue('endTime', time)
  revalidate()
}

// #region repeat
const repeatForm = shallowRef<RepeatForm | undefined>(
  props.event.recurrence && recurrenceToRepeatForm(props.event.recurrence, start.format(DATE_FORMAT)),
)
const repeatFlg = ref(!!repeatForm.value)

function translate(key: string, named: Record<string, unknown> = {}, plural?: number) {
  return plural === undefined ? t(key, named) : t(key, named, plural)
}

const repeatDescription = computed(() => repeatForm.value && values.startDate
  ? describeRecurrence(repeatFormToRecurrence(repeatForm.value, values.startDate), values.startDate, translate)
  : '')

async function onChangeRepeatFlg(value: boolean) {
  repeatFlg.value = value
  if (!value || repeatForm.value) return
  if (!(await openRepeatDialog())) {
    await nextTick()
    repeatFlg.value = false
  }
}

async function openRepeatDialog() {
  const res = await dialogStore.showDialog({
    component: markRaw(RepeatSettingsDialog),
    props: {
      initialValues: repeatForm.value,
      startDate: values.startDate!,
    },
  })
  if (res) repeatForm.value = res
  return res
}
// #endregion

function toInput(form: typeof values): ScheduleEventInput {
  const startAt = form.allDay ? $dayjs(form.startDate).startOf('day') : toDateTime(form.startDate!, form.startTime!)
  const endAt = form.allDay ? $dayjs(form.endDate).endOf('day') : toDateTime(form.endDate!, form.endTime!)
  return {
    title: form.title!,
    start: startAt.format(API_DATE_FORMAT),
    end: endAt.format(API_DATE_FORMAT),
    allDay: !!form.allDay,
    resourceId: form.resourceId!,
    recurrence: repeatFlg.value && repeatForm.value ? repeatFormToRecurrence(repeatForm.value, form.startDate!) : undefined,
  }
}

function askScope(action: 'edit' | 'delete', allowThis = true) {
  return dialogStore.showDialog({
    component: markRaw(RecurrenceScopeDialog),
    props: { action, allowThis },
  })
}

function closeWith(value: boolean) {
  emit('close', value)
  dialogRef.value?.setClose()
}

const onSubmit = handleSubmit(async (form) => {
  const changes = toInput(form)
  let scope: EditScope = EDIT_SCOPE.ALL
  if (isSeries) {
    const chosen = await askScope('edit', isSameRecurrence(changes.recurrence, props.event.recurrence))
    if (!chosen) return
    scope = chosen
  }
  try {
    if (isDraft) {
      await mutations.createEvent(changes)
    } else {
      await mutations.updateEvent({
        id: props.event.seriesId ?? props.event.id,
        scope,
        occurrenceDate: props.event.occurrenceDate,
        changes,
      })
    }
    closeWith(true)
  } catch {
    // The mutation shows the error. The dialog stays open, so the user can try again.
  }
}, ({ errors }) => {
  const order = ['title', 'startDate', 'startTime', 'endDate', 'endTime', 'resourceId']
  const first = order.find(field => field in errors)
  if (first) focusField(first)
})

function focusField(fieldName: string) {
  const el = formEl.value?.querySelector<HTMLElement>(`[data-field="${fieldName}"] :is(input, button)`)
  if (!el) return
  el.focus()
  el.scrollIntoView({ behavior: 'smooth', block: 'center' })
}

const isDeleting = ref(false)
async function onDelete() {
  let scope: EditScope = EDIT_SCOPE.ALL
  if (isSeries) {
    const chosen = await askScope('delete')
    if (!chosen) return
    scope = chosen
  } else {
    const confirmed = await dialogStore.showConfirm({
      severity: 'error',
      title: t('schedule.event_dialog.delete_confirm_title'),
      description: t('schedule.event_dialog.delete_confirm', { title: props.event.title }),
      confirmLabel: t('schedule.event_dialog.delete'),
    })
    if (!confirmed) return
  }
  isDeleting.value = true
  try {
    await mutations.deleteEvent({ id: props.event.seriesId ?? props.event.id, scope, occurrenceDate: props.event.occurrenceDate })
    closeWith(true)
  } catch {
    // The mutation shows the error. The dialog stays open.
  } finally {
    isDeleting.value = false
  }
}
</script>

<template>
  <Dialog
    ref="dialogRef"
    v-slot="{ setClose }"
    :title="t(isDraft ? 'schedule.event_dialog.create_title' : 'schedule.event_dialog.edit_title')"
    :pt="{ panel: { class: 'sm:max-w-xl sm:w-full' } }"
    persistent
    @after-leave="$emit('afterLeave')"
  >
    <form
      ref="formEl"
      class="relative flex flex-col overflow-auto"
      novalidate
      @submit="onSubmit"
    >
      <div class="p-wrapper space-y-4 overflow-auto py-4">
        <!-- title -->
        <div class="flex flex-col gap-1" data-field="title">
          <Label required :for="`title__${formId}`">{{ t('schedule.event_dialog.title') }}</Label>
          <input
            :id="`title__${formId}`"
            v-model="title"
            v-focus
            class="inputtext"
            :class="[errors.title && 'invalid']"
            name="title"
            autocomplete="off"
          >
          <TransitionHeight :show="!!errors.title">
            <p class="text-error">
              {{ errors.title }}
            </p>
          </TransitionHeight>
        </div>
        <!-- time range -->
        <div class="flex flex-col gap-1">
          <Label>{{ t('schedule.event_dialog.time') }}</Label>
          <!-- Each part names its column, so a hidden time leaves the next row in place. -->
          <div class="grid grid-cols-[auto_1fr_1fr] items-start gap-2">
            <span class="col-start-1 flex h-9 items-center text-muted">{{ t('schedule.event_dialog.start') }}</span>
            <!-- start date -->
            <div class="col-start-2 flex flex-col gap-1" data-field="startDate">
              <DatePicker
                :model-value="toDate(values.startDate)"
                :class="[errors.startDate && 'invalid']"
                :aria-label="t('schedule.event_dialog.start_date')"
                @update:model-value="setStart($event ? $dayjs($event).format(DATE_FORMAT) : '', values.startTime!)"
              />
              <TransitionHeight :show="!!errors.startDate">
                <p class="text-error">
                  {{ errors.startDate }}
                </p>
              </TransitionHeight>
            </div>
            <!-- start time -->
            <div v-show="!values.allDay" class="col-start-3 flex flex-col gap-1" data-field="startTime">
              <TimePicker
                :model-value="values.startTime"
                :class="[errors.startTime && 'invalid']"
                :minute-step="15"
                :aria-label="t('schedule.event_dialog.start_time')"
                @update:model-value="setStart(values.startDate!, $event)"
              />
              <TransitionHeight :show="!!errors.startTime">
                <p class="text-error">
                  {{ errors.startTime }}
                </p>
              </TransitionHeight>
            </div>
            <span class="col-start-1 flex h-9 items-center text-muted">{{ t('schedule.event_dialog.end') }}</span>
            <!-- end date -->
            <div class="col-start-2 flex flex-col gap-1" data-field="endDate">
              <DatePicker
                :model-value="toDate(values.endDate)"
                :class="[errors.endDate && 'invalid']"
                :aria-label="t('schedule.event_dialog.end_date')"
                @update:model-value="setEnd($event ? $dayjs($event).format(DATE_FORMAT) : '', values.endTime!)"
              />
              <TransitionHeight :show="!!errors.endDate">
                <p class="text-error">
                  {{ errors.endDate }}
                </p>
              </TransitionHeight>
            </div>
            <!-- end time -->
            <div v-show="!values.allDay" class="col-start-3 flex flex-col gap-1" data-field="endTime">
              <TimePicker
                :model-value="values.endTime"
                :class="[errors.endTime && 'invalid']"
                :minute-step="15"
                :aria-label="t('schedule.event_dialog.end_time')"
                @update:model-value="setEnd(values.endDate!, $event)"
              />
              <TransitionHeight :show="!!errors.endTime">
                <p class="text-error">
                  {{ errors.endTime }}
                </p>
              </TransitionHeight>
            </div>
          </div>
          <!-- options -->
          <div class="mt-1 flex flex-wrap items-center gap-4">
            <!-- all day -->
            <Checkbox
              v-model="allDayField"
              :label="t('schedule.event_dialog.all_day')"
              :label-props="{ class: 'w-fit' }"
              @update:model-value="revalidate"
            />
            <!-- repeat -->
            <div class="flex flex-wrap items-center space-x-1">
              <Checkbox
                :model-value="repeatFlg"
                :label="t('schedule.event_dialog.repeat')"
                :label-props="{ class: 'w-fit' }"
                @update:model-value="onChangeRepeatFlg($event as boolean)"
              />
              <div v-if="repeatFlg && repeatForm" class="flex flex-wrap items-center leading-tight">
                <button
                  type="button"
                  class="btn btn-link border-none py-0! leading-tight"
                  @click="openRepeatDialog"
                >
                  {{ t('schedule.event_dialog.change') }}
                </button>
                <p class="text-muted">
                  {{ repeatDescription }}
                </p>
              </div>
            </div>
          </div>
        </div>
        <!-- calendar -->
        <div class="flex flex-col gap-1" data-field="resourceId">
          <Label :for="`calendar__${formId}`" class="self-start">{{ t('schedule.event_dialog.calendar') }}</Label>
          <Select
            :id="`calendar__${formId}`"
            v-model="resourceId"
            searchable
            item-children="children"
            :items="calendars"
            :invalid="!!errors.resourceId"
            item-label="title" item-value="id" item-group="title"
          />
          <TransitionHeight :show="!!errors.resourceId">
            <p class="text-error">
              {{ errors.resourceId }}
            </p>
          </TransitionHeight>
        </div>
      </div>
      <!-- actions -->
      <div class="p-wrapper flex gap-2 border-t border-elevated py-4">
        <Button
          v-if="!isDraft"
          type="button"
          :loading="isDeleting"
          :disabled="isSubmitting"
          class="btn btn-text min-w-btn text-error"
          @click="onDelete"
        >
          {{ t('schedule.event_dialog.delete') }}
        </Button>
        <button
          type="button"
          class="btn btn-outline ml-auto min-w-btn"
          @click="setClose()"
        >
          {{ t('schedule.cancel') }}
        </button>
        <Button
          type="submit"
          :loading="isSubmitting"
          :disabled="isDeleting"
          class="btn btn-primary min-w-btn"
        >
          {{ t(isDraft ? 'schedule.event_dialog.create' : 'schedule.event_dialog.save') }}
        </Button>
      </div>
    </form>
  </Dialog>
</template>
