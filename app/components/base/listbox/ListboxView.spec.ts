import type { ListboxContext } from './context'
import type { ListboxIndicator } from './ListboxView.vue'
import type { ListGroup, ListOption } from '~/composables/list/useOptionList'
import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, h, ref } from 'vue'
import Select from '~/components/base/select/Select.vue'
import { mountGlobal } from '../../../../tests/utils/mountGlobal'
import { addPopoverHost, removePopoverHosts } from '../../../../tests/utils/popoverHost'
import { provideListboxContext } from './context'
import ListboxView from './ListboxView.vue'
import { DEFAULT_HEIGHTS, layoutRows, rowsBetween, toRowHeights, useVirtualRows } from './useVirtualRows'

const heights = { optionHeight: 30, groupHeight: 20 }

function group(label: string, first: number, count: number): ListGroup<number> {
  return {
    label,
    id: `grp-${label}`,
    options: Array.from({ length: count }, (_, i) => ({
      item: first + i,
      key: first + i,
      value: first + i,
      label: `Option ${first + i}`,
      keywords: [],
      disabled: false,
      id: `opt-${first + i}`,
      group: label,
    })),
  }
}

function keys(rows: ReturnType<typeof rowsBetween<number>>) {
  return rows.groups.map(row => row.runs.flatMap(run => run.options.map(option => option.key)))
}

/** The height that the spacers and the Rendered Rows give the list. */
function renderedHeight(rows: ReturnType<typeof rowsBetween<number>>) {
  return rows.groups.reduce((sum, row) => sum + row.gap + (row.group.label ? heights.groupHeight : 0)
    + row.runs.reduce((runs, run) => runs + run.before + run.options.length * heights.optionHeight, 0)
    + row.after, rows.before + rows.after)
}

describe('virtual rows — layout', () => {
  it('uses the default heights for `true` and for a height that is not given', () => {
    expect(toRowHeights(undefined)).toBeUndefined()
    expect(toRowHeights(false)).toBeUndefined()
    expect(toRowHeights(true)).toEqual(DEFAULT_HEIGHTS)
    expect(toRowHeights({ optionHeight: 48 })).toEqual({ ...DEFAULT_HEIGHTS, optionHeight: 48 })
    expect(toRowHeights({ overscan: 10 })).toEqual(DEFAULT_HEIGHTS)
  })

  it('counts a label Row only for a Group that has a label', () => {
    const groups = [group('', 0, 3), group('A', 3, 2), group('B', 5, 4)]
    expect(layoutRows(groups, heights)).toEqual({
      offsets: [0, 3, 5],
      tops: [0, 90, 170],
      total: 310,
    })
  })

  it('gives the Options in a range and the height of the others', () => {
    const groups = [group('', 0, 100)]
    const rows = rowsBetween(groups, layoutRows(groups, heights), heights, 300, 390)
    expect(keys(rows)).toEqual([[10, 11, 12]])
    expect(rows.groups[0]!.runs).toMatchObject([{ firstIndex: 10, start: 10, before: 300 }])
    expect(rows.groups[0]).toMatchObject({ gap: 0, after: 2610 })
    expect(rows).toMatchObject({ before: 0, after: 0 })
  })

  it('includes an Option that is in the range in part', () => {
    const groups = [group('', 0, 100)]
    const rows = rowsBetween(groups, layoutRows(groups, heights), heights, 315, 375)
    expect(keys(rows)).toEqual([[10, 11, 12]])
  })

  it('gives only the Groups in the range, each with its position in Visible Options', () => {
    // each Group is 20 + 10 * 30 = 320 high
    const groups = [group('A', 0, 10), group('B', 10, 10), group('C', 20, 10), group('D', 30, 10)]
    const layout = layoutRows(groups, heights)
    // from the last Option of B to the first Option of C
    const rows = rowsBetween(groups, layout, heights, 610, 690)
    expect(rows.groups.map(row => row.group.label)).toEqual(['B', 'C'])
    expect(keys(rows)).toEqual([[19], [20]])
    expect(rows.groups.map(row => row.runs[0]!.firstIndex)).toEqual([19, 20])
    expect(rows.groups[0]!.runs[0]).toMatchObject({ start: 9, before: 270 })
    expect(rows.groups[0]!.after).toBe(0)
    expect(rows.groups[1]!.runs[0]).toMatchObject({ start: 0, before: 0 })
    expect(rows.groups[1]!.after).toBe(270)
    expect(rows).toMatchObject({ before: 320, after: 320 })
  })

  it('keeps the height of all Rows for every range', () => {
    const groups = [group('A', 0, 7), group('', 7, 13), group('C', 20, 30)]
    const layout = layoutRows(groups, heights)
    for (const from of [-100, 0, 215, 600, layout.total - 50]) {
      for (const keep of [-1, 0, 6, 7, 30, 49]) {
        const rows = rowsBetween(groups, layout, heights, from, from + 250, keep)
        expect(renderedHeight(rows)).toBe(layout.total)
      }
    }
  })

  it('keeps an Option far from the range in its own run, before or after the range', () => {
    const groups = [group('', 0, 100)]
    const layout = layoutRows(groups, heights)
    const after = rowsBetween(groups, layout, heights, 300, 390, 80)
    expect(keys(after)).toEqual([[10, 11, 12, 80]])
    expect(after.groups[0]!.runs).toMatchObject([{ start: 10, before: 300 }, { firstIndex: 80, start: 80, before: 67 * 30 }])
    expect(after.groups[0]!.after).toBe(19 * 30)

    const before = rowsBetween(groups, layout, heights, 300, 390, 2)
    expect(keys(before)).toEqual([[2, 10, 11, 12]])
    expect(before.groups[0]!.runs).toMatchObject([{ start: 2, before: 60 }, { start: 10, before: 7 * 30 }])
  })

  it('keeps an Option of a far Group with the label of that Group', () => {
    const groups = [group('A', 0, 10), group('B', 10, 10), group('C', 20, 10), group('D', 30, 10)]
    const layout = layoutRows(groups, heights)
    const rows = rowsBetween(groups, layout, heights, 0, 100, 35)
    expect(rows.groups.map(row => row.group.label)).toEqual(['A', 'D'])
    expect(keys(rows)).toEqual([[0, 1, 2], [35]])
    expect(rows.groups[1]).toMatchObject({ gap: 640, after: 4 * 30 })
    expect(rows).toMatchObject({ before: 0, after: 0 })
  })

  it('does not repeat an Option that is in the range', () => {
    const groups = [group('', 0, 100)]
    const rows = rowsBetween(groups, layoutRows(groups, heights), heights, 300, 390, 11)
    expect(keys(rows)).toEqual([[10, 11, 12]])
    expect(rows.groups[0]!.runs).toHaveLength(1)
  })

  it('gives no Rows for an empty list', () => {
    expect(rowsBetween([], layoutRows([], heights), heights, 0, 100)).toEqual({ groups: [], before: 0, after: 0 })
  })
})

const items = Array.from({ length: 1000 }, (_, i) => ({ id: `i${i}`, name: `Item ${i}`, cat: `Cat ${Math.floor(i / 100)}` }))

function mountSelect(props: Record<string, any> = {}) {
  addPopoverHost()
  return mount(Select, {
    props: { items, itemLabel: 'name', itemValue: 'id', ...props },
    attachTo: document.body,
    global: mountGlobal(),
  })
}

async function open(wrapper: ReturnType<typeof mountSelect>) {
  const trigger = wrapper.get('[data-slot="select-trigger"]')
  await trigger.trigger('keydown', { key: 'ArrowDown' })
  await nextTick()
  await nextTick()
  return trigger
}

function options() {
  return [...document.querySelectorAll('[role="option"]')]
}

describe('listbox — loading more', () => {
  const page = (from: number) => items.slice(from, from + 20)

  /** A promise that the test settles, as a request does. */
  function deferred() {
    let resolve!: () => void
    let reject!: (error: Error) => void
    const promise = new Promise<void>((res, rej) => {
      resolve = res
      reject = rej
    })
    return { promise, resolve, reject }
  }

  async function flush() {
    for (let i = 0; i < 4; i++) await nextTick()
  }

  /** A list that is far from its end until a test says otherwise. */
  function layout(atEnd: () => boolean) {
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(256)
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(() => (atEnd() ? 256 : 100_000))
  }

  afterEach(() => {
    vi.restoreAllMocks()
    removePopoverHosts()
  })

  it('loads the next page when a scroll reaches the end, one time for each page', async () => {
    let atEnd = false
    layout(() => atEnd)
    const requests: ReturnType<typeof deferred>[] = []
    const loadMore = vi.fn(() => {
      requests.push(deferred())
      return requests.at(-1)!.promise
    })
    const wrapper = mountSelect({ items: page(0), loadMore })
    await open(wrapper)
    expect(loadMore).not.toHaveBeenCalled()

    atEnd = true
    const listbox = document.querySelector('[data-slot="listbox"]')!
    listbox.dispatchEvent(new Event('scroll'))
    await flush()
    expect(loadMore).toHaveBeenCalledTimes(1)
    expect(listbox.getAttribute('aria-busy')).toBe('true')
    expect(document.querySelector('[data-slot="listbox-loading-more"]')).not.toBeNull()

    // a second scroll while the page loads asks for nothing
    listbox.dispatchEvent(new Event('scroll'))
    await flush()
    expect(loadMore).toHaveBeenCalledTimes(1)

    // the page arrives, and the end is still in view: the next page loads with no scroll
    await wrapper.setProps({ items: page(0).concat(page(20)) })
    requests[0]!.resolve()
    await flush()
    expect(loadMore).toHaveBeenCalledTimes(2)

    // a page that adds nothing ends the requests
    requests[1]!.resolve()
    await flush()
    expect(listbox.hasAttribute('aria-busy')).toBe(false)
    expect(document.querySelector('[data-slot="listbox-loading-more"]')).toBeNull()
    listbox.dispatchEvent(new Event('scroll'))
    await flush()
    expect(loadMore).toHaveBeenCalledTimes(2)
  })

  it('asks for the next page of a list that another one of the same length replaces', async () => {
    layout(() => true)
    const loadMore = vi.fn()
    const wrapper = mountSelect({ items: page(0), loadMore })
    await open(wrapper)
    await flushPromises()
    expect(loadMore).toHaveBeenCalledTimes(1)
    await wrapper.setProps({ items: page(40) })
    await flushPromises()
    expect(loadMore).toHaveBeenCalledTimes(2)
  })

  it('asks again when a search comes back to an earlier text', async () => {
    layout(() => true)
    const loadMore = vi.fn()
    const wrapper = mountSelect({ items: page(0), loadMore, searchable: true, externalFilter: true })
    await open(wrapper)
    const field = document.querySelector<HTMLInputElement>('[data-slot="select-search"] input')!
    async function search(text: string, props: Record<string, any> = {}) {
      field.value = text
      field.dispatchEvent(new Event('input'))
      await wrapper.setProps(props)
      await flushPromises()
    }
    // The list asks for a page when the parent has loaded the matches.
    await search('a', { loading: true })
    await wrapper.setProps({ loading: false })
    await flushPromises()
    const requests = loadMore.mock.calls.length
    // The user goes back before the matches of this text arrive.
    await search('ab', { loading: true })
    await search('a')
    await wrapper.setProps({ loading: false })
    await flushPromises()
    expect(loadMore).toHaveBeenCalledTimes(requests + 1)
  })

  it('loads the next page when the keyboard reaches the last enabled Option', async () => {
    layout(() => false)
    const loadMore = vi.fn()
    const withDisabledEnd = page(0).map((item, i) => ({ ...item, off: i >= 18 }))
    const wrapper = mountSelect({ items: withDisabledEnd, itemDisabled: 'off', loadMore })
    const trigger = await open(wrapper)
    await trigger.trigger('keydown', { key: 'ArrowDown' })
    await flush()
    expect(loadMore).not.toHaveBeenCalled()
    await trigger.trigger('keydown', { key: 'End' })
    await flush()
    expect(document.getElementById(trigger.attributes('aria-activedescendant')!)?.textContent?.trim()).toBe('Item 17')
    expect(loadMore).toHaveBeenCalledTimes(1)
  })

  it('asks again for a failed page only when the user reaches the end', async () => {
    layout(() => true)
    const loadMore = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined)
    await open(mountSelect({ items: page(0), loadMore }))
    // a list too short to scroll is at its end after the first render
    expect(loadMore).toHaveBeenCalledTimes(1)

    // the failure settles with the end in view: no request until the user reaches the end again
    await flushPromises()
    await flush()
    const listbox = document.querySelector('[data-slot="listbox"]')!
    expect(listbox.hasAttribute('aria-busy')).toBe(false)
    expect(loadMore).toHaveBeenCalledTimes(1)

    listbox.dispatchEvent(new Event('scroll'))
    await flush()
    expect(loadMore).toHaveBeenCalledTimes(2)
  })

  it('does not ask again for a failed page when an open puts the Active Option on the last Option', async () => {
    layout(() => false)
    const loadMore = vi.fn().mockRejectedValue(new Error('offline'))
    const wrapper = mountSelect({ items: page(0), loadMore, modelValue: 'i19' })
    // the Selected Option is the last one, so the open reaches the end
    const trigger = await open(wrapper)
    await flushPromises()
    await flush()
    expect(loadMore).toHaveBeenCalledTimes(1)

    await trigger.trigger('keydown', { key: 'Escape' })
    await flush()
    await open(wrapper)
    await flushPromises()
    await flush()
    expect(loadMore).toHaveBeenCalledTimes(1)

    // a key that cannot move past the last Option is the user's: it asks again
    await trigger.trigger('keydown', { key: 'ArrowDown' })
    await flush()
    expect(loadMore).toHaveBeenCalledTimes(2)
  })

  it('asks again for a failed page at the wheel when the list cannot scroll', async () => {
    layout(() => true)
    const loadMore = vi.fn().mockRejectedValue(new Error('offline'))
    await open(mountSelect({ items: page(0), loadMore }))
    await flushPromises()
    await flush()
    expect(loadMore).toHaveBeenCalledTimes(1)

    const listbox = document.querySelector('[data-slot="listbox"]')!
    listbox.dispatchEvent(new WheelEvent('wheel', { deltaY: 100 }))
    await flush()
    expect(loadMore).toHaveBeenCalledTimes(2)
    // more events of the same gesture ask for nothing
    await flushPromises()
    listbox.dispatchEvent(new WheelEvent('wheel', { deltaY: 100 }))
    await flush()
    expect(loadMore).toHaveBeenCalledTimes(2)
  })

  it('waits while the consumer loads, and checks the end when `loading` becomes false', async () => {
    layout(() => true)
    const loadMore = vi.fn()
    const wrapper = mountSelect({ items: page(0), loadMore, loading: true })
    await open(wrapper)
    document.querySelector('[data-slot="listbox"]')!.dispatchEvent(new Event('scroll'))
    await flush()
    expect(loadMore).not.toHaveBeenCalled()

    await wrapper.setProps({ loading: false })
    await flush()
    expect(loadMore).toHaveBeenCalledTimes(1)
  })

  it('does not ask again in a loop when the consumer sets `loading` around a failed page', async () => {
    layout(() => true)
    let wrapper!: ReturnType<typeof mountSelect>
    const loadMore = vi.fn(async () => {
      await wrapper.setProps({ loading: true })
      await wrapper.setProps({ loading: false })
      throw new Error('offline')
    })
    wrapper = mountSelect({ items: page(0), loadMore })
    await open(wrapper)
    for (let i = 0; i < 5; i++) {
      await flushPromises()
      await flush()
    }
    expect(loadMore).toHaveBeenCalledTimes(1)
  })
})

describe('listbox — scrolling the Active Option', () => {
  const ROW = 32

  beforeEach(() => {
    // the test DOM has no layout: a view of 8 Rows, each Row at its index
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(8 * ROW)
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return this.getAttribute('role') === 'option' ? ROW : 8 * ROW
    })
    vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (this: HTMLElement) {
      return options().indexOf(this) * ROW
    })
    window.scrollTo = vi.fn()
    Element.prototype.scrollIntoView = vi.fn()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    delete (Element.prototype as Partial<Element>).scrollIntoView
    removePopoverHosts()
  })

  it('scrolls the list, and not the page, to show the Active Option', async () => {
    const wrapper = mountSelect({ modelValue: 'i100' })
    const trigger = await open(wrapper)
    const listbox = document.querySelector<HTMLElement>('[data-slot="listbox"]')!
    // an open puts the Selected Option, Row 100, in the middle of the view
    expect(listbox.scrollTop).toBe(100 * ROW + ROW / 2 - 4 * ROW)

    await trigger.trigger('keydown', { key: 'Home' })
    await nextTick()
    await nextTick()
    expect(listbox.scrollTop).toBe(0)
    expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled()
    expect(window.scrollTo).not.toHaveBeenCalled()
  })

  it('shows the Option again when the height of the list changes, unless the user scrolled', async () => {
    let resize = () => {}
    vi.stubGlobal('ResizeObserver', class {
      constructor(private callback: () => void) {}

      observe(el: Element) {
        if (el.getAttribute('role') === 'listbox') resize = this.callback
      }

      unobserve() {}
      disconnect() {}
    })
    await open(mountSelect({ modelValue: 'i100' }))
    const listbox = document.querySelector<HTMLElement>('[data-slot="listbox"]')!

    // The Popover limits the list to 4 Rows: the Selected Option goes to the middle of those.
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(4 * ROW)
    resize()
    expect(listbox.scrollTop).toBe(100 * ROW + ROW / 2 - 2 * ROW)

    listbox.scrollTop = 0
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(2 * ROW)
    resize()
    expect(listbox.scrollTop).toBe(0)
    vi.unstubAllGlobals()
  })
})

describe('listbox — virtual', () => {
  beforeEach(() => {
    // the test DOM has no layout
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(256)
  })

  afterEach(() => {
    vi.restoreAllMocks()
    removePopoverHosts()
  })

  it('renders every Option when `virtual` is not set', async () => {
    await open(mountSelect())
    expect(options()).toHaveLength(1000)
    const listbox = document.querySelector('[data-slot="listbox"]')!
    expect(listbox.hasAttribute('data-virtual')).toBe(false)
    expect(options()[0]!.hasAttribute('aria-setsize')).toBe(false)
  })

  it('renders only the Rows near the view', async () => {
    await open(mountSelect({ virtual: true }))
    expect(document.querySelector('[data-slot="listbox"]')!.hasAttribute('data-virtual')).toBe(true)
    // 256 / 32 Rows in view, 1 for a Row in view in part after a scroll, and 4 after them
    expect(options()).toHaveLength(13)
    expect(options()[0]!.getAttribute('style')).toContain('height: 32px')
    expect(options()[0]!.getAttribute('aria-posinset')).toBe('1')
    expect(options()[0]!.getAttribute('aria-setsize')).toBe('1000')
  })

  it('counts the select-all Row and the Options after it as one set', async () => {
    await open(mountSelect({ virtual: true, multiple: true, selectAll: true }))
    const sets = options().slice(0, 3).map(el => [el.getAttribute('aria-posinset'), el.getAttribute('aria-setsize')])
    expect(sets).toEqual([['1', '1001'], ['2', '1001'], ['3', '1001']])
  })

  it('scrolls to an Active Option that is not rendered', async () => {
    const wrapper = mountSelect({ virtual: true })
    const trigger = await open(wrapper)
    await trigger.trigger('keydown', { key: 'End' })
    await nextTick()
    await nextTick()

    const listbox = document.querySelector('[data-slot="listbox"]')!
    // 1000 Rows of 32, less the 256 of the view
    expect(listbox.scrollTop).toBe(31744)
    const active = document.getElementById(trigger.attributes('aria-activedescendant')!)!
    expect(active.textContent?.trim()).toBe('Item 999')
    expect(active.getAttribute('aria-posinset')).toBe('1000')
  })

  it('keeps the Active Option in the document after a scroll takes it far from the view', async () => {
    const wrapper = mountSelect({ virtual: true, modelValue: 'i500' })
    const trigger = await open(wrapper)
    const listbox = document.querySelector('[data-slot="listbox"]')!
    // a scroll with the wheel or the scrollbar, which does not move the Active Option
    listbox.scrollTop = 0
    listbox.dispatchEvent(new Event('scroll'))
    await nextTick()

    expect(options()[0]!.textContent?.trim()).toBe('Item 0')
    const active = document.getElementById(trigger.attributes('aria-activedescendant')!)
    expect(active?.textContent?.trim()).toBe('Item 500')
    expect(active?.getAttribute('aria-posinset')).toBe('501')
    // the spacers keep the height of all Rows
    const heightOf = (el: Element) => Number.parseFloat((el as HTMLElement).style.height) || 0
    const total = [...listbox.querySelectorAll('[aria-hidden="true"], [role="option"]')]
      .filter(el => el.parentElement === listbox || el.parentElement?.parentElement === listbox)
      .reduce((sum, el) => sum + heightOf(el), 0)
    expect(total).toBe(1000 * 32)
  })

  it('renders the Rows at the offset of the list after the list changes length', async () => {
    const wrapper = mountSelect({ virtual: true, searchable: true })
    await open(wrapper)
    const search = document.querySelector<HTMLInputElement>('[data-slot="select-search"] input')!
    search.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }))
    await nextTick()
    await nextTick()
    const listbox = document.querySelector('[data-slot="listbox"]')!
    expect(listbox.scrollTop).toBe(31744)

    // 19 Options are left, which is less than the old offset
    search.value = '99'
    search.dispatchEvent(new Event('input'))
    await nextTick()
    await nextTick()
    // the new Query puts the Active Option on the first match, so the list shows its start
    expect(options()[0]!.textContent?.trim()).toBe('Item 99')
    expect(listbox.scrollTop).toBe(0)

    // an offset that the engine did not set, with no `scroll` event
    listbox.scrollTop = 0
    search.value = ''
    search.dispatchEvent(new Event('input'))
    await nextTick()
    await nextTick()
    expect(options()[0]!.textContent?.trim()).toBe('Item 0')
    // 13 Rows near the view, and the Active Option, which stays rendered
    expect(options()).toHaveLength(14)
    expect(options().at(-1)!.textContent?.trim()).toBe('Item 99')
  })

  it('scrolls an Option out from under the sticky label of its Group', async () => {
    // the test DOM reports no padding, and the label is one padding below the edge
    const realStyle = window.getComputedStyle
    vi.spyOn(window, 'getComputedStyle').mockImplementation(el => new Proxy(realStyle(el), {
      get(style, key) {
        if (key === 'paddingTop' || key === 'paddingBottom') return '4px'
        const value = Reflect.get(style, key)
        return typeof value === 'function' ? value.bind(style) : value
      },
    }))
    const wrapper = mountSelect({ virtual: true, itemGroup: 'cat', modelValue: 'i250' })
    await open(wrapper)
    const listbox = document.querySelector('[data-slot="listbox"]')!
    // Option 250 is Row 50 of the third Group: 2 * 3228 + 28 + 50 * 32
    const top = 8084
    // the Option starts 2px above the lower edge of the label, which is less than the padding
    listbox.scrollTop = top - 28 + 2
    const trigger = wrapper.get('[data-slot="select-trigger"]')
    await trigger.trigger('keydown', { key: 'ArrowDown' })
    await trigger.trigger('keydown', { key: 'ArrowUp' })
    await nextTick()
    await nextTick()
    expect(listbox.scrollTop).toBe(top - 28)
  })

  it('opens at the Selected Option', async () => {
    await open(mountSelect({ virtual: true, modelValue: 'i500' }))
    const selected = document.querySelector('[role="option"][aria-selected="true"]')!
    expect(selected.textContent?.trim()).toBe('Item 500')
    // the Option is in the middle of the view
    expect(document.querySelector('[data-slot="listbox"]')!.scrollTop).toBe(500 * 32 + 16 - 128)
  })

  it('opens at the Selected Option in the middle of the part of the view below its Group label', async () => {
    await open(mountSelect({ virtual: true, itemGroup: 'cat', modelValue: 'i250' }))
    // 2 Groups of 100 Options and their labels, then the label of the Group of the Option
    const top = 3 * 28 + 250 * 32
    // the label hides the top 28 pixels, so the middle of the rest is at 28 + (256 - 28) / 2
    expect(document.querySelector('[data-slot="listbox"]')!.scrollTop).toBe(top + 16 - (256 + 28) / 2)
  })

  it('scrolls the smallest distance for the keyboard after an open', async () => {
    const wrapper = mountSelect({ virtual: true, modelValue: 'i500' })
    const trigger = await open(wrapper)
    const listbox = document.querySelector('[data-slot="listbox"]')!
    const centered = listbox.scrollTop
    // Rows 501 to 503 are in view below the Selected Option in full, and Row 504 only in part
    for (let step = 0; step < 3; step++) await trigger.trigger('keydown', { key: 'ArrowDown' })
    await nextTick()
    await nextTick()
    expect(listbox.scrollTop).toBe(centered)
    await trigger.trigger('keydown', { key: 'ArrowDown' })
    await nextTick()
    await nextTick()
    expect(listbox.scrollTop).toBe(505 * 32 - 256)
  })

  it('renders `overscan` Options outside the view on each side', async () => {
    await open(mountSelect({ virtual: { overscan: 10 } }))
    // 256 / 32 Rows in view, 1 for a Row in view in part after a scroll, and 10 after them
    expect(options()).toHaveLength(19)
  })

  it('counts an Option within its Group, and takes the height of the Option from the prop', async () => {
    const wrapper = mountSelect({ virtual: { optionHeight: 40 }, itemGroup: 'cat', modelValue: 'i250' })
    await open(wrapper)
    const selected = document.querySelector('[role="option"][aria-selected="true"]')!
    expect(selected.getAttribute('aria-posinset')).toBe('51')
    expect(selected.getAttribute('aria-setsize')).toBe('100')
    expect(selected.getAttribute('style')).toContain('height: 40px')
    // the label of the Group is rendered and names it, also when it is far from the view
    const group = selected.closest('[role="group"]')!
    expect(document.getElementById(group.getAttribute('aria-labelledby')!)?.textContent?.trim()).toBe('Cat 2')
  })
})

describe('virtual rows — scrolling', () => {
  beforeEach(() => {
    // the test DOM has no layout
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(300)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('builds the Rendered Rows again only when a scroll passes an Option height', async () => {
    const groups = [group('', 0, 1000)]
    const builds = vi.fn()
    let rendered!: ReturnType<typeof useVirtualRows<number>>['rendered']
    const wrapper = mount(defineComponent({
      setup() {
        const scroller = useTemplateRef<HTMLElement>('scroller')
        rendered = useVirtualRows({ groups, heights, scroller }).rendered
        watch(rendered, builds)
        return () => h('div', { ref: 'scroller' })
      },
    }), { attachTo: document.body })
    await nextTick()
    const el = wrapper.element as HTMLElement
    const scrollTo = async (top: number) => {
      el.scrollTop = top
      el.dispatchEvent(new Event('scroll'))
      await nextTick()
    }

    await scrollTo(3000)
    builds.mockClear()
    const firstIndex = () => rendered.value.groups[0]!.runs[0]!.firstIndex
    const first = firstIndex()
    await scrollTo(3010)
    await scrollTo(3029)
    expect(builds).not.toHaveBeenCalled()

    await scrollTo(3030)
    expect(builds).toHaveBeenCalledTimes(1)
    expect(firstIndex()).toBe(first + 1)
    wrapper.unmount()
  })
})

describe('listbox — indicator', () => {
  const option = (n: number): ListOption<number> => ({ item: n, key: n, value: n, label: `Item ${n}`, keywords: [], disabled: false, id: `l-opt-${n}`, group: '' })
  const groups: ListGroup<number>[] = [{ label: '', id: 'l-grp-0', options: [option(0), option(1)] }]

  /** Mounts the ListboxView alone, with option 0 selected. */
  function mountListbox(indicator: ListboxIndicator, { checkArea = false, onOptionSelect = () => {} }: {
    checkArea?: boolean
    onOptionSelect?: ListboxContext['onOptionSelect']
  } = {}) {
    const Host = defineComponent(() => {
      provideListboxContext({
        activeDescendantId: ref(undefined),
        activeIndex: ref(-1),
        isSelected: o => o.key === 0,
        setActiveIndex: () => {},
        onOptionSelect,
        setScrollToIndex: () => {},
        virtual: () => undefined,
      })
      return () => h(ListboxView, { id: 'l', state: 'options', groups, indicator, checkArea })
    })
    return mount(Host)
  }

  it('shows `aria-selected` and a tick slot with `tick`', () => {
    const rows = mountListbox('tick').findAll('[role="option"]')
    expect(rows.map(r => r.attributes('aria-selected'))).toEqual(['true', 'false'])
    expect(rows.every(r => r.find('.select-option-check').exists())).toBe(true)
  })

  it('shows no `aria-selected` and no tick slot with `none`', () => {
    const rows = mountListbox('none').findAll('[role="option"]')
    expect(rows).toHaveLength(2)
    expect(rows.map(r => r.attributes('aria-selected'))).toEqual([undefined, undefined])
    expect(rows.some(r => r.find('.select-option-check').exists())).toBe(false)
  })

  describe('checkArea', () => {
    it('marks each row with `data-check-area` only when it is set', () => {
      const marked = (checkArea: boolean) => mountListbox('checkbox', { checkArea })
        .findAll('[role="option"]')
        .map(r => r.attributes('data-check-area'))
      expect(marked(true)).toEqual(['true', 'true'])
      expect(marked(false)).toEqual([undefined, undefined])
    })

    it('gives `part: check` for a click on the check area, and `part: row` for the rest of the row', async () => {
      const onOptionSelect = vi.fn()
      const row = mountListbox('checkbox', { checkArea: true, onOptionSelect }).findAll('[role="option"]')[1]!
      await row.get('.select-option-check').trigger('click')
      await row.get('.truncate').trigger('click')
      expect(onOptionSelect.mock.calls.map(([option, , part]) => [option.key, part])).toEqual([[1, 'check'], [1, 'row']])
    })

    it('gives `part: row` for a click on the check area when it is not set', async () => {
      const onOptionSelect = vi.fn()
      const row = mountListbox('checkbox', { onOptionSelect }).findAll('[role="option"]')[1]!
      await row.get('.select-option-check').trigger('click')
      expect(onOptionSelect.mock.calls.map(([, , part]) => part)).toEqual(['row'])
    })
  })
})
