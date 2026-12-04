import type { VueWrapper } from '@vue/test-utils'
import type { PropType } from 'vue'
import type { ColumnConstraints, ColumnResizeMode } from './columnWidths'
import { mount } from '@vue/test-utils'
import ColumnResizeHandle from './ColumnResizeHandle.vue'
import { useColumnResize } from './useColumnResize'

const COLUMNS: ColumnConstraints[] = [
  { defaultWidth: 200, minWidth: 100 },
  { defaultWidth: 200, minWidth: 100 },
  { defaultWidth: 200, minWidth: 100 },
]
const NAMES = ['Company', 'Contact', 'Country']

/** A table with a handle in each header cell. The model is in `update:widths` events. */
const Harness = defineComponent({
  props: {
    columns: { type: Array as PropType<ColumnConstraints[]>, default: () => COLUMNS },
    mode: { type: String as PropType<ColumnResizeMode>, default: 'fit' },
    lazy: Boolean,
    disabled: Boolean,
    dir: { type: String, default: 'ltr' },
    widths: { type: Array as PropType<number[]>, default: undefined },
  },
  emits: ['update:widths'],
  setup(props, { emit }) {
    const table = ref<HTMLElement | null>(null)
    const model = ref(props.widths)
    watch(() => props.widths, value => model.value = value)
    watch(model, value => emit('update:widths', value))
    const resize = useColumnResize({
      columns: () => props.columns,
      widths: model,
      mode: () => props.mode,
      lazy: () => props.lazy,
      disabled: () => props.disabled,
      table,
    })
    return () => h('table', { ref: table, dir: props.dir, style: resize.tableStyle.value }, [
      h('colgroup', props.columns.map((_, index) => h('col', { style: resize.columnStyle(index) }))),
      h('thead', h('tr', props.columns.map((_, index) => h('th', { style: 'position: relative' }, [
        NAMES[index],
        h(ColumnResizeHandle, { index, label: NAMES[index]! }),
      ])))),
    ])
  },
})

function setup(props: Record<string, unknown> = {}) {
  return mount(Harness, { props, attachTo: document.body })
}

const handles = (wrapper: VueWrapper<any>) => wrapper.findAll('[data-slot="column-resize-handle"]')
const cols = (wrapper: VueWrapper<any>) => wrapper.findAll('col').map(col => Number.parseFloat((col.element as HTMLElement).style.width))
const lastWidths = (wrapper: VueWrapper<any>) => (wrapper.emitted<[number[]]>('update:widths')?.at(-1)?.[0])?.map(Math.round)
const tableWidth = (wrapper: VueWrapper<any>) => Number.parseFloat((wrapper.element as HTMLElement).style.width)

function press(wrapper: VueWrapper<any>, key: string, handle = 0) {
  return handles(wrapper)[handle]!.trigger('keydown', { key })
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

describe('rendering', () => {
  it('puts the default widths on the cols and their sum on the table', () => {
    const wrapper = setup()
    expect(cols(wrapper)).toEqual([200, 200, 200])
    expect(tableWidth(wrapper)).toBe(600)
    expect((wrapper.element as HTMLElement).style.tableLayout).toBe('fixed')
  })

  it('uses a model that fits, and writes no model for the first widths', () => {
    const wrapper = setup({ widths: [300, 150, 150] })
    expect(cols(wrapper)).toEqual([300, 150, 150])
    expect(wrapper.emitted('update:widths')).toBeUndefined()
  })

  it('fits a model to the limits and keeps the sum in fit mode', async () => {
    const wrapper = setup()
    await wrapper.setProps({ widths: [50, 350, 200] })
    expect(cols(wrapper).map(Math.round)).toEqual([100, 300, 200])
    expect(lastWidths(wrapper)).toEqual([100, 300, 200])
  })

  it('has no handle on the last column in fit mode, and one in expand mode', () => {
    expect(handles(setup())).toHaveLength(2)
    expect(handles(setup({ mode: 'expand' }))).toHaveLength(3)
  })
})

describe('accessibility', () => {
  it('describes the column of each handle in pixels', () => {
    const wrapper = setup()
    expect(handles(wrapper)[0]!.attributes()).toMatchObject({
      'role': 'separator',
      'tabindex': '0',
      'aria-orientation': 'vertical',
      'aria-label': 'Company',
      'aria-valuenow': '200',
      'aria-valuemin': '100',
      'aria-valuemax': '600',
    })
  })

  it('leaves out the maximum of an unlimited column in expand mode', () => {
    const wrapper = setup({ mode: 'expand' })
    expect(handles(wrapper)[0]!.attributes('aria-valuemax')).toBeUndefined()
  })

  it('takes a disabled handle out of the tab order', () => {
    const wrapper = setup({ disabled: true })
    expect(handles(wrapper)[0]!.attributes('tabindex')).toBeUndefined()
    expect(handles(wrapper)[0]!.attributes('aria-disabled')).toBe('true')
  })
})

describe('keyboard', () => {
  it('moves the handle by a step and writes the model', async () => {
    const wrapper = setup()
    await press(wrapper, 'ArrowRight')
    expect(lastWidths(wrapper)).toEqual([210, 190, 200])
    await press(wrapper, 'ArrowLeft')
    expect(lastWidths(wrapper)).toEqual([200, 200, 200])
  })

  it('goes to the minimum on Home and to the maximum on End', async () => {
    const wrapper = setup({ columns: [{ defaultWidth: 200, minWidth: 100, maxWidth: 260 }, COLUMNS[1]!, COLUMNS[2]!] })
    await press(wrapper, 'Home')
    expect(lastWidths(wrapper)).toEqual([100, 300, 200])
    await press(wrapper, 'End')
    expect(lastWidths(wrapper)).toEqual([260, 140, 200])
  })

  it('flips the arrows in right-to-left', async () => {
    const wrapper = setup({ dir: 'rtl' })
    ;(wrapper.element as HTMLElement).style.direction = 'rtl'
    await press(wrapper, 'ArrowLeft')
    expect(lastWidths(wrapper)).toEqual([210, 190, 200])
  })

  it('grows the table in expand mode', async () => {
    const wrapper = setup({ mode: 'expand' })
    await press(wrapper, 'ArrowRight', 2)
    expect(lastWidths(wrapper)).toEqual([200, 200, 210])
    expect(tableWidth(wrapper)).toBe(610)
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

  it('shows the widths during the drag, and commits them on release', async () => {
    const wrapper = setup()
    await pressHandle(wrapper, 200)
    pointer('pointermove', 250)
    flushFrame()
    await nextTick()
    expect(cols(wrapper)).toEqual([250, 150, 200])
    expect(tableWidth(wrapper)).toBe(600)
    expect(handles(wrapper)[0]!.attributes('data-dragging')).toBeDefined()
    expect(wrapper.emitted('update:widths')).toBeUndefined()
    pointer('pointerup', 250)
    await nextTick()
    expect(lastWidths(wrapper)).toEqual([250, 150, 200])
    expect(document.documentElement.style.cursor).toBe('')
  })

  it('keeps each column inside its limits', async () => {
    const wrapper = setup()
    await pressHandle(wrapper, 200)
    pointer('pointermove', 700)
    pointer('pointerup', 700)
    await nextTick()
    expect(lastWidths(wrapper)).toEqual([400, 100, 100])
  })

  it('restores the widths on Escape', async () => {
    const wrapper = setup()
    await pressHandle(wrapper, 200)
    pointer('pointermove', 300)
    flushFrame()
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await nextTick()
    expect(cols(wrapper)).toEqual([200, 200, 200])
    expect(wrapper.emitted('update:widths')).toBeUndefined()
  })

  it('moves nothing for a press below the threshold', async () => {
    const wrapper = setup()
    await pressHandle(wrapper, 200)
    pointer('pointermove', 202)
    pointer('pointerup', 202)
    await nextTick()
    expect(wrapper.emitted('update:widths')).toBeUndefined()
  })

  it('follows the pointer in reverse in right-to-left', async () => {
    const wrapper = setup({ dir: 'rtl' })
    ;(wrapper.element as HTMLElement).style.direction = 'rtl'
    await pressHandle(wrapper, 400)
    pointer('pointermove', 350)
    pointer('pointerup', 350)
    await nextTick()
    expect(lastWidths(wrapper)).toEqual([250, 150, 200])
  })

  describe('lazy', () => {
    const guide = (wrapper: VueWrapper<any>) => wrapper.find('[data-slot="column-resize-guide"]')
    const guideOffset = (wrapper: VueWrapper<any>) =>
      Number.parseFloat(/calc\(-50% \+ (-?[\d.]+)px\)/.exec((guide(wrapper).element as HTMLElement).style.transform)![1]!)

    it('keeps the widths and shows a guide line where the release puts the edge', async () => {
      const wrapper = setup({ lazy: true })
      await pressHandle(wrapper, 200)
      pointer('pointermove', 260)
      flushFrame()
      await nextTick()
      expect(cols(wrapper)).toEqual([200, 200, 200])
      expect(guideOffset(wrapper)).toBeCloseTo(60)
      pointer('pointerup', 260)
      await nextTick()
      expect(guide(wrapper).exists()).toBe(false)
      expect(lastWidths(wrapper)).toEqual([260, 140, 200])
    })

    it('clamps the guide line to the limits, not to the pointer', async () => {
      const wrapper = setup({ lazy: true, columns: [{ defaultWidth: 200, minWidth: 100, maxWidth: 240 }, COLUMNS[1]!, COLUMNS[2]!] })
      await pressHandle(wrapper, 200)
      pointer('pointermove', 500)
      flushFrame()
      await nextTick()
      expect(guideOffset(wrapper)).toBeCloseTo(40)
    })

    it('moves the guide line to the left in right-to-left', async () => {
      const wrapper = setup({ lazy: true, dir: 'rtl' })
      ;(wrapper.element as HTMLElement).style.direction = 'rtl'
      await pressHandle(wrapper, 400)
      pointer('pointermove', 350)
      flushFrame()
      await nextTick()
      expect(guideOffset(wrapper)).toBeCloseTo(-50)
    })

    it('removes the guide line and keeps the widths on Escape', async () => {
      const wrapper = setup({ lazy: true })
      await pressHandle(wrapper, 200)
      pointer('pointermove', 260)
      flushFrame()
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      await nextTick()
      expect(guide(wrapper).exists()).toBe(false)
      expect(wrapper.emitted('update:widths')).toBeUndefined()
    })
  })
})

describe('fluid', () => {
  let tableWidthPx = 1000
  beforeEach(() => {
    tableWidthPx = 1000
    const original = Element.prototype.getBoundingClientRect
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      if (this.tagName !== 'TABLE') return original.call(this)
      return { left: 0, top: 0, x: 0, y: 0, width: tableWidthPx, height: 100, right: tableWidthPx, bottom: 100, toJSON: () => ({}) } as DOMRect
    })
  })

  const percentCols = (wrapper: VueWrapper<any>) => wrapper.findAll('col').map(col => (col.element as HTMLElement).style.width)
  const lastPercent = (wrapper: VueWrapper<any>) => wrapper.emitted<[number[]]>('update:widths')?.at(-1)?.[0]?.map(size => Math.round(size * 100) / 100)

  it('fills the container and shares the default widths in percent', () => {
    const wrapper = setup({ mode: 'fluid' })
    expect((wrapper.element as HTMLElement).style.width).toBe('100%')
    expect(percentCols(wrapper).map(Number.parseFloat).map(Math.round)).toEqual([33, 33, 33])
    expect(percentCols(wrapper)[0]).toMatch(/%$/)
  })

  it('fits a model to the pixel limits of the measured table, and writes no model for it', async () => {
    const wrapper = setup({ mode: 'fluid', widths: [5, 45, 50] })
    await nextTick()
    expect(percentCols(wrapper).map(Number.parseFloat).map(Math.round)).toEqual([10, 40, 50])
    expect(wrapper.emitted('update:widths')).toBeUndefined()
  })

  it('reports the width in pixels', async () => {
    const wrapper = setup({ mode: 'fluid', widths: [30, 30, 40] })
    await nextTick()
    expect(handles(wrapper)[0]!.attributes()).toMatchObject({ 'aria-valuenow': '300', 'aria-valuemin': '100', 'aria-valuemax': '1000' })
  })

  it('moves the handle by a step in pixels', async () => {
    const wrapper = setup({ mode: 'fluid', widths: [30, 30, 40] })
    await press(wrapper, 'ArrowRight')
    expect(lastPercent(wrapper)).toEqual([31, 29, 40])
  })

  it('fits the widths again when the table width changes', async () => {
    const wrapper = setup({ mode: 'fluid', widths: [60, 20, 20] })
    await nextTick()
    tableWidthPx = 400
    // A key measures the table first. Home on a column at its new minimum moves nothing more.
    await press(wrapper, 'Home', 1)
    expect(lastPercent(wrapper)).toEqual([50, 25, 25])
  })

  it('converts the widths to percent when the mode changes to fluid', async () => {
    const wrapper = setup({ widths: [300, 150, 150] })
    await nextTick()
    await wrapper.setProps({ mode: 'fluid' })
    expect(lastPercent(wrapper)).toEqual([50, 25, 25])
    expect(percentCols(wrapper)[0]).toBe('50%')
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

    it('converts the pointer distance with the table width', async () => {
      const wrapper = setup({ mode: 'fluid', widths: [30, 30, 40] })
      await pressHandle(wrapper, 300)
      pointer('pointermove', 400)
      pointer('pointerup', 400)
      await nextTick()
      expect(lastPercent(wrapper)).toEqual([40, 20, 40])
    })

    it('puts the lazy guide line where the release puts the edge, in pixels', async () => {
      const wrapper = setup({ mode: 'fluid', lazy: true, widths: [30, 30, 40] })
      await pressHandle(wrapper, 300)
      pointer('pointermove', 900)
      flushFrame()
      await nextTick()
      const transform = (wrapper.find('[data-slot="column-resize-guide"]').element as HTMLElement).style.transform
      // Columns 1 and 2 give space down to their minimums of 100px: 200px and 300px.
      expect(Number.parseFloat(/calc\(-50% \+ (-?[\d.]+)px\)/.exec(transform)![1]!)).toBeCloseTo(500)
    })
  })
})

describe('enter', () => {
  const collapsible: ColumnConstraints = { defaultWidth: 200, minWidth: 100, collapsible: true, collapsedWidth: 20 }

  it('collapses the column before the handle, and opens it at its width before the collapse', async () => {
    const wrapper = setup({ columns: [collapsible, COLUMNS[1]!, COLUMNS[2]!] })
    await press(wrapper, 'Enter')
    expect(lastWidths(wrapper)).toEqual([20, 380, 200])
    await press(wrapper, 'Enter')
    expect(lastWidths(wrapper)).toEqual([200, 200, 200])
  })

  it('collapses the column after the handle when the column before it cannot collapse', async () => {
    const wrapper = setup({ columns: [COLUMNS[0]!, { ...collapsible, collapsedWidth: 0 }, COLUMNS[2]!] })
    await press(wrapper, 'Enter')
    expect(lastWidths(wrapper)).toEqual([400, 0, 200])
    await press(wrapper, 'Enter')
    expect(lastWidths(wrapper)).toEqual([200, 200, 200])
  })

  it('opens a column that Home collapsed at its width before', async () => {
    const wrapper = setup({ columns: [{ ...collapsible, defaultWidth: 250 }, COLUMNS[1]!, COLUMNS[2]!], widths: [250, 150, 200] })
    await press(wrapper, 'Home')
    expect(lastWidths(wrapper)).toEqual([20, 380, 200])
    await press(wrapper, 'Enter')
    expect(lastWidths(wrapper)).toEqual([250, 150, 200])
  })

  it('opens a column at its minimum when it started collapsed', async () => {
    const wrapper = setup({ mode: 'expand', columns: [collapsible, COLUMNS[1]!], widths: [20, 200] })
    await press(wrapper, 'Enter')
    expect(lastWidths(wrapper)).toEqual([100, 200])
  })

  it('does nothing when no column next to the handle can collapse', async () => {
    const wrapper = setup()
    await press(wrapper, 'Enter')
    expect(wrapper.emitted('update:widths')).toBeUndefined()
  })
})

describe('lazy press', () => {
  it('shows no guide line for a press that does not pass the threshold', async () => {
    const wrapper = setup({ lazy: true })
    await pressHandle(wrapper, 200)
    await nextTick()
    expect(wrapper.find('[data-slot="column-resize-guide"]').exists()).toBe(false)
    pointer('pointerup', 200)
  })
})

describe('enter in other modes', () => {
  const collapsible: ColumnConstraints = { defaultWidth: 200, minWidth: 100, collapsible: true, collapsedWidth: 20 }

  it('collapses and opens the column before the handle in expand mode', async () => {
    const wrapper = setup({ mode: 'expand', columns: [collapsible, COLUMNS[1]!] })
    await press(wrapper, 'Enter')
    expect(lastWidths(wrapper)).toEqual([20, 200])
    await press(wrapper, 'Enter')
    expect(lastWidths(wrapper)).toEqual([200, 200])
  })

  it('gives a fluid column back its share of the table after the table changes size', async () => {
    let tableWidthPx = 1000
    const original = Element.prototype.getBoundingClientRect
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      if (this.tagName !== 'TABLE') return original.call(this)
      return { left: 0, top: 0, x: 0, y: 0, width: tableWidthPx, height: 100, right: tableWidthPx, bottom: 100, toJSON: () => ({}) } as DOMRect
    })
    const percent = (wrapper: VueWrapper<any>) => wrapper.emitted<[number[]]>('update:widths')?.at(-1)?.[0]?.map(size => Math.round(size * 100) / 100)

    const wrapper = setup({ mode: 'fluid', columns: [collapsible, COLUMNS[1]!, COLUMNS[2]!], widths: [30, 30, 40] })
    await nextTick()
    await press(wrapper, 'Enter')
    expect(percent(wrapper)).toEqual([2, 58, 40])
    // At 500px, the collapsed width of 20px is 4%. The key measures the table and fits it first.
    tableWidthPx = 500
    await press(wrapper, 'Enter')
    expect(percent(wrapper)).toEqual([30, 30, 40])
  })
})
