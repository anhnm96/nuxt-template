import type { Ref } from 'vue'
import type { ListOption } from './useOptionList'

/**
 * The selection of a host with a `multiple` prop. The model holds one Value or `null`, and with
 * `multiple` an array of Values. The rest of the host only sees a list of Values.
 */
export function useOptionSelection(model: Ref<any>, multiple: () => boolean) {
  /** Zero or one Value in single mode. The model can be `undefined`, for a host with no `v-model`. */
  const selectedValues = computed<unknown[]>(() => {
    const value = model.value
    // The model still holds one Value when `multiple` turns on.
    if (multiple() && Array.isArray(value)) return value
    return isNullish(value) ? [] : [value]
  })

  /** Writes a new array, or in single mode the first Value. An empty list clears the selection. */
  function setValues(values: unknown[]) {
    if (multiple()) model.value = values
    else model.value = values.length ? values[0] : null
  }

  /** The user chose an Option. In single mode it replaces the Value, and with `multiple` it toggles. */
  function select(option: ListOption<any>, keyOfValue: (value: unknown) => Key | null) {
    if (!multiple()) return setValues([option.value])
    const others = selectedValues.value.filter(value => keyOfValue(value) !== option.key)
    const wasSelected = others.length < selectedValues.value.length
    setValues(wasSelected ? others : [...others, option.value])
  }

  return { selectedValues, setValues, select }
}
