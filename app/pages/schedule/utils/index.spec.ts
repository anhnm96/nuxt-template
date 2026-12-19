import { describe, expect, it } from 'vitest'
import { tooltipRegions } from './index'

describe('tooltipRegions', () => {
  it('opens away from the nearer edge, with a middle band opening forward', () => {
    expect(tooltipRegions(7, 'horizontal', () => undefined).map(region => region.placement))
      .toEqual(['right', 'right', 'right', 'right', 'left', 'left', 'left'])
    expect(tooltipRegions(2, 'horizontal', () => undefined).map(region => region.placement))
      .toEqual(['right', 'left'])
  })

  it('turns the same rule a quarter, for a grid of rows', () => {
    // The month always draws six week rows.
    expect(tooltipRegions(6, 'vertical', () => undefined).map(region => region.placement))
      .toEqual(['bottom', 'bottom', 'bottom', 'top', 'top', 'top'])
  })

  it('gives a grid of one band no regions', () => {
    expect(tooltipRegions(1, 'horizontal', () => undefined)).toEqual([])
    expect(tooltipRegions(1, 'vertical', () => undefined)).toEqual([])
  })

  it('reads a band box only when asked', () => {
    const box = DOMRect.fromRect({ x: 10, y: 0, width: 50, height: 400 })
    const regions = tooltipRegions(3, 'horizontal', index => (index === 1 ? box : undefined))
    expect(regions[1]!.box()).toBe(box)
    expect(regions[0]!.box()).toBeUndefined()
  })
})
