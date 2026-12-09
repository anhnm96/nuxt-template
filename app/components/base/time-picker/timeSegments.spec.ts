import type { SegmentLayout, SegmentSpec } from '../segment-input/segmentModel'
import type { TimeFormat } from './timeSegments'
import { columnValues, hourCycleOf, parseTime, reachable, timeLayout, timeToValues, valuesToTime } from './timeSegments'

const shape = (layout: SegmentLayout) => layout.map(item => ('literal' in item ? item.literal : `<${item.key}>`)).join('')

const f24: TimeFormat = { locale: 'en-GB', hourCycle: 24, seconds: false }
const f12: TimeFormat = { locale: 'en-US', hourCycle: 12, seconds: false }

describe('timeLayout', () => {
  it('follows the locale order and separators', () => {
    expect(shape(timeLayout(f24))).toBe('<hour>:<minute>')
    expect(shape(timeLayout(f12))).toBe('<hour>:<minute> <dayPeriod>')
    expect(shape(timeLayout({ locale: 'ja', hourCycle: 12, seconds: false }))).toBe('<dayPeriod><hour>:<minute>')
    expect(shape(timeLayout({ locale: 'de', hourCycle: 24, seconds: true }))).toBe('<hour>:<minute>:<second>')
  })

  it('reads Arabic in its logical order with AM/PM last', () => {
    const ar: TimeFormat = { locale: 'ar', hourCycle: hourCycleOf('ar'), seconds: false }
    expect(ar.hourCycle).toBe(12)
    expect(shape(timeLayout(ar))).toBe('<hour>:<minute> <dayPeriod>')
  })

  /** Browsers put direction marks around some parts; the server's ICU may not. */
  it('drops direction marks and makes every space plain', () => {
    vi.spyOn(Intl.DateTimeFormat.prototype, 'formatToParts').mockReturnValue([
      { type: 'hour', value: '04' },
      { type: 'literal', value: '‏:‏' },
      { type: 'minute', value: '05' },
      { type: 'literal', value: ' ؜' },
      { type: 'dayPeriod', value: 'م' },
    ])
    expect(shape(timeLayout({ locale: 'ar-EG', hourCycle: 12, seconds: false }))).toBe('<hour>:<minute> <dayPeriod>')
  })

  it('names AM and PM in the locale', () => {
    const period = timeLayout({ locale: 'ja', hourCycle: 12, seconds: false }).find(item => 'key' in item && item.key === 'dayPeriod')
    expect(period && 'options' in period && period.options).toEqual(['午前', '午後'])
  })

  it('takes label overrides and steps', () => {
    const [hour] = timeLayout(f24, { hourStep: 2, labels: { hour: 'Stunde' } })
    expect(hour).toMatchObject({ key: 'hour', label: 'Stunde', step: 2, pageStep: 6 })
  })
})

describe('hourCycleOf', () => {
  it('reads the clock of the locale', () => {
    expect(hourCycleOf('en-US')).toBe(12)
    expect(hourCycleOf('ja')).toBe(24)
  })
})

describe('model conversion', () => {
  it('converts both ways in 24-hour time', () => {
    expect(timeToValues('09:30', f24)).toEqual({ hour: 9, minute: 30 })
    expect(valuesToTime({ hour: 9, minute: 30 }, f24)).toBe('09:30')
  })

  it('converts both ways in 12-hour time', () => {
    expect(timeToValues('00:05', f12)).toEqual({ hour: 12, minute: 5, dayPeriod: 0 })
    expect(timeToValues('12:05', f12)).toEqual({ hour: 12, minute: 5, dayPeriod: 1 })
    expect(valuesToTime({ hour: 12, minute: 5, dayPeriod: 0 }, f12)).toBe('00:05')
    expect(valuesToTime({ hour: 9, minute: 5, dayPeriod: 1 }, f12)).toBe('21:05')
  })

  it('gives null while a Segment is empty', () => {
    expect(valuesToTime({ hour: 9, minute: null }, f24)).toBeNull()
    expect(valuesToTime({ hour: 9, minute: 5, dayPeriod: null }, f12)).toBeNull()
  })

  it('carries seconds only with the second Segment', () => {
    const withSeconds = { ...f24, seconds: true }
    expect(timeToValues('09:30', withSeconds)).toEqual({ hour: 9, minute: 30, second: 0 })
    expect(valuesToTime({ hour: 9, minute: 30, second: 15 }, withSeconds)).toBe('09:30:15')
    expect(timeToValues('09:30:15', f24)).toEqual({ hour: 9, minute: 30 })
  })

  it('reads anything other than a time as empty', () => {
    expect(timeToValues('', f24)).toEqual({ hour: null, minute: null })
    expect(timeToValues('25:00', f12)).toEqual({ hour: null, minute: null, dayPeriod: null })
  })
})

describe('columnValues', () => {
  it('starts a 12-hour hour column at 12', () => {
    const [hour] = timeLayout(f12, { hourStep: 3 })
    expect(columnValues(hour as SegmentSpec, f12)).toEqual([12, 3, 6, 9])
  })
})

describe('reachable', () => {
  const range = { lo: 9 * 3600, hi: 17 * 3600 + 30 * 60 }

  it('checks every time the values can still become', () => {
    expect(reachable({ hour: 8, minute: null }, f24, range)).toBe(false)
    expect(reachable({ hour: 17, minute: null }, f24, range)).toBe(true)
    expect(reachable({ hour: 17, minute: 45 }, f24, range)).toBe(false)
  })

  it('counts both halves of the day for an hour without AM/PM', () => {
    expect(reachable({ hour: 3, minute: 0, dayPeriod: null }, f12, range)).toBe(true)
    expect(reachable({ hour: 3, minute: 0, dayPeriod: 0 }, f12, range)).toBe(false)
  })
})

describe('parseTime', () => {
  it('reads common forms', () => {
    expect(parseTime('9:30', f24)).toEqual({ hour: 9, minute: 30 })
    expect(parseTime('0930', f24)).toEqual({ hour: 9, minute: 30 })
    expect(parseTime('９：３０', f24)).toEqual({ hour: 9, minute: 30 })
    expect(parseTime('9:30 PM', f24)).toEqual({ hour: 21, minute: 30 })
    expect(parseTime('午後9時30分', { ...f24, locale: 'ja' })).toEqual({ hour: 21, minute: 30 })
    expect(parseTime('21:30', f12)).toEqual({ hour: 9, minute: 30, dayPeriod: 1 })
  })

  it('rejects text that is not a time', () => {
    expect(parseTime('hello', f24)).toBeNull()
    expect(parseTime('25:00', f24)).toBeNull()
    expect(parseTime('13:00 PM', f24)).toBeNull()
    expect(parseTime('2026-01-01', f24)).toBeNull()
  })
})
