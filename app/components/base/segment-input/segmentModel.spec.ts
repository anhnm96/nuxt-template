import type { SegmentSpec } from './segmentModel'
import { endValue, gridValues, removeFrom, stepValue, textOf, typeDigit, typeLetter } from './segmentModel'

const hour24: SegmentSpec = { key: 'hour', label: 'hour', min: 0, max: 23, digits: 2 }
const hour12: SegmentSpec = { key: 'hour', label: 'hour', min: 1, max: 12, digits: 2 }
const minute: SegmentSpec = { key: 'minute', label: 'minute', min: 0, max: 59, digits: 2 }
const period: SegmentSpec = { key: 'dayPeriod', label: 'AM/PM', min: 0, max: 1, options: ['午前', '午後'], aliases: ['am', 'pm'] }

describe('typeDigit', () => {
  it('finishes at once when no other digit can follow', () => {
    expect(typeDigit(hour24, null, '3')).toEqual({ done: true, value: 3, pending: null })
    expect(typeDigit(minute, null, '7')).toEqual({ done: true, value: 7, pending: null })
  })

  it('waits for a second digit while one can follow', () => {
    const first = typeDigit(hour24, null, '1')
    expect(first).toEqual({ done: false, value: null, pending: { key: 'hour', text: '1' } })
    expect(typeDigit(hour24, first.pending, '3')).toEqual({ done: true, value: 13, pending: null })
  })

  it('starts again when the digit would go past max', () => {
    const first = typeDigit(hour24, null, '2')
    expect(typeDigit(hour24, first.pending, '7')).toEqual({ done: true, value: 7, pending: null })
  })

  it('gives null for a done entry below min', () => {
    const first = typeDigit(hour12, null, '0')
    expect(first.done).toBe(false)
    expect(typeDigit(hour12, first.pending, '0')).toEqual({ done: true, value: null, pending: null })
    expect(typeDigit(hour12, null, '1').done).toBe(false)
  })

  it('ignores Pending Digits of another Segment', () => {
    expect(typeDigit(minute, { key: 'hour', text: '1' }, '3').pending).toEqual({ key: 'minute', text: '3' })
  })
})

describe('typeLetter', () => {
  it('matches the aliases when every name starts with the letter', () => {
    expect(typeLetter(period, 'p')).toBe(1)
    expect(typeLetter(period, 'A')).toBe(0)
    expect(typeLetter(period, '午')).toBeUndefined()
  })

  it('matches the names when only one starts with the letter', () => {
    expect(typeLetter({ ...period, options: ['AM', 'PM'] }, 'P')).toBe(1)
  })

  it('takes no letter in a number Segment', () => {
    expect(typeLetter(minute, 'a')).toBeUndefined()
  })
})

describe('stepValue', () => {
  it('wraps at each end', () => {
    expect(stepValue(minute, 59, 1)).toBe(0)
    expect(stepValue(minute, 0, -1)).toBe(59)
    expect(stepValue(hour12, 12, 1)).toBe(1)
  })

  it('starts an empty Segment at the first or last value', () => {
    expect(stepValue(minute, null, 1)).toBe(0)
    expect(stepValue(minute, null, -1)).toBe(59)
  })

  it('snaps a value off the grid in the direction of the step', () => {
    const quarter = { ...minute, step: 15 }
    expect(stepValue(quarter, 7, 1)).toBe(15)
    expect(stepValue(quarter, 7, -1)).toBe(0)
    expect(stepValue(quarter, 45, 1)).toBe(0)
    expect(stepValue(quarter, null, -1)).toBe(45)
  })

  it('anchors the grid at 0, so a 12-hour hour steps through 12', () => {
    const everyTwo = { ...hour12, step: 2 }
    expect(stepValue(everyTwo, 10, 1)).toBe(12)
    expect(stepValue(everyTwo, 12, 1)).toBe(2)
    expect(stepValue(everyTwo, null, 1)).toBe(2)
  })

  it('takes an explicit size for the page keys', () => {
    expect(stepValue(minute, 50, 1, 15)).toBe(0)
  })
})

describe('endValue', () => {
  it('stays on the step grid', () => {
    expect(endValue({ ...minute, step: 15 }, 'last')).toBe(45)
    expect(endValue(hour12, 'first')).toBe(1)
  })
})

describe('gridValues', () => {
  it('lists the multiples of the step in range', () => {
    expect(gridValues({ ...minute, step: 15 })).toEqual([0, 15, 30, 45])
    expect(gridValues({ ...hour12, step: 3 })).toEqual([3, 6, 9, 12])
    expect(gridValues({ ...minute, step: 90 })).toEqual([0])
    expect(gridValues({ ...hour12, step: 13 })).toHaveLength(12)
  })
})

describe('removeFrom', () => {
  it('removes the last Pending Digit, then empties, then moves back', () => {
    expect(removeFrom(hour24, 9, { key: 'hour', text: '12' }, true))
      .toEqual({ value: 9, pending: { key: 'hour', text: '1' }, moveBack: false })
    expect(removeFrom(hour24, 9, null, true)).toEqual({ value: null, pending: null, moveBack: false })
    expect(removeFrom(hour24, null, null, true)).toEqual({ value: null, pending: null, moveBack: true })
  })

  it('never moves back with Delete', () => {
    expect(removeFrom(hour24, null, null, false).moveBack).toBe(false)
  })
})

describe('textOf', () => {
  it('pads numbers and names options', () => {
    expect(textOf(minute, 5)).toBe('05')
    expect(textOf(period, 1)).toBe('午後')
    expect(textOf(minute, null)).toBe('')
  })
})
