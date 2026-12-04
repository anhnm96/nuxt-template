import type { ColumnConstraints } from './columnWidths'
import type { ResizeTrigger } from '~/utils/splitterLayout'
import { describe, expect, it } from 'vitest'
import { total } from '~/utils/splitterLayout'
import { clampWidth, columnRange, edgeOf, fitLayout, moveHandle, resizeExpand, toPercent, toPixels } from './columnWidths'

const round = (widths: number[]) => widths.map(width => Math.round(width * 1000) / 1000)

/** `moveHandle` on pixel widths, as fit mode calls it: a Layout of their own sum. */
function movePx(widths: number[], columns: ColumnConstraints[], index: number, delta: number, trigger: ResizeTrigger = 'pointer') {
  const tableWidth = total(widths)
  return round(toPixels(moveHandle({ layout: toPercent(widths), columns, tableWidth, index, delta, trigger }), tableWidth))
}

describe('moveHandle', () => {
  const columns: ColumnConstraints[] = [{ defaultWidth: 200, minWidth: 100 }, { defaultWidth: 200, minWidth: 100 }, { defaultWidth: 200, minWidth: 100 }]
  const widths = [200, 200, 200]

  it('gives the space to the next column and keeps the sum', () => {
    expect(movePx(widths, columns, 0, 50)).toEqual([250, 150, 200])
  })

  it('cascades to the columns after the next one at its minimum', () => {
    expect(movePx(widths, columns, 0, 150)).toEqual([350, 100, 150])
  })

  it('cascades to the columns before the handle when the column shrinks past its minimum', () => {
    expect(movePx(widths, columns, 1, -150)).toEqual([150, 100, 350])
  })

  it('stops at a maximum', () => {
    const limited = [{ ...columns[0]!, maxWidth: 230 }, columns[1]!, columns[2]!]
    expect(movePx(widths, limited, 0, 100)).toEqual([230, 170, 200])
  })

  it('moves nothing when every column on the shrinking side is at its minimum', () => {
    expect(movePx([100, 100, 400], columns, 1, -50)).toEqual([100, 100, 400])
  })

  it('collapses a column past the halfway point, as the Splitter does', () => {
    const collapsible = [{ ...columns[0]!, collapsible: true, collapsedWidth: 20 }, columns[1]!, columns[2]!]
    expect(movePx(widths, collapsible, 0, -150)).toEqual([20, 380, 200])
    expect(movePx(widths, collapsible, 0, -130)).toEqual([100, 300, 200])
  })

  it('collapses a column at its minimum with one keyboard step', () => {
    const collapsible = [{ ...columns[0]!, collapsible: true }, columns[1]!, columns[2]!]
    expect(movePx([100, 300, 200], collapsible, 0, -10, 'keyboard')).toEqual([0, 400, 200])
  })

  it('converts the delta with the table width of a fluid Layout', () => {
    expect(round(moveHandle({ layout: [30, 30, 40], columns, tableWidth: 1000, index: 0, delta: 100, trigger: 'pointer' }))).toEqual([40, 20, 40])
  })
})

describe('resizeExpand', () => {
  const columns: ColumnConstraints[] = [{ defaultWidth: 200, minWidth: 100, maxWidth: 300 }, { defaultWidth: 200 }]

  it('changes only the column before the handle', () => {
    expect(resizeExpand([200, 200], columns, 0, 50, 'pointer')).toEqual([250, 200])
  })

  it('clamps to the limits', () => {
    expect(resizeExpand([200, 200], columns, 0, 500, 'pointer')).toEqual([300, 200])
    expect(resizeExpand([200, 200], columns, 0, -500, 'pointer')).toEqual([100, 200])
  })

  it('resizes the last column', () => {
    expect(resizeExpand([200, 200], columns, 1, 40, 'pointer')).toEqual([200, 240])
  })

  it('collapses and expands with one keyboard step', () => {
    const collapsible = [{ ...columns[0]!, collapsible: true }, columns[1]!]
    const collapsed = resizeExpand([100, 200], collapsible, 0, -10, 'keyboard')
    expect(collapsed).toEqual([0, 200])
    expect(resizeExpand(collapsed, collapsible, 0, 10, 'keyboard')).toEqual([100, 200])
  })
})

describe('fitLayout', () => {
  const columns: ColumnConstraints[] = [{ defaultWidth: 200, minWidth: 150 }, { defaultWidth: 200 }]

  it('fits to the pixel limits of the table width and keeps the sum', () => {
    expect(round(toPixels(fitLayout(toPercent([100, 300]), columns, 400), 400))).toEqual([150, 250])
  })

  it('scales a Layout that does not add up to 100', () => {
    expect(round(fitLayout([50, 150], columns, 1000))).toEqual([25, 75])
  })
})

describe('helpers', () => {
  it('snaps at the halfway point', () => {
    const column = { defaultWidth: 100, minWidth: 100, collapsible: true, collapsedWidth: 20 }
    expect(clampWidth(column, 59)).toBe(20)
    expect(clampWidth(column, 61)).toBe(100)
  })

  it('converts between pixels and percent', () => {
    expect(toPercent([100, 300])).toEqual([25, 75])
    expect(toPercent([0, 0])).toEqual([50, 50])
    expect(toPixels([25, 75], 800)).toEqual([200, 600])
  })

  it('finds the end edge of a column', () => {
    expect(edgeOf([100, 200, 300], 1)).toBe(300)
  })

  it('reports the limits, with the table width as the maximum in fit and fluid mode', () => {
    const columns = [{ defaultWidth: 100, minWidth: 50 }, { defaultWidth: 100, minWidth: 50, collapsible: true }]
    expect(columnRange(columns, [100, 100], 0, 'fit')).toEqual({ min: 50, max: 200 })
    expect(columnRange(columns, [100, 100], 0, 'fluid')).toEqual({ min: 50, max: 200 })
    expect(columnRange(columns, [100, 100], 1, 'expand')).toEqual({ min: 0, max: undefined })
  })
})
