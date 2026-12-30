import type { ListOption, UseOptionListReturn } from '~/composables/list/useOptionList'

/** The Key of the select-all Row. A symbol, so it is never the Key of an Option. */
const SELECT_ALL_KEY = Symbol('select-all')

/** A Row that is not an Item, such as the select-all Row. It has no Item and no Value. */
export function syntheticRow<T>(key: symbol, label: string, disabled: boolean, id: string): ListOption<T> {
  return { item: undefined as T, key, value: undefined, label, keywords: [], disabled, id, group: '' }
}

/**
 * The select-all Row, for the `leading` option of `useOptionList`. There is no Row when the Search
 * Query matches nothing, so the empty state still shows.
 */
export function selectAllRow<T>(label: string | undefined, id: string, matched: ListOption<T>[]): ListOption<T> | null {
  if (!label || !matched.length) return null
  return syntheticRow(SELECT_ALL_KEY, label, matched.every(option => option.disabled), `${id}-opt-all`)
}

/** The state and the effect of the select-all Row, which `Select` and `Listbox` share. */
export function useSelectAll<T>(list: Pick<UseOptionListReturn<T>, 'matchedOptions' | 'isSelected' | 'keyOfValue'>) {
  const { matchedOptions, isSelected, keyOfValue } = list

  /** The Options that the Row selects: what the Search Query matches, and is enabled. */
  const covers = computed(() => matchedOptions.value.filter(option => !option.disabled))

  const allChecked = computed<boolean | 'mixed'>(() => {
    const count = covers.value.filter(isSelected).length
    if (count === 0) return false
    return count === covers.value.length ? true : 'mixed'
  })

  const isSelectAll = (option: ListOption<T>) => option.key === SELECT_ALL_KEY

  /** The checked state of a Row that is a checkbox over other Options. Other Rows give `undefined`. */
  function checkedState(option: ListOption<T>) {
    return isSelectAll(option) ? allChecked.value : undefined
  }

  /**
   * The Values after the user uses the Row: the Values of the Options it covers are added, or
   * removed when all of them are selected. Other selected Values stay.
   */
  function withAllToggled(values: readonly unknown[]) {
    if (allChecked.value === true) {
      const removed = new Set(covers.value.map(option => option.key))
      return values.filter((value) => {
        const key = keyOfValue(value)
        return key === null || !removed.has(key)
      })
    }
    return [...values, ...covers.value.filter(option => !isSelected(option)).map(option => option.value)]
  }

  return { isSelectAll, checkedState, withAllToggled }
}
