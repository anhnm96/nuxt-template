import type { Ref } from 'vue'
import type { UseOptionListReturn } from './useOptionList'

export interface UseActiveFollowsSearchOptions {
  /** The Search Query. */
  query: Ref<string>
  /** Whether a search can move the Active Option now. A closed popup has none, for example. */
  canFollow: () => boolean
}

/**
 * A new Search Query puts the Active Option on the first enabled match. With a ranking `filterFn` that
 * is the best match, and `Enter` then selects what the user searched for and not an Option that was
 * Active before. An empty Search Query leaves the Active Option where it is.
 *
 * The Active Option stays on the first match until the user moves it. Under `externalFilter` the matches
 * arrive after the Search Query, and an Option that was first before can still be in them.
 *
 * `Select`, `Listbox` and each list of a `TransferList` use it. An `Autocomplete` does not: there a
 * search can leave no Active Option. See ADR-0012.
 */
export function useActiveFollowsSearch<T>(
  list: Pick<UseOptionListReturn<T>, 'visibleOptions' | 'activeKey' | 'firstReachableIndex' | 'navigate'>,
  { query, canFollow }: UseActiveFollowsSearchOptions,
) {
  let follows = false

  function moveToFirst() {
    // It reads the Search Query too: the watcher on the Options can run before the one that clears `follows`.
    if (!follows || !query.value.trim() || !canFollow()) return
    const index = list.firstReachableIndex()
    // The same first Option, as after a page that `loadMore` adds, keeps the list where it is.
    if (list.visibleOptions.value[index]?.key !== list.activeKey.value) list.navigate(index)
  }

  watch(query, (value) => {
    follows = !!value.trim()
    moveToFirst()
  })
  watch(list.visibleOptions, moveToFirst)

  return {
    /** The host calls it after a key or the pointer moves the Active Option. */
    onUserMove() {
      follows = false
    },
  }
}
