import { flushPromises, mount } from '@vue/test-utils'
import { h } from 'vue'
import Collapsible from './Collapsible.vue'
import CollapsibleContent from './CollapsibleContent.vue'
import CollapsibleHeader from './CollapsibleHeader.vue'

function mountCollapsible(
  props: Record<string, unknown> = {},
  contentProps: Record<string, unknown> = {},
  headerProps: Record<string, unknown> = {},
) {
  return mount(Collapsible, {
    attachTo: document.body,
    props,
    slots: {
      default: () => [
        h(CollapsibleHeader, headerProps, {
          default: () => 'Title',
          leading: () => h('input', { type: 'checkbox' }),
        }),
        h(CollapsibleContent, contentProps, () => h('a', { href: '#x' }, 'link')),
      ],
    },
  })
}

function parts(wrapper: ReturnType<typeof mountCollapsible>) {
  return {
    trigger: wrapper.get<HTMLButtonElement>('[data-slot="collapsible-trigger"]'),
    content: wrapper.get<HTMLElement>('[data-slot="collapsible-content"]'),
  }
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('collapsible', () => {
  it('is closed and findable at first', () => {
    const { trigger, content } = parts(mountCollapsible())

    expect(trigger.attributes('aria-expanded')).toBe('false')
    expect(trigger.attributes('aria-controls')).toBe(content.attributes('id'))
    expect(content.attributes('hidden')).toBe('until-found')
  })

  // A button without a type submits the form that holds it.
  it('renders a button that does not submit a form', () => {
    expect(parts(mountCollapsible()).trigger.attributes('type')).toBe('button')
  })

  it('keeps its own state when the parent does not listen for the model', async () => {
    const wrapper = mountCollapsible({ open: true })
    const { trigger, content } = parts(wrapper)
    expect(content.attributes('hidden')).toBeUndefined()

    await trigger.trigger('click')
    await flushPromises()

    expect(trigger.attributes('aria-expanded')).toBe('false')
    expect(content.attributes('hidden')).toBe('until-found')
  })

  it('returns to closed after two clicks in one tick', async () => {
    const wrapper = mountCollapsible({ 'open': false, 'onUpdate:open': (open: boolean) => wrapper.setProps({ open }) })
    const { trigger } = parts(wrapper)

    trigger.element.click()
    trigger.element.click()
    await flushPromises()

    expect(trigger.attributes('aria-expanded')).toBe('false')
  })

  it('stays closed when the parent refuses the write', async () => {
    const wrapper = mountCollapsible({ 'open': false, 'onUpdate:open': () => {} })
    const { trigger } = parts(wrapper)

    await trigger.trigger('click')

    expect(wrapper.emitted('update:open')).toEqual([[true]])
    expect(trigger.attributes('aria-expanded')).toBe('false')
  })

  it('follows a disabled prop that changes after mount', async () => {
    const wrapper = mountCollapsible()
    const { trigger, content } = parts(wrapper)
    expect(wrapper.attributes('data-disabled')).toBeUndefined()

    await wrapper.setProps({ disabled: true })
    await trigger.trigger('click')

    expect(trigger.attributes('aria-disabled')).toBe('true')
    expect(trigger.attributes('aria-expanded')).toBe('false')
    expect(content.attributes('hidden')).toBe('')
  })

  it('moves focus to the trigger when it closes around the focused element', async () => {
    const wrapper = mountCollapsible({ open: true })
    const { trigger } = parts(wrapper)
    wrapper.get<HTMLAnchorElement>('a').element.focus()

    await wrapper.setProps({ open: false })

    expect(document.activeElement).toBe(trigger.element)
  })

  it('opens when find in page matches its content', async () => {
    const { trigger, content } = parts(mountCollapsible())

    await content.trigger('beforematch')
    await flushPromises()

    expect(trigger.attributes('aria-expanded')).toBe('true')
    expect(content.attributes('hidden')).toBeUndefined()
  })

  it('hides the content again when the parent refuses find in page', async () => {
    vi.useFakeTimers()
    const { content } = parts(mountCollapsible({ 'open': false, 'onUpdate:open': () => {} }))

    await content.trigger('beforematch')
    // The browser removes the attribute after the event.
    content.element.removeAttribute('hidden')
    await vi.runAllTimersAsync()

    expect(content.attributes('hidden')).toBe('until-found')
    vi.useRealTimers()
  })

  it('has a heading only with a level, and keeps other controls outside it', () => {
    expect(mountCollapsible().find('h1, h2, h3, h4, h5, h6').exists()).toBe(false)

    const heading = mountCollapsible({}, {}, { level: 4 }).get('h4')

    expect(heading.element.children).toHaveLength(1)
    expect(heading.element.firstElementChild?.tagName).toBe('BUTTON')
    expect(heading.find('input').exists()).toBe(false)
  })

  it('does not make its content a landmark', () => {
    expect(parts(mountCollapsible()).content.attributes('role')).toBeUndefined()
  })

  it('keeps aria-controls valid when the consumer sets an id on each part', () => {
    const { trigger, content } = parts(mountCollapsible({}, { id: 'details' }, { id: 'more' }))

    expect(trigger.attributes('id')).toBe('more')
    expect(content.find('#details').exists()).toBe(true)
    expect(trigger.attributes('aria-controls')).toBe(content.attributes('id'))
  })

  // Padding on the element that hides stays on screen while the section is closed.
  it('puts the class of the content inside the element that hides', () => {
    const { content } = parts(mountCollapsible({}, { class: 'p-4' }))

    expect(content.classes()).not.toContain('p-4')
    expect(content.get('[data-slot="collapsible-body"]').classes()).toContain('p-4')
  })
})
