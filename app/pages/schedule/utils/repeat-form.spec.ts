import type { Recurrence } from '~/services/schedule'
import { describe, expect, it } from 'vitest'
import { defaultRepeatForm, describeRecurrence, recurrenceToRepeatForm, REPEAT_END, REPEAT_UNIT, repeatFormToRecurrence } from './repeat-form'

// 2026-12-08 is the 2nd Tuesday of the month.
const START = '2026-12-08'

describe('repeat form conversion', () => {
  it('defaults a weekly rule to the weekday of the start', () => {
    expect(repeatFormToRecurrence(defaultRepeatForm(START), START))
      .toEqual({ freq: 'weekly', interval: 1, weekdays: [2], end: { type: 'never' } })
  })

  it('turns a shortcut into a weekly rule', () => {
    const form = { ...defaultRepeatForm(START), unit: REPEAT_UNIT.MON_WED_FRI, interval: 3 }
    expect(repeatFormToRecurrence(form, START)).toMatchObject({ freq: 'weekly', interval: 1, weekdays: [1, 3, 5] })
  })

  it('shows a weekly rule that matches a shortcut as the shortcut', () => {
    const rule: Recurrence = { freq: 'weekly', interval: 1, weekdays: [5, 1, 3], end: { type: 'never' } }
    expect(recurrenceToRepeatForm(rule, START).unit).toBe(REPEAT_UNIT.MON_WED_FRI)
    expect(recurrenceToRepeatForm({ ...rule, interval: 2 }, START).unit).toBe(REPEAT_UNIT.WEEKLY)
  })

  it.each<Recurrence>([
    { freq: 'daily', interval: 3, end: { type: 'count', count: 6 } },
    { freq: 'weekly', interval: 2, weekdays: [0, 4], end: { type: 'until', date: '2027-03-01' } },
    { freq: 'monthly', interval: 1, monthlyBy: 'nthWeekday', end: { type: 'never' } },
    { freq: 'yearly', interval: 1, end: { type: 'never' } },
  ])('round-trips $freq', (rule) => {
    expect(repeatFormToRecurrence(recurrenceToRepeatForm(rule, START), START)).toEqual(rule)
  })

  it('keeps the end condition', () => {
    const form = { ...defaultRepeatForm(START), endType: REPEAT_END.UNTIL, untilDate: '2027-01-01' }
    expect(repeatFormToRecurrence(form, START).end).toEqual({ type: 'until', date: '2027-01-01' })
  })
})

describe('describeRecurrence', () => {
  // Echoes the key and its values, so the test checks what the function asks for.
  const t = (key: string, named?: Record<string, unknown>) =>
    named ? `${key.split('.').pop()}(${Object.values(named).join(',')})` : key.split('.').pop()!

  it('asks for the nth weekday of the start date', () => {
    expect(describeRecurrence({ freq: 'monthly', interval: 1, monthlyBy: 'nthWeekday', end: { type: 'count', count: 6 } }, START, t))
      .toBe('monthly_nth(1,2,2) · count(6)')
  })

  it('lists weekly days Monday first', () => {
    expect(describeRecurrence({ freq: 'weekly', interval: 2, weekdays: [0, 1], end: { type: 'never' } }, START, t))
      .toBe('weekly(2,1list_separator0)')
  })
})
