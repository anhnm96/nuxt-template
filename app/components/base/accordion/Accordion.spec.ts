import { mount } from '@vue/test-utils'
import { h } from 'vue'
import Collapsible from '../collapsible/Collapsible.vue'
import CollapsibleContent from '../collapsible/CollapsibleContent.vue'
import CollapsibleHeader from '../collapsible/CollapsibleHeader.vue'
import Accordion from './Accordion.vue'
import AccordionItem from './AccordionItem.vue'

function item(value: string, content: () => unknown = () => value) {
  return h(AccordionItem, { key: value, value }, () => [
    h(CollapsibleHeader, null, () => value),
    h(CollapsibleContent, null, content),
  ])
}

function mountAccordion(props: Record<string, unknown> = {}, items = () => [item('a'), item('b')]) {
  return mount(Accordion, { props, slots: { default: items } })
}

function triggers(wrapper: ReturnType<typeof mountAccordion>) {
  return wrapper.findAll<HTMLButtonElement>('[data-slot="collapsible-trigger"]')
}

function open(wrapper: ReturnType<typeof mountAccordion>) {
  return triggers(wrapper).filter(t => t.attributes('aria-expanded') === 'true').map(t => t.text())
}

describe('accordion', () => {
  it('keeps one item open', async () => {
    const wrapper = mountAccordion()

    await triggers(wrapper)[0]!.trigger('click')
    await triggers(wrapper)[1]!.trigger('click')
    expect(open(wrapper)).toEqual(['b'])

    await triggers(wrapper)[1]!.trigger('click')
    expect(open(wrapper)).toEqual([])
  })

  it('keeps every open item under multiple', async () => {
    const wrapper = mountAccordion({ multiple: true })

    await triggers(wrapper)[0]!.trigger('click')
    await triggers(wrapper)[1]!.trigger('click')

    expect(open(wrapper)).toEqual(['a', 'b'])
    expect(wrapper.emitted('update:expanded')!.at(-1)).toEqual([['a', 'b']])
  })

  it('keeps both of two writes in one tick', async () => {
    const wrapper = mountAccordion({ 'multiple': true, 'expanded': [], 'onUpdate:expanded': (keys: Key[]) => wrapper.setProps({ expanded: keys }) })

    triggers(wrapper)[0]!.element.click()
    triggers(wrapper)[1]!.element.click()
    await nextTick()

    expect(open(wrapper)).toEqual(['a', 'b'])
  })

  it('does not let the open item close when it is not collapsible', async () => {
    const wrapper = mountAccordion({ collapsible: false, expanded: ['a'] })

    await triggers(wrapper)[0]!.trigger('click')

    expect(open(wrapper)).toEqual(['a'])
    expect(triggers(wrapper)[0]!.attributes('aria-disabled')).toBe('true')
    // The open section is in use, so it must not look disabled.
    expect(triggers(wrapper)[0]!.attributes('data-disabled')).toBeUndefined()
    expect(triggers(wrapper)[1]!.attributes('aria-disabled')).toBeUndefined()
  })

  it('follows a disabled prop that changes after mount', async () => {
    const wrapper = mountAccordion()
    expect(wrapper.attributes('data-disabled')).toBeUndefined()

    await wrapper.setProps({ disabled: true })
    await triggers(wrapper)[0]!.trigger('click')

    expect(open(wrapper)).toEqual([])
    expect(triggers(wrapper)[0]!.attributes('aria-disabled')).toBe('true')
  })

  it('gives each header a heading of its level', () => {
    expect(mountAccordion().findAll('h3')).toHaveLength(2)
    expect(mountAccordion({ level: 2 }).findAll('h2')).toHaveLength(2)
  })

  it('makes the content a region unless several items can be open', async () => {
    const wrapper = mountAccordion()
    const [heading, region] = [wrapper.get('h3'), wrapper.get('[role="region"]')]
    expect(region.attributes('aria-labelledby')).toBe(heading.attributes('id'))

    await wrapper.setProps({ multiple: true })

    expect(wrapper.find('[role="region"]').exists()).toBe(false)
  })

  it('does not take over a Collapsible inside an item', async () => {
    const wrapper = mountAccordion({ expanded: ['a'] }, () => [
      item('a', () => h(Collapsible, null, () => h(CollapsibleHeader, null, () => 'inner'))),
    ])

    await triggers(wrapper)[1]!.trigger('click')

    expect(open(wrapper)).toEqual(['a', 'inner'])
    expect(wrapper.emitted('update:expanded')).toBeUndefined()
  })

  // The match moves if the other item closes after the browser scrolled to it.
  it('closes the other item at once when find in page opens one', async () => {
    const wrapper = mountAccordion({ expanded: ['a'] })
    const [first, second] = wrapper.findAll('[data-slot="collapsible-content"]')

    second!.element.dispatchEvent(new Event('beforematch'))
    await nextTick()

    expect(open(wrapper)).toEqual(['b'])
    expect(first!.attributes('hidden')).toBe('until-found')
  })

  it('throws for an item with no Accordion', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})

    expect(() => mount(AccordionItem)).toThrow('must be used within `Accordion`')
  })
})
