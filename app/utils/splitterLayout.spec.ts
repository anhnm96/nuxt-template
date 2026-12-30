import type { PanelConstraints, ResolvedConstraints } from './splitterLayout'
import {
  adjustLayout,
  defaultLayout,
  draftDrag,
  layoutForGroupSize,
  layoutsEqual,
  resizePanelTo,
  resolveConstraints,
  validateLayout,
} from './splitterLayout'

/** Constraints in percent, with the defaults of `resolveConstraints` filled in. */
function panels(...constraints: PanelConstraints[]): ResolvedConstraints[] {
  return resolveConstraints(constraints, null)!
}

describe('resolveConstraints', () => {
  it('fills in the defaults', () => {
    expect(panels({})).toEqual([{ minSize: 0, maxSize: 100, collapsible: false, collapsedSize: 0, defaultSize: undefined }])
  })

  it('converts pixel sizes with the group size', () => {
    const [panel] = resolveConstraints([{ sizeUnit: 'px', minSize: 200, maxSize: 500, defaultSize: 250, collapsible: true, collapsedSize: 40 }], 1000)!
    expect(panel).toEqual({ minSize: 20, maxSize: 50, defaultSize: 25, collapsible: true, collapsedSize: 4 })
  })

  it('cannot resolve pixel sizes before the group is measured', () => {
    expect(resolveConstraints([{ sizeUnit: 'px', minSize: 200 }], null)).toBeNull()
    expect(resolveConstraints([{ sizeUnit: 'px', minSize: 200 }], 0)).toBeNull()
  })

  it('needs no group size for percent sizes', () => {
    expect(resolveConstraints([{ minSize: 20 }], null)).not.toBeNull()
  })
})

describe('defaultLayout', () => {
  it('uses the default sizes, and shares what is left between the other panels', () => {
    expect(defaultLayout(panels({ defaultSize: 20 }, {}, {}))).toEqual([20, 40, 40])
  })

  it('shares the space evenly without default sizes', () => {
    const layout = defaultLayout(panels({}, {}, {}))
    expect(layout.reduce((a, b) => a + b)).toBeCloseTo(100)
    layout.forEach(size => expect(size).toBeCloseTo(100 / 3))
  })

  it('keeps each panel within its constraints', () => {
    expect(defaultLayout(panels({ defaultSize: 10, minSize: 25 }, {}))).toEqual([25, 75])
  })
})

describe('validateLayout', () => {
  it('scales a layout that does not add up to 100', () => {
    expect(validateLayout([25, 25], panels({}, {}))).toEqual([50, 50])
  })

  it('moves the size a constraint removes to a panel that can take it', () => {
    expect(validateLayout([10, 90], panels({ minSize: 30 }, { maxSize: 100 }))).toEqual([30, 70])
    expect(validateLayout([80, 20], panels({ maxSize: 60 }, {}))).toEqual([60, 40])
  })

  it('snaps a collapsible panel below its minimum', () => {
    const constraints = panels({ collapsible: true, minSize: 20 }, {})
    expect(validateLayout([5, 95], constraints)).toEqual([0, 100])
    expect(validateLayout([15, 85], constraints)).toEqual([20, 80])
  })

  it('gives a panel before a snap what the snap left over', () => {
    // The first Panel takes 25 to reach its minimum. The second gives 25, so it snaps shut and
    // gives 5 more. The third is at its maximum, so only the first Panel can take those 5.
    const constraints = panels({ minSize: 35 }, { minSize: 20, collapsible: true }, { maxSize: 60 })
    expect(validateLayout([10, 30, 60], constraints)).toEqual([40, 0, 60])
  })
})

describe('adjustLayout', () => {
  const pointer = 'pointer' as const

  it('grows the panel before the handle for a positive delta', () => {
    expect(adjustLayout({ layout: [50, 50], constraints: panels({}, {}), handle: 0, delta: 10, trigger: pointer })).toEqual([60, 40])
  })

  it('grows the panel after the handle for a negative delta', () => {
    expect(adjustLayout({ layout: [50, 50], constraints: panels({}, {}), handle: 0, delta: -10, trigger: pointer })).toEqual([40, 60])
  })

  it('stops at a maximum', () => {
    expect(adjustLayout({ layout: [50, 50], constraints: panels({ maxSize: 55 }, {}), handle: 0, delta: 20, trigger: pointer })).toEqual([55, 45])
  })

  it('shrinks the panels after the handle in order, nearest first', () => {
    const constraints = panels({}, { minSize: 10 }, { minSize: 10 })
    expect(adjustLayout({ layout: [40, 30, 30], constraints, handle: 0, delta: 25, trigger: pointer })).toEqual([65, 10, 25])
  })

  it('shrinks the panels before the handle in order, nearest first', () => {
    const constraints = panels({ minSize: 10 }, { minSize: 10 }, {})
    expect(adjustLayout({ layout: [30, 30, 40], constraints, handle: 1, delta: -25, trigger: pointer })).toEqual([25, 10, 65])
  })

  it('limits the delta to the space the growing side can take', () => {
    const constraints = panels({ maxSize: 50 }, { maxSize: 30 }, {})
    expect(adjustLayout({ layout: [20, 20, 60], constraints, handle: 1, delta: 80, trigger: pointer })).toEqual([50, 30, 20])
  })

  it('returns the same layout when nothing can move', () => {
    const layout = [50, 50]
    expect(adjustLayout({ layout, constraints: panels({ minSize: 50 }, { minSize: 50 }), handle: 0, delta: 10, trigger: pointer })).toBe(layout)
    expect(adjustLayout({ layout, constraints: panels({}, {}), handle: 0, delta: 0, trigger: pointer })).toBe(layout)
  })

  it('never changes its input', () => {
    const layout = [50, 50]
    adjustLayout({ layout, constraints: panels({}, {}), handle: 0, delta: 10, trigger: pointer })
    expect(layout).toEqual([50, 50])
  })

  describe('collapse by pointer', () => {
    const constraints = panels({}, { collapsible: true, minSize: 20 })

    it('stays at the minimum until the halfway point', () => {
      expect(adjustLayout({ layout: [70, 30], constraints, handle: 0, delta: 15, trigger: pointer })).toEqual([80, 20])
    })

    it('collapses past the halfway point', () => {
      expect(adjustLayout({ layout: [70, 30], constraints, handle: 0, delta: 21, trigger: pointer })).toEqual([100, 0])
    })

    it('stays collapsed until the halfway point, then opens at the minimum', () => {
      expect(adjustLayout({ layout: [100, 0], constraints, handle: 0, delta: -5, trigger: pointer })).toEqual([100, 0])
      expect(adjustLayout({ layout: [100, 0], constraints, handle: 0, delta: -12, trigger: pointer })).toEqual([80, 20])
    })

    it('stays collapsed when the other side cannot give the minimum', () => {
      const tight = panels({ minSize: 90 }, { collapsible: true, minSize: 20 })
      const layout = [100, 0]
      expect(adjustLayout({ layout, constraints: tight, handle: 0, delta: -12, trigger: pointer })).toBe(layout)
    })
  })

  describe('collapse by keyboard', () => {
    const keyboard = 'keyboard' as const

    it('collapses a panel at its minimum with one step', () => {
      const constraints = panels({}, { collapsible: true, minSize: 20 })
      expect(adjustLayout({ layout: [80, 20], constraints, handle: 0, delta: 5, trigger: keyboard })).toEqual([100, 0])
    })

    it('expands a collapsed panel to its minimum with one step', () => {
      const constraints = panels({}, { collapsible: true, minSize: 30 })
      expect(adjustLayout({ layout: [100, 0], constraints, handle: 0, delta: -5, trigger: keyboard })).toEqual([70, 30])
    })

    it('moves by the step above the minimum', () => {
      const constraints = panels({}, { collapsible: true, minSize: 20 })
      expect(adjustLayout({ layout: [60, 40], constraints, handle: 0, delta: 5, trigger: keyboard })).toEqual([65, 35])
    })
  })
})

describe('resizePanelTo', () => {
  const constraints = panels({}, { collapsible: true, minSize: 20 }, {})

  it('moves the handle after the panel', () => {
    expect(resizePanelTo([30, 40, 30], constraints, 0, 20)).toEqual([20, 50, 30])
  })

  it('moves the handle before the last panel', () => {
    expect(resizePanelTo([30, 40, 30], constraints, 2, 40)).toEqual([30, 30, 40])
  })

  it('collapses a collapsible panel to its collapsed size', () => {
    expect(resizePanelTo([30, 40, 30], constraints, 1, 0)).toEqual([30, 0, 70])
  })
})

describe('layoutForGroupSize', () => {
  const units: PanelConstraints[] = [{ sizeUnit: 'px' }, {}, {}]

  it('keeps the pixel size of a pixel panel, and scales the others', () => {
    // 200px of 1000px, then the group shrinks to 500px.
    const layout = layoutForGroupSize([20, 40, 40], units, 1000, 500)
    expect(layout[0]).toBeCloseTo(40)
    expect(layout[1]).toBeCloseTo(30)
    expect(layout[2]).toBeCloseTo(30)
  })

  it('gives the rest to the last panel when every panel uses pixels', () => {
    const layout = layoutForGroupSize([20, 80], [{ sizeUnit: 'px' }, { sizeUnit: 'px' }], 1000, 500)
    expect(layout[0]).toBeCloseTo(40)
    expect(layout[1]).toBeCloseTo(60)
  })

  it('returns the same layout without a pixel panel, or without both sizes', () => {
    const layout = [20, 40, 40]
    expect(layoutForGroupSize(layout, [{}, {}, {}], 1000, 500)).toBe(layout)
    expect(layoutForGroupSize(layout, units, null, 500)).toBe(layout)
  })
})

describe('layoutsEqual', () => {
  it('ignores floating-point noise', () => {
    expect(layoutsEqual([0.1 + 0.2, 99.7], [0.3, 99.7])).toBe(true)
    expect(layoutsEqual([30, 70], [31, 69])).toBe(false)
    expect(layoutsEqual([50, 50], [100])).toBe(false)
  })
})

describe('draftDrag', () => {
  const constraints = panels({}, { collapsible: true, minSize: 20 })
  const close = (actual: number[], expected: number[]) =>
    expected.forEach((size, index) => expect(actual[index]).toBeCloseTo(size))

  it('is the plain drag above the minimum', () => {
    expect(draftDrag({ layout: [70, 30], constraints, handle: 0, delta: 5 })).toEqual({ layout: [75, 25], release: [75, 25], landing: null })
  })

  it('eases toward the minimum just below it, and lands there', () => {
    // 18% is 2% from the minimum, with 10% to the halfway point: a pull of 0.8.
    const draft = draftDrag({ layout: [70, 30], constraints, handle: 0, delta: 12 })
    close(draft.layout, [80.4, 19.6])
    expect(draft.release).toEqual([80, 20])
    expect(draft.landing).toEqual({ index: 1, collapsed: false })
  })

  it('eases toward the collapsed size past the halfway point, and lands there', () => {
    const draft = draftDrag({ layout: [70, 30], constraints, handle: 0, delta: 25 })
    close(draft.layout, [97.5, 2.5])
    expect(draft.release).toEqual([100, 0])
    expect(draft.landing).toEqual({ index: 1, collapsed: true })
  })

  it('follows the pointer exactly at the halfway point', () => {
    close(draftDrag({ layout: [70, 30], constraints, handle: 0, delta: 20 }).layout, [90, 10])
  })

  it('eases a collapsed panel that grows', () => {
    const draft = draftDrag({ layout: [100, 0], constraints, handle: 0, delta: -4 })
    close(draft.layout, [98.4, 1.6])
    expect(draft.release).toEqual([100, 0])
    expect(draft.landing).toEqual({ index: 1, collapsed: true })

    expect(draftDrag({ layout: [100, 0], constraints, handle: 0, delta: -15 }).landing).toEqual({ index: 1, collapsed: false })
  })

  it('does not ease a panel that cannot collapse', () => {
    expect(draftDrag({ layout: [70, 30], constraints: panels({}, { minSize: 20 }), handle: 0, delta: 15 }).landing).toBeNull()
  })

  it('shows the plain drag when the release cannot reach the point', () => {
    const tight = panels({ minSize: 85 }, { collapsible: true, minSize: 20 })
    expect(draftDrag({ layout: [100, 0], constraints: tight, handle: 0, delta: -12 })).toEqual({ layout: [100, 0], release: [100, 0], landing: null })
  })
})
