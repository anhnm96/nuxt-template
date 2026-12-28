import type { ListOption } from './useOptionList'
import { useOptionSelection } from './useOptionSelection'

const option = (value: unknown) => ({ key: value, value }) as ListOption<unknown>
const keyOfValue = (value: unknown) => value as Key

describe('useOptionSelection', () => {
  it('holds one Value in single mode, and replaces it', () => {
    const model = ref<any>()
    const { selectedValues, select, setValues } = useOptionSelection(model, () => false)
    expect(selectedValues.value).toEqual([])
    select(option('a'), keyOfValue)
    select(option('b'), keyOfValue)
    expect(model.value).toBe('b')
    expect(selectedValues.value).toEqual(['b'])
    // The same Option again keeps the Value. Only `clearable` takes it away.
    select(option('b'), keyOfValue)
    expect(model.value).toBe('b')
    setValues([])
    expect(model.value).toBeNull()
  })

  it('toggles in a new array with `multiple`', () => {
    const before = ['a']
    const model = ref<any>(before)
    const { select, setValues } = useOptionSelection(model, () => true)
    select(option('b'), keyOfValue)
    expect(model.value).toEqual(['a', 'b'])
    select(option('a'), keyOfValue)
    expect(model.value).toEqual(['b'])
    expect(before).toEqual(['a'])
    setValues([])
    expect(model.value).toEqual([])
  })

  it('keeps the Value of the model when `multiple` turns on', () => {
    const multiple = ref(false)
    const model = ref<any>('a')
    const { selectedValues, select } = useOptionSelection(model, () => multiple.value)
    multiple.value = true
    expect(selectedValues.value).toEqual(['a'])
    select(option('b'), keyOfValue)
    expect(model.value).toEqual(['a', 'b'])
  })

  it('removes each copy of a Value that the parent gave two times', () => {
    const model = ref<any>(['a', 'b', 'a'])
    const { select } = useOptionSelection(model, () => true)
    select(option('a'), keyOfValue)
    expect(model.value).toEqual(['b'])
  })
})
