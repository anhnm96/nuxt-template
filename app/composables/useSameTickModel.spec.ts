import { mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import { useSameTickModel } from './useSameTickModel'

/** A component that adds to its list, as a Tree adds a Key. Two calls in one tick are two additions. */
function mountHost(answer: (value: string[], model: Ref<string[]>) => void) {
  let list!: Ref<string[]>
  const seen: string[][] = []
  const Child = defineComponent({
    props: { modelValue: { type: Array<string>, required: true } },
    emits: ['update:modelValue'],
    setup(props) {
      list = useSameTickModel(useModel(props, 'modelValue') as Ref<string[]>)
      watch(list, value => seen.push([...value]))
      return () => h('p', list.value.join())
    },
  })
  const model = ref<string[]>([])
  const wrapper = mount(defineComponent({
    render: () => h(Child, { 'modelValue': model.value, 'onUpdate:modelValue': (value: string[]) => answer(value, model) }),
  }))
  return { wrapper, model, seen, list, add: (value: string) => list.value = [...list.value, value] }
}

describe('useSameTickModel', () => {
  it('keeps two writes of one tick', async () => {
    const { wrapper, model, add } = mountHost((value, model) => model.value = value)
    add('a')
    add('b')
    await nextTick()
    expect(model.value).toEqual(['a', 'b'])
    expect(wrapper.text()).toBe('a,b')
  })

  it('takes the answer of a parent that changes the write', async () => {
    const { wrapper, list, add } = mountHost((value, model) => model.value = value.slice(0, 1))
    add('a')
    add('b')
    await nextTick()
    expect(list.value).toEqual(['a'])
    expect(wrapper.text()).toBe('a')
  })

  it('follows a parent that refuses the write, before a watcher of the component runs', async () => {
    const { wrapper, list, seen, add } = mountHost(() => {})
    add('a')
    expect(list.value).toEqual(['a'])
    await nextTick()
    expect(list.value).toEqual([])
    expect(wrapper.text()).toBe('')
    expect(seen).toEqual([])
  })

  it('follows a later change of the parent', async () => {
    const { model, list, add } = mountHost((value, model) => model.value = value)
    add('a')
    await nextTick()
    model.value = ['c']
    await nextTick()
    expect(list.value).toEqual(['c'])
  })

  it('keeps its own value without a parent', async () => {
    const list = useSameTickModel(ref(['a']))
    list.value = [...list.value, 'b']
    list.value = [...list.value, 'c']
    expect(list.value).toEqual(['a', 'b', 'c'])
    await nextTick()
    expect(list.value).toEqual(['a', 'b', 'c'])
  })
})
