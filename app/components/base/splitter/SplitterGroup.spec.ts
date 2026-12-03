import type { VueWrapper } from '@vue/test-utils'
import type { PropType } from 'vue'
import type { PanelConstraints } from '~/utils/splitterLayout'
import { mount } from '@vue/test-utils'
import SplitterGroup from './SplitterGroup.vue'
import SplitterHandle from './SplitterHandle.vue'
import SplitterPanel from './SplitterPanel.vue'

/** The group has no layout under happy-dom, so drags measure this stub: 1000px wide. */
const GROUP = 1000

interface TestPanel extends PanelConstraints {
  id?: string
  /** The `aria-label` of the handle after this Panel. */
  label?: string
  content?: (props: { size: number, collapsed: boolean }) => string
}

const CONTENT = ['first', 'second', 'third']

/**
 * Renders a group with a Panel per item and a handle between each two. Every prop other than
 * `items` goes to the group.
 */
const Harness = defineComponent({
  inheritAttrs: false,
  props: { items: { type: Array as PropType<TestPanel[]>, required: true } },
  setup(props, { attrs }) {
    return () => h(SplitterGroup, attrs, () => props.items.flatMap(({ id, label, content, ...constraints }, index) => [
      index ? h(SplitterHandle, { 'key': `handle-${id ?? index}`, 'aria-label': props.items[index - 1]!.label }) : null,
      h(SplitterPanel, { key: id ?? index, id, ...constraints }, {
        default: (slot: { size: number, collapsed: boolean }) => content ? content(slot) : CONTENT[index],
      }),
    ]))
  },
})

function setup(props: Record<string, unknown> = {}, items: TestPanel[] = [{ defaultSize: 30 }, {}]) {
  const wrapper = mount(Harness, { props: { items, ...props }, attachTo: document.body })
  const root = wrapper.find('[data-slot="splitter"]').element as HTMLElement
  root.getBoundingClientRect = () => ({ left: 0, top: 0, width: GROUP, height: GROUP, right: GROUP, bottom: GROUP, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect
  return wrapper
}

const group = (wrapper: VueWrapper<any>) => wrapper.findComponent(SplitterGroup)
const emitted = <T extends unknown[]>(wrapper: VueWrapper<any>, event: string) => group(wrapper).emitted<T>(event)
const draggingEvents = (wrapper: VueWrapper<any>, handle = 0) => wrapper.findAllComponents(SplitterHandle)[handle]!.emitted('dragging')
const handles = (wrapper: VueWrapper<any>) => wrapper.findAll('[data-slot="splitter-handle"]')
const panels = (wrapper: VueWrapper<any>) => wrapper.findAll('[data-slot="splitter-panel"]')
function grow(wrapper: VueWrapper<any>, index: number) {
  return Number.parseFloat((panels(wrapper)[index]!.element as HTMLElement).style.flex)
}
const lastLayout = (wrapper: VueWrapper<any>) => emitted<[number[]]>(wrapper, 'update:layout')?.at(-1)?.[0]

function press(wrapper: VueWrapper<any>, key: string, handle = 0, init: KeyboardEventInit = {}) {
  return handles(wrapper)[handle]!.trigger('keydown', { key, ...init })
}

/** A pointer event aimed at `window`, which is where usePointerDrag listens. */
function pointer(type: string, clientX: number) {
  const event = new Event(type) as Event & { pointerId: number, clientX: number, clientY: number }
  Object.assign(event, { pointerId: 1, clientX, clientY: 0 })
  window.dispatchEvent(event)
}

function pressHandle(wrapper: VueWrapper<any>, clientX: number, handle = 0) {
  return handles(wrapper)[handle]!.trigger('pointerdown', { button: 0, isPrimary: true, pointerId: 1, clientX, clientY: 0 })
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('layout', () => {
  it('renders the default sizes, and shares the rest', async () => {
    const wrapper = setup({}, [{ defaultSize: 20 }, {}, {}])
    await nextTick()
    expect([0, 1, 2].map(index => grow(wrapper, index))).toEqual([20, 40, 40])
    expect(handles(wrapper)).toHaveLength(2)
  })

  it('uses a model that fits, and writes no model for the first layout', async () => {
    const wrapper = setup({ layout: [60, 40] })
    await nextTick()
    expect(grow(wrapper, 0)).toBe(60)
    expect(emitted(wrapper, 'update:layout')).toBeUndefined()
  })

  it('ignores a model with the wrong number of sizes', () => {
    const wrapper = setup({ layout: [10, 20, 70] })
    expect(grow(wrapper, 0)).toBe(30)
  })

  it('fits a model to the constraints', async () => {
    const wrapper = setup({}, [{ minSize: 25 }, {}])
    // The group's props pass through the harness as attributes, which `setProps` does not type.
    await wrapper.setProps({ layout: [10, 90] } as Record<string, unknown>)
    expect(grow(wrapper, 0)).toBe(25)
  })

  it('fits the layout again when a constraint changes', async () => {
    const wrapper = setup({}, [{ defaultSize: 30 }, {}])
    await wrapper.setProps({ items: [{ defaultSize: 30, minSize: 40 }, {}] })
    expect(grow(wrapper, 0)).toBe(40)
    expect(lastLayout(wrapper)).toEqual([40, 60])
  })

  it('renders each panel in its slot, with its state', async () => {
    const wrapper = setup({}, [{ defaultSize: 30, collapsible: true, minSize: 20, content: ({ size, collapsed }) => `${size} ${collapsed}` }, {}])
    await nextTick()
    expect(panels(wrapper)[0]!.text()).toBe('30 false')
  })
})

describe('accessibility', () => {
  it('describes the panel before each handle', async () => {
    const wrapper = setup({}, [{ defaultSize: 30, minSize: 10, maxSize: 70, label: 'Sidebar' }, {}])
    await nextTick()
    const handle = handles(wrapper)[0]!
    expect(handle.attributes()).toMatchObject({
      'role': 'separator',
      'tabindex': '0',
      'aria-orientation': 'vertical',
      'aria-label': 'Sidebar',
      'aria-valuenow': '30',
      'aria-valuemin': '10',
      'aria-valuemax': '70',
      'aria-controls': panels(wrapper)[0]!.attributes('id'),
    })
  })

  it('gives a vertical group horizontal separators', () => {
    const wrapper = setup({ orientation: 'vertical' })
    expect(handles(wrapper)[0]!.attributes('aria-orientation')).toBe('horizontal')
  })

  it('says when the panel is collapsed', async () => {
    const wrapper = setup({}, [{ defaultSize: 30, collapsible: true, minSize: 20 }, {}])
    await press(wrapper, 'Enter')
    expect(handles(wrapper)[0]!.attributes('aria-valuetext')).toBe('Collapsed')
    expect(handles(wrapper)[0]!.attributes('aria-valuemin')).toBe('0')
  })
})

describe('keyboard', () => {
  it('moves the handle by the step on Left and Right', async () => {
    const wrapper = setup({ keyboardStep: 5 })
    await press(wrapper, 'ArrowRight')
    expect(lastLayout(wrapper)).toEqual([35, 65])
    await press(wrapper, 'ArrowLeft')
    await press(wrapper, 'ArrowLeft')
    expect(lastLayout(wrapper)).toEqual([25, 75])
  })

  it('uses Up and Down in a vertical group, and ignores Left and Right', async () => {
    const wrapper = setup({ orientation: 'vertical' })
    await press(wrapper, 'ArrowRight')
    expect(emitted(wrapper, 'update:layout')).toBeUndefined()
    await press(wrapper, 'ArrowDown')
    expect(lastLayout(wrapper)).toEqual([40, 60])
  })

  it('moves to the minimum on Home and to the maximum on End', async () => {
    const wrapper = setup({}, [{ defaultSize: 30, minSize: 10, maxSize: 80 }, {}])
    await press(wrapper, 'Home')
    expect(lastLayout(wrapper)).toEqual([10, 90])
    await press(wrapper, 'End')
    expect(lastLayout(wrapper)).toEqual([80, 20])
  })

  it('collapses on Home when the panel is collapsible', async () => {
    const wrapper = setup({}, [{ defaultSize: 30, minSize: 10, collapsible: true }, {}])
    await press(wrapper, 'Home')
    expect(lastLayout(wrapper)).toEqual([0, 100])
  })

  it('collapses and restores on Enter, and reports both', async () => {
    const wrapper = setup({}, [{ defaultSize: 30, minSize: 10, collapsible: true }, {}])
    await press(wrapper, 'Enter')
    expect(lastLayout(wrapper)).toEqual([0, 100])
    expect(emitted(wrapper, 'collapse')).toEqual([[0]])
    await press(wrapper, 'Enter')
    expect(lastLayout(wrapper)).toEqual([30, 70])
    expect(emitted(wrapper, 'expand')).toEqual([[0]])
  })

  it('collapses the panel after the handle on Enter when the panel before is not collapsible', async () => {
    const wrapper = setup({}, [{}, { defaultSize: 30, minSize: 10, collapsible: true }])
    await press(wrapper, 'Enter')
    expect(lastLayout(wrapper)).toEqual([100, 0])
  })

  it('moves the pressed handle when Enter acts on the panel after it', async () => {
    const wrapper = setup({}, [{ defaultSize: 30 }, { defaultSize: 30, minSize: 10, collapsible: true }, { defaultSize: 40 }])
    await press(wrapper, 'Enter')
    expect(lastLayout(wrapper)).toEqual([60, 0, 40])
    await press(wrapper, 'Enter')
    expect(lastLayout(wrapper)).toEqual([30, 30, 40])
  })

  it('collapses with one step at the minimum', async () => {
    const wrapper = setup({}, [{ defaultSize: 20, minSize: 20, collapsible: true }, {}])
    await press(wrapper, 'ArrowLeft')
    expect(lastLayout(wrapper)).toEqual([0, 100])
    await press(wrapper, 'ArrowRight')
    expect(lastLayout(wrapper)).toEqual([20, 80])
  })

  it('moves the focus between handles on F6 and Shift+F6, from the last to the first', async () => {
    const wrapper = setup({}, [{}, {}, {}])
    const [first, second] = handles(wrapper).map(handle => handle.element as HTMLElement)
    first!.focus()
    await press(wrapper, 'F6', 0)
    expect(document.activeElement).toBe(second)
    await press(wrapper, 'F6', 1)
    expect(document.activeElement).toBe(first)
    await press(wrapper, 'F6', 0, { shiftKey: true })
    expect(document.activeElement).toBe(second)
  })

  it('does nothing when disabled', async () => {
    const wrapper = setup({ disabled: true })
    expect(handles(wrapper)[0]!.attributes('tabindex')).toBeUndefined()
    await press(wrapper, 'ArrowRight')
    expect(emitted(wrapper, 'update:layout')).toBeUndefined()
  })
})

describe('pointer', () => {
  let frames: FrameRequestCallback[]
  beforeEach(() => {
    frames = []
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => frames.push(callback))
    vi.stubGlobal('cancelAnimationFrame', vi.fn())
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })
  const flushFrame = () => frames.splice(0).forEach(callback => callback(0))

  it('shows a draft during the drag, and commits it on release', async () => {
    const wrapper = setup()
    await pressHandle(wrapper, 300)
    pointer('pointermove', 400)
    expect(draggingEvents(wrapper)).toEqual([[true]])
    flushFrame()
    await nextTick()
    expect(grow(wrapper, 0)).toBe(40)
    expect(wrapper.find('[data-slot="splitter"]').attributes('data-dragging')).toBeDefined()
    expect(emitted(wrapper, 'update:layout')).toBeUndefined()

    pointer('pointerup', 400)
    await nextTick()
    expect(emitted(wrapper, 'update:layout')).toEqual([[[40, 60]]])
    expect(draggingEvents(wrapper)).toEqual([[true], [false]])
    expect(wrapper.find('[data-slot="splitter"]').attributes('data-dragging')).toBeUndefined()
  })

  it('gives the group slot the committed Layout, not the Draft', async () => {
    const wrapper = mount(defineComponent(() => () => h(SplitterGroup, null, {
      default: ({ layout }: { layout: number[] | null }) => [
        h('output', layout?.map(Math.round).join(',')),
        h(SplitterPanel, { defaultSize: 30 }),
        h(SplitterHandle),
        h(SplitterPanel),
      ],
    })), { attachTo: document.body })
    await nextTick()
    const root = wrapper.find('[data-slot="splitter"]').element as HTMLElement
    root.getBoundingClientRect = () => ({ left: 0, top: 0, width: GROUP, height: GROUP, right: GROUP, bottom: GROUP, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect
    await pressHandle(wrapper, 300)
    pointer('pointermove', 400)
    flushFrame()
    await nextTick()
    expect(grow(wrapper, 0)).toBe(40)
    expect(wrapper.find('output').text()).toBe('30,70')
    pointer('pointerup', 400)
    await nextTick()
    expect(wrapper.find('output').text()).toBe('40,60')
  })

  it('measures each move from where the drag started', async () => {
    const wrapper = setup()
    await pressHandle(wrapper, 300)
    pointer('pointermove', 350)
    flushFrame()
    pointer('pointermove', 420)
    pointer('pointerup', 420)
    await nextTick()
    expect(lastLayout(wrapper)).toEqual([42, 58])
  })

  it('discards the draft on Escape', async () => {
    const wrapper = setup()
    await pressHandle(wrapper, 300)
    pointer('pointermove', 500)
    flushFrame()
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await nextTick()
    expect(grow(wrapper, 0)).toBe(30)
    expect(emitted(wrapper, 'update:layout')).toBeUndefined()
  })

  it('treats a press below the threshold as no drag', async () => {
    const wrapper = setup()
    await pressHandle(wrapper, 300)
    pointer('pointermove', 302)
    await nextTick()
    expect(wrapper.find('[data-slot="splitter"]').attributes('data-dragging')).toBeUndefined()
    expect(document.documentElement.style.cursor).toBe('')
    pointer('pointerup', 302)
    await nextTick()
    expect(emitted(wrapper, 'update:layout')).toBeUndefined()
    expect(draggingEvents(wrapper)).toBeUndefined()
  })

  it('sets the cursor when the drag starts, and clears it on release', async () => {
    const wrapper = setup()
    await pressHandle(wrapper, 300)
    pointer('pointermove', 310)
    expect(document.documentElement.style.cursor).toBe('col-resize')
    pointer('pointerup', 310)
    expect(draggingEvents(wrapper)).toEqual([[true], [false]])
    expect(document.documentElement.style.cursor).toBe('')
  })

  it('collapses past the halfway point on release', async () => {
    const wrapper = setup({}, [{ defaultSize: 30, minSize: 20, collapsible: true }, {}])
    await pressHandle(wrapper, 300)
    pointer('pointermove', 50)
    pointer('pointerup', 50)
    await nextTick()
    expect(lastLayout(wrapper)).toEqual([0, 100])
    expect(emitted(wrapper, 'collapse')).toEqual([[0]])
  })

  it('eases a panel below its minimum, says where it lands, and commits the landing', async () => {
    const wrapper = setup({}, [{ defaultSize: 30, minSize: 20, collapsible: true }, {}])
    const root = () => wrapper.find('[data-slot="splitter"]')
    await pressHandle(wrapper, 300)
    pointer('pointermove', 50)
    flushFrame()
    await nextTick()
    // 5% is past the halfway point of 10%: the panel eases toward 0% and shows 2.5%.
    expect(grow(wrapper, 0)).toBeCloseTo(2.5)
    expect(root().attributes('data-landing')).toBe('collapsed')
    expect(handles(wrapper)[0]!.attributes('data-landing')).toBe('collapsed')
    expect(panels(wrapper)[0]!.attributes('data-landing')).toBe('collapsed')

    pointer('pointermove', 170)
    flushFrame()
    await nextTick()
    expect(root().attributes('data-landing')).toBe('expanded')

    pointer('pointerup', 170)
    await nextTick()
    expect(lastLayout(wrapper)).toEqual([20, 80])
    expect(root().attributes('data-landing')).toBeUndefined()
  })

  it('shows no landing above the minimum', async () => {
    const wrapper = setup({}, [{ defaultSize: 30, minSize: 20, collapsible: true }, {}])
    await pressHandle(wrapper, 300)
    pointer('pointermove', 250)
    flushFrame()
    await nextTick()
    expect(wrapper.find('[data-slot="splitter"]').attributes('data-landing')).toBeUndefined()
  })

  it('ignores a press when disabled', async () => {
    const wrapper = setup({ disabled: true })
    await pressHandle(wrapper, 300)
    expect(draggingEvents(wrapper)).toBeUndefined()
  })
})

describe('exposed API', () => {
  it('collapses, expands and resizes a panel', async () => {
    const wrapper = setup({}, [{ defaultSize: 30, minSize: 10, collapsible: true }, {}])
    const api = group(wrapper).vm as unknown as { collapse: (i: number) => void, expand: (i: number) => void, resize: (i: number, size: number) => void }
    api.resize(0, 45)
    expect(lastLayout(wrapper)).toEqual([45, 55])
    api.collapse(0)
    expect(lastLayout(wrapper)).toEqual([0, 100])
    api.expand(0)
    expect(lastLayout(wrapper)).toEqual([45, 55])
  })

  it('expands to the minimum when no size was remembered', async () => {
    const wrapper = setup({ layout: [0, 100] }, [{ minSize: 15, collapsible: true }, {}])
    const api = group(wrapper).vm as unknown as { expand: (i: number) => void }
    api.expand(0)
    expect(lastLayout(wrapper)).toEqual([15, 85])
  })
})

describe('pixel sizes and group size', () => {
  let observers: (() => void)[]
  beforeEach(() => {
    observers = []
    vi.stubGlobal('ResizeObserver', class {
      constructor(callback: () => void) {
        observers.push(callback)
      }

      observe() {}
      unobserve() {}
      disconnect() {}
    })
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  /** Changes the stubbed group width and runs the resize observers, as a browser would. */
  async function resizeGroup(wrapper: VueWrapper<any>, width: number) {
    const root = wrapper.find('[data-slot="splitter"]').element as HTMLElement
    root.getBoundingClientRect = () => ({ left: 0, top: 0, width, height: width, right: width, bottom: width, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect
    observers.forEach(callback => callback())
    await nextTick()
  }

  it('renders a pixel panel at its default pixels before the group is measured', () => {
    const wrapper = setup({}, [{ sizeUnit: 'px', defaultSize: 240 }, { defaultSize: 30 }, {}])
    const flex = (index: number) => (panels(wrapper)[index]!.element as HTMLElement).style.flex
    expect(flex(0)).toBe('0 0 240px')
    expect(flex(1)).toBe('30 1 0px')
    expect(flex(2)).toBe('70 1 0px')
  })

  it('converts pixel sizes once the group is measured', async () => {
    const wrapper = setup({}, [{ sizeUnit: 'px', defaultSize: 200 }, {}])
    await resizeGroup(wrapper, 1000)
    expect(grow(wrapper, 0)).toBe(20)
  })

  it('leaves the handles out of the space the panels share', async () => {
    const wrapper = setup({}, [{ sizeUnit: 'px', defaultSize: 198 }, {}])
    const handle = handles(wrapper)[0]!.element as HTMLElement
    handle.getBoundingClientRect = () => ({ width: 10, height: 10 }) as DOMRect
    await resizeGroup(wrapper, 1000)
    expect(grow(wrapper, 0)).toBe(20)
  })

  it('keeps a pixel panel at its pixel size when the group changes size', async () => {
    const wrapper = setup({}, [{ sizeUnit: 'px', defaultSize: 200 }, {}])
    await resizeGroup(wrapper, 1000)
    await resizeGroup(wrapper, 500)
    expect(grow(wrapper, 0)).toBe(40)
    expect(lastLayout(wrapper)).toEqual([40, 60])
  })

  it('puts a pixel minimum before a pixel size when the group shrinks', async () => {
    const wrapper = setup({}, [{ sizeUnit: 'px', defaultSize: 200 }, { sizeUnit: 'px', minSize: 200 }])
    await resizeGroup(wrapper, 1000)
    await resizeGroup(wrapper, 300)
    expect(grow(wrapper, 0)).toBeCloseTo(100 / 3)
    expect(grow(wrapper, 1)).toBeCloseTo(200 / 3)
  })

  it('scales percent panels with the group, and changes nothing', async () => {
    const wrapper = setup()
    await resizeGroup(wrapper, 500)
    expect(grow(wrapper, 0)).toBe(30)
    expect(emitted(wrapper, 'update:layout')).toBeUndefined()
  })

  it('resizes a pixel panel by pixels', async () => {
    const wrapper = setup({}, [{ sizeUnit: 'px', defaultSize: 200 }, {}])
    await resizeGroup(wrapper, 1000)
    ;(group(wrapper).vm as unknown as { resize: (i: number, size: number) => void }).resize(0, 350)
    expect(lastLayout(wrapper)).toEqual([35, 65])
  })
})

describe('autoSaveId', () => {
  afterEach(() => {
    localStorage.clear()
  })

  it('saves a change, and restores it in the next Splitter', async () => {
    const first = setup({ autoSaveId: 'test' })
    await press(first, 'ArrowRight')
    first.unmount()

    const second = setup({ autoSaveId: 'test' })
    await nextTick()
    expect(grow(second, 0)).toBe(40)
    expect(lastLayout(second)).toEqual([40, 60])
  })

  it('restores the size before a collapse', async () => {
    const items: TestPanel[] = [{ defaultSize: 30, minSize: 10, collapsible: true }, {}]
    const first = setup({ autoSaveId: 'test' }, items)
    await press(first, 'ArrowRight')
    await press(first, 'Enter')
    first.unmount()

    const second = setup({ autoSaveId: 'test' }, items)
    await nextTick()
    expect(grow(second, 0)).toBe(0)
    await press(second, 'Enter')
    expect(lastLayout(second)).toEqual([40, 60])
  })

  it('gives a model that fits priority over the saved Layout', async () => {
    localStorage.setItem('splitter:test', JSON.stringify({ layout: [70, 30], groupSize: null, sizeBeforeCollapse: {} }))
    const wrapper = setup({ autoSaveId: 'test', layout: [50, 50] })
    await nextTick()
    expect(grow(wrapper, 0)).toBe(50)
  })

  it('ignores a saved Layout that does not fit, or cannot be read', async () => {
    localStorage.setItem('splitter:three', JSON.stringify({ layout: [20, 30, 50], groupSize: null, sizeBeforeCollapse: {} }))
    localStorage.setItem('splitter:broken', '{')
    const three = setup({ autoSaveId: 'three' })
    const broken = setup({ autoSaveId: 'broken' })
    await nextTick()
    expect(grow(three, 0)).toBe(30)
    expect(grow(broken, 0)).toBe(30)
  })

  it('keeps a saved pixel panel at its pixels in another group size', async () => {
    localStorage.setItem('splitter:test', JSON.stringify({ layout: [20, 80], groupSize: 500, sizeBeforeCollapse: {} }))
    // The Layout is restored on mount, so the group needs its size before `setup` stubs it.
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const size = this.dataset.slot === 'splitter' ? GROUP : 0
      return { left: 0, top: 0, width: size, height: size, right: size, bottom: size, x: 0, y: 0, toJSON: () => ({}) } as DOMRect
    })
    const wrapper = setup({ autoSaveId: 'test' }, [{ sizeUnit: 'px', defaultSize: 300 }, {}])
    await nextTick()
    // 100px of a 1000px group.
    expect(grow(wrapper, 0)).toBe(10)
  })
})

describe('registration', () => {
  it('puts a Panel that mounts late in its place in the document', async () => {
    const wrapper = setup({}, [{ id: 'a', defaultSize: 20 }, { id: 'c', defaultSize: 80 }])
    await nextTick()
    await wrapper.setProps({ items: [{ id: 'a', defaultSize: 20 }, { id: 'b', defaultSize: 30 }, { id: 'c', defaultSize: 50 }] })
    await nextTick()
    expect(panels(wrapper).map(panel => panel.attributes('id'))).toEqual(['a', 'b', 'c'])
    expect([0, 1, 2].map(index => grow(wrapper, index))).toEqual([20, 30, 50])
    expect(handles(wrapper)[1]!.attributes('aria-controls')).toBe('b')
  })

  it('applies a model to a Panel that mounts late in its place in the document', async () => {
    const wrapper = setup({}, [{ id: 'a', defaultSize: 40 }, { id: 'c' }])
    await nextTick()
    // The group's props pass through the harness as attributes, which `setProps` does not type.
    await wrapper.setProps({ items: [{ id: 'a' }, { id: 'b' }, { id: 'c' }], layout: [20, 30, 50] } as Record<string, unknown>)
    await nextTick()
    expect([0, 1, 2].map(index => grow(wrapper, index))).toEqual([20, 30, 50])
  })

  it('moves each size with its Panel when the Panels change order', async () => {
    const wrapper = setup({}, [{ id: 'a', defaultSize: 20 }, { id: 'b', defaultSize: 30 }, { id: 'c', defaultSize: 50 }])
    await nextTick()
    await wrapper.setProps({ items: [{ id: 'c', defaultSize: 50 }, { id: 'a', defaultSize: 20 }, { id: 'b', defaultSize: 30 }] })
    await nextTick()
    expect(panels(wrapper).map(panel => panel.attributes('id'))).toEqual(['c', 'a', 'b'])
    expect([0, 1, 2].map(index => grow(wrapper, index))).toEqual([50, 20, 30])
    expect(lastLayout(wrapper)).toEqual([50, 20, 30])
    expect(handles(wrapper)[0]!.attributes('aria-controls')).toBe('c')
    expect(emitted(wrapper, 'collapse')).toBeUndefined()
  })

  it('fits the Layout again when a Panel unmounts', async () => {
    const wrapper = setup({}, [{ id: 'a', defaultSize: 20 }, { id: 'b', defaultSize: 30 }, { id: 'c', defaultSize: 50 }])
    await nextTick()
    await wrapper.setProps({ items: [{ id: 'a', defaultSize: 40 }, { id: 'c', defaultSize: 60 }] })
    await nextTick()
    expect([0, 1].map(index => grow(wrapper, index))).toEqual([40, 60])
    expect(handles(wrapper)).toHaveLength(1)
    expect(handles(wrapper)[0]!.attributes('aria-controls')).toBe('a')
  })

  it('reports a collapse and an expand on the Panel too', async () => {
    const wrapper = setup({}, [{ defaultSize: 30, minSize: 10, collapsible: true }, {}])
    await press(wrapper, 'Enter')
    await press(wrapper, 'Enter')
    const panel = wrapper.findAllComponents(SplitterPanel)[0]!
    expect(panel.emitted('collapse')).toHaveLength(1)
    expect(panel.emitted('expand')).toHaveLength(1)
  })

  it('names a handle with handleLabel when it has no aria-label', async () => {
    const wrapper = setup({ handleLabel: 'Resize Panels' }, [{ label: 'Sidebar' }, {}, {}])
    await nextTick()
    expect(handles(wrapper).map(handle => handle.attributes('aria-label'))).toEqual(['Sidebar', 'Resize Panels'])
  })

  it('locks one handle with its own disabled', async () => {
    const wrapper = mount(defineComponent(() => () => h(SplitterGroup, null, () => [
      h(SplitterPanel, { defaultSize: 30 }),
      h(SplitterHandle, { disabled: true }),
      h(SplitterPanel),
    ])), { attachTo: document.body })
    await nextTick()
    const handle = handles(wrapper)[0]!
    expect(handle.attributes('tabindex')).toBeUndefined()
    expect(handle.attributes('aria-disabled')).toBe('true')
    await handle.trigger('keydown', { key: 'ArrowRight' })
    expect(group(wrapper).emitted('update:layout')).toBeUndefined()
  })

  it('leaves a handle that is not between two Panels inert', async () => {
    const wrapper = mount(defineComponent(() => () => h(SplitterGroup, null, () => [
      h(SplitterPanel),
      h(SplitterHandle),
    ])), { attachTo: document.body })
    await nextTick()
    const handle = handles(wrapper)[0]!
    expect(handle.attributes('tabindex')).toBeUndefined()
    expect(handle.attributes('aria-controls')).toBeUndefined()
  })
})

describe('crossing handles', () => {
  /** Gives an element a box, as a browser layout would. */
  function place(el: Element, left: number, top: number, width: number, height: number) {
    (el as HTMLElement).getBoundingClientRect = () => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) }) as DOMRect
  }

  /**
   * A row of two Panels, with a column of two Panels in the second. The column's handle meets
   * the row's handle at (301, 500).
   */
  async function grid(innerProps: Record<string, unknown> = {}) {
    const wrapper = mount(defineComponent(() => () => h(SplitterGroup, null, () => [
      h(SplitterPanel, { defaultSize: 30 }),
      h(SplitterHandle),
      h(SplitterPanel, null, () => h(SplitterGroup, { orientation: 'vertical', ...innerProps }, () => [
        h(SplitterPanel),
        h(SplitterHandle),
        h(SplitterPanel),
      ])),
    ])), { attachTo: document.body })
    await nextTick()
    const [outer, inner] = wrapper.findAllComponents(SplitterGroup)
    const [row, column] = handles(wrapper)
    place(outer!.element, 0, 0, 1000, 1000)
    place(row!.element, 300, 0, 1, 1000)
    place(inner!.element, 301, 0, 699, 1000)
    place(column!.element, 301, 500, 699, 1)
    return { wrapper, outer: outer!, inner: inner!, row: row!, column: column! }
  }

  function at(type: string, clientX: number, clientY: number) {
    const event = new Event(type) as Event & { pointerId: number, clientX: number, clientY: number }
    Object.assign(event, { pointerId: 1, clientX, clientY })
    window.dispatchEvent(event)
  }

  const press = (handle: { trigger: (type: string, init: object) => Promise<void> }, clientX: number, clientY: number) =>
    handle.trigger('pointerdown', { button: 0, isPrimary: true, pointerId: 1, clientX, clientY })

  it('moves both handles from a press where they cross', async () => {
    const { outer, inner, row } = await grid()
    await press(row, 301, 500)
    at('pointermove', 401, 600)
    at('pointerup', 401, 600)
    await nextTick()
    const [outerLayout] = outer.emitted<[number[]]>('update:layout')!.at(-1)!
    const [innerLayout] = inner.emitted<[number[]]>('update:layout')!.at(-1)!
    // Each group shares 999px: its box less its 1px handle.
    expect(outerLayout[0]).toBeCloseTo(40, 0)
    expect(innerLayout[0]).toBeCloseTo(60, 0)
  })

  it('moves only the pressed handle away from the crossing', async () => {
    const { outer, inner, row } = await grid()
    await press(row, 300, 100)
    at('pointermove', 400, 200)
    at('pointerup', 400, 200)
    await nextTick()
    expect(outer.emitted('update:layout')).toHaveLength(1)
    expect(inner.emitted('update:layout')).toBeUndefined()
  })

  it('leaves out a crossing handle that cannot move', async () => {
    const { inner, row } = await grid({ disabled: true })
    await press(row, 301, 500)
    at('pointermove', 401, 600)
    at('pointerup', 401, 600)
    await nextTick()
    expect(inner.emitted('update:layout')).toBeUndefined()
  })

  it('marks the crossing while the pointer is over it', async () => {
    const { row } = await grid()
    await row.trigger('pointermove', { clientX: 301, clientY: 500 })
    expect(row.attributes('data-crossing')).toBeDefined()
    await row.trigger('pointermove', { clientX: 300, clientY: 100 })
    expect(row.attributes('data-crossing')).toBeUndefined()
  })

  it('counts the hit margin around the other handle', async () => {
    const { inner, column, row } = await grid()
    ;(column.element as HTMLElement).style.setProperty('--splitter-hit-margin', '4px')
    await press(row, 300, 497)
    at('pointermove', 400, 597)
    at('pointerup', 400, 597)
    await nextTick()
    expect(inner.emitted('update:layout')).toHaveLength(1)
  })
})

describe('lazy', () => {
  let frames: FrameRequestCallback[]
  beforeEach(() => {
    frames = []
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => frames.push(callback))
    vi.stubGlobal('cancelAnimationFrame', vi.fn())
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })
  const flushFrame = () => frames.splice(0).forEach(callback => callback(0))
  const transform = (wrapper: VueWrapper<any>, handle = 0) => (handles(wrapper)[handle]!.element as HTMLElement).style.transform

  it('moves only the handle during a drag, and resizes the Panels on release', async () => {
    const wrapper = setup({ lazy: true }, [{ defaultSize: 30 }, {}, {}])
    await nextTick()
    await pressHandle(wrapper, 300)
    pointer('pointermove', 400)
    flushFrame()
    await nextTick()
    expect(grow(wrapper, 0)).toBe(30)
    expect(transform(wrapper)).toBe('translateX(100px)')
    expect(transform(wrapper, 1)).toBe('')
    expect(handles(wrapper)[0]!.attributes('aria-valuenow')).toBe('30')

    pointer('pointerup', 400)
    await nextTick()
    expect(grow(wrapper, 0)).toBe(40)
    expect(transform(wrapper)).toBe('')
    expect(lastLayout(wrapper)).toEqual([40, 25, 35])
  })

  it('stops the handle where a Panel reaches its limit', async () => {
    const wrapper = setup({ lazy: true }, [{ defaultSize: 30, maxSize: 50 }, {}])
    await nextTick()
    await pressHandle(wrapper, 300)
    pointer('pointermove', 800)
    flushFrame()
    await nextTick()
    expect(transform(wrapper)).toBe('translateX(200px)')
  })

  it('puts the handle back on Escape', async () => {
    const wrapper = setup({ lazy: true })
    await nextTick()
    await pressHandle(wrapper, 300)
    pointer('pointermove', 400)
    flushFrame()
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await nextTick()
    expect(transform(wrapper)).toBe('')
    expect(emitted(wrapper, 'update:layout')).toBeUndefined()
  })

  it('moves the handle the other way in a right-to-left page', async () => {
    const wrapper = setup({ lazy: true })
    await nextTick()
    ;(wrapper.find('[data-slot="splitter"]').element as HTMLElement).style.direction = 'rtl'
    await pressHandle(wrapper, 300)
    pointer('pointermove', 200)
    flushFrame()
    await nextTick()
    expect(grow(wrapper, 0)).toBe(30)
    expect(transform(wrapper)).toBe('translateX(-100px)')
  })

  it('moves along the column in a vertical group', async () => {
    const wrapper = setup({ lazy: true, orientation: 'vertical' })
    await nextTick()
    await handles(wrapper)[0]!.trigger('pointerdown', { button: 0, isPrimary: true, pointerId: 1, clientX: 0, clientY: 300 })
    const event = Object.assign(new Event('pointermove'), { pointerId: 1, clientX: 0, clientY: 400 })
    window.dispatchEvent(event)
    flushFrame()
    await nextTick()
    expect(transform(wrapper)).toBe('translateY(100px)')
  })
})
