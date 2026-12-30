import type { MaybeRefOrGetter, Ref } from 'vue'
import type { UseOptionListReturn } from './useOptionList'

export interface UseListEndOptions {
  /**
   * Loads the next page into `items`. A promise keeps the list in the "loading more" state
   * until it settles. Omit it for a list that has no more pages.
   */
  loadMore?: MaybeRefOrGetter<(() => unknown) | undefined>
  list: Pick<UseOptionListReturn<unknown>, 'matchedOptions' | 'activeIndex' | 'lastReachableIndex'>
  /** The text that narrows the Options. A new Query starts a new list, which can load again. */
  query: MaybeRefOrGetter<string>
  isOpen: Ref<boolean>
  /**
   * The consumer already loads, through the `loading` prop of the host. A second request then
   * could arrive in the wrong order.
   */
  busy: MaybeRefOrGetter<boolean | undefined>
}

/**
 * Loads the next page of `items` when the user reaches the end of the Visible Options. `Select`
 * and `Autocomplete` share it. Terms in Title Case are defined in CONTEXT.md.
 *
 * The host owns the pending state, as `Tree` owns the loading state of a Node (ADR-0020): the
 * consumer gives a function that returns a promise, and writes the next page into `items`.
 * See `base/listbox/DESIGN.md` — "Loading more at the end".
 */
export function useListEnd(options: UseListEndOptions) {
  const isLoadingMore = ref(false)

  /**
   * The end of the list at the last request. The end of one list asks for its next page one time. A page
   * that adds no Options therefore ends the requests, until the Query or the Options change.
   */
  let requested: { count: number, lastKey: Key } | undefined
  let failed = false

  // At once: the end can be reached again in the same tick.
  watch(() => toValue(options.query), () => (requested = undefined), { flush: 'sync' })

  /**
   * Whether a call to `reachEnd` can start a request now. A view reads no layout while it is
   * false.
   */
  const canLoadMore = computed(() => !!toValue(options.loadMore)
    && options.isOpen.value && !isLoadingMore.value && !toValue(options.busy))

  /**
   * Call it when the end of the list is in view. `byUser` is `false` for a check that a render or
   * a settled load starts. Only the user asks again for a page that failed: a check after the
   * failure would otherwise ask at once, in a loop while the server fails.
   */
  function reachEnd(byUser: boolean) {
    if (!canLoadMore.value) return
    const matched = options.list.matchedOptions.value
    const count = matched.length
    // An empty list has no end to reach. Its first page is the host's `loading` state.
    if (count === 0) return
    // The Key too: a list can be replaced by another one of the same length.
    const lastKey = matched[count - 1]!.key
    const isSameEnd = requested?.count === count && requested.lastKey === lastKey
    if (isSameEnd && !(failed && byUser)) return
    requested = { count, lastKey }
    failed = false
    isLoadingMore.value = true
    Promise.resolve()
      .then(toValue(options.loadMore))
      // The consumer reports the error from `loadMore`, as `Tree` leaves it to `loadChildren`.
      .catch(() => (failed = true))
      .finally(() => (isLoadingMore.value = false))
  }

  /**
   * The end is reached on the last enabled Option. Disabled Options after it cannot take the
   * Active Option, so they do not delay the next page. A trailing Row is not an Option of
   * `items`, so the end is before it.
   */
  const isOnLast = () => {
    const index = options.list.activeIndex.value
    return index !== -1 && index === options.list.lastReachableIndex()
  }

  // An open, a new Query or a lost Active Option can also move it there. Those moves are not the
  // user's, so they do not ask again for a failed page.
  watch(options.list.activeIndex, () => isOnLast() && reachEnd(false))

  /**
   * The host calls it after a key or the pointer moves the Active Option, or after a key that
   * cannot move it past the last Option. On the last enabled Option it asks again for a failed
   * page.
   */
  function onUserMove() {
    if (isOnLast()) reachEnd(true)
  }

  return { isLoadingMore: readonly(isLoadingMore), canLoadMore, reachEnd, onUserMove }
}
