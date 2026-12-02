import type { EditScope, ScheduleEventInput, ScheduleListResponse } from '~/services/schedule'
import { createEvent, deleteEvent, updateEvent } from '~/services/schedule'

/** The first part of every schedule list query key. */
export const SCHEDULE_LIST_KEY = 'schedule-list'

interface UpdateVars {
  /** The series id for an occurrence, or the event id for a single event. */
  id: string
  scope: EditScope
  occurrenceDate?: string
  changes: ScheduleEventInput
}

interface MoveVars extends UpdateVars {
  /** The id of the shown occurrence, which the optimistic update moves. */
  shownId: string
}

/**
 * Writes schedule events and refetches the lists after each write.
 * A failed write shows an error toast. Its promise rejects, so a dialog can stay open after a failure.
 */
export function useScheduleMutations() {
  const { t } = useI18n()
  const toast = useToast()
  const queryCache = useQueryCache()

  function refetchLists() {
    return queryCache.invalidateQueries({ key: [SCHEDULE_LIST_KEY] })
  }

  function showError(key: string) {
    toast.show({ severity: 'error', title: t(key) })
  }

  const create = useMutation({
    mutation: (input: ScheduleEventInput) => createEvent(input),
    onError: () => showError('schedule.toast.save_failed'),
    onSettled: refetchLists,
  })

  const update = useMutation({
    mutation: ({ id, ...body }: UpdateVars) => updateEvent(id, body),
    onError: () => showError('schedule.toast.save_failed'),
    onSettled: refetchLists,
  })

  const deleteMutation = useMutation({
    mutation: ({ id, ...params }: { id: string, scope: EditScope, occurrenceDate?: string }) => deleteEvent(id, params),
    onError: () => showError('schedule.toast.delete_failed'),
    onSettled: refetchLists,
  })

  /**
   * Drag and resize. The shown occurrence moves at once; the refetch then corrects
   * the other occurrences of a series. A failure puts the cached lists back.
   */
  const move = useMutation({
    mutation: ({ id, shownId: _shownId, ...body }: MoveVars) => updateEvent(id, body),
    onMutate({ shownId, changes }) {
      const entries = queryCache.getEntries({ key: [SCHEDULE_LIST_KEY] })
      const snapshots = entries.map(entry => ({ key: entry.key, data: entry.state.value.data as ScheduleListResponse | undefined }))
      for (const { key, data } of snapshots) {
        if (!data) continue
        queryCache.setQueryData<ScheduleListResponse>(key, {
          ...data,
          events: data.events.map(e => (e.id === shownId ? { ...e, start: changes.start, end: changes.end } : e)),
        })
      }
      return { snapshots }
    },
    onError(_error, _vars, { snapshots }) {
      for (const { key, data } of snapshots ?? []) queryCache.setQueryData(key, data)
      showError('schedule.toast.move_failed')
    },
    onSettled: refetchLists,
  })

  return {
    createEvent: create.mutateAsync,
    updateEvent: update.mutateAsync,
    deleteEvent: deleteMutation.mutateAsync,
    moveEvent: move.mutateAsync,
  }
}
