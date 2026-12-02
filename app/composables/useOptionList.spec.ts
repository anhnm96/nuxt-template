import type { FilterFn } from './useOptionList'
import { createQueryMatcher, useOptionList } from './useOptionList'

// The default filter of `Select`, `Autocomplete` and `Tree`.
describe('createQueryMatcher', () => {
  it('matches a Label that contains the Query, ignoring case and accents', () => {
    const matches = createQueryMatcher('cafe', undefined)!
    expect(matches(null, 'Le Café Noir')).toBe(1)
    expect(matches(null, 'Coffee')).toBe(0)
  })

  it('folds the Query too', () => {
    const matches = createQueryMatcher('  CAFÉ ', undefined)!
    expect(matches(null, 'cafe')).toBe(1)
  })

  it('matches a keyword when the Label does not match', () => {
    const matches = createQueryMatcher('usa', undefined)!
    expect(matches(null, 'United States', ['US', 'USA'])).toBe(1)
    expect(matches(null, 'United Kingdom', ['UK'])).toBe(0)
  })

  it('gives the trimmed Query to `filterFn`, unfolded', () => {
    const filterFn = vi.fn(() => true)
    createQueryMatcher('  Café ', filterFn)!('item', 'Label')
    expect(filterFn).toHaveBeenCalledWith('item', 'Café')
  })

  it('reads `true` and `false` from `filterFn` as 1 and 0, and passes a score through', () => {
    expect(createQueryMatcher<string>('q', () => true)!('a', 'a')).toBe(1)
    expect(createQueryMatcher<string>('q', () => false)!('a', 'a')).toBe(0)
    expect(createQueryMatcher<string>('q', () => 0.4)!('a', 'a')).toBe(0.4)
  })

  it('returns null for a blank Query', () => {
    expect(createQueryMatcher('   ', undefined)).toBeNull()
  })
})

interface Fruit { name: string, group?: string, aliases?: string[] }

function list(items: Fruit[], query: string, filterFn?: FilterFn<Fruit>) {
  return useOptionList<Fruit>({
    items,
    accessors: { itemLabel: 'name', itemValue: 'name', itemGroup: 'group', itemKeywords: 'aliases' },
    id: 'list',
    query,
    // A getter, as the hosts pass it: `toValue` would call a bare function with no arguments.
    filterFn: () => filterFn,
    selectedValues: [],
    componentName: 'Test',
  })
}

const names = (l: ReturnType<typeof list>) => l.visibleOptions.value.map(o => o.label)

/** Ranks a Label that starts with the Query above one that only contains it. */
const prefixFirst: FilterFn<Fruit> = (item, q) => {
  const at = item.name.toLowerCase().indexOf(q.toLowerCase())
  return at === -1 ? 0 : at === 0 ? 2 : 1
}

describe('useOptionList — ranking', () => {
  it('keeps the order of `items` with the default filter', () => {
    const l = list([{ name: 'Pineapple' }, { name: 'Grape' }, { name: 'Apple' }], 'ap')
    expect(names(l)).toEqual(['Pineapple', 'Grape', 'Apple'])
  })

  it('sorts by score, best first, when `filterFn` returns a number', () => {
    const l = list([{ name: 'Pineapple' }, { name: 'Grape' }, { name: 'Apple' }, { name: 'Kiwi' }], 'ap', prefixFirst)
    expect(names(l)).toEqual(['Apple', 'Pineapple', 'Grape'])
  })

  it('keeps the order of `items` between equal scores', () => {
    const l = list([{ name: 'Grape' }, { name: 'Apple' }, { name: 'Pineapple' }, { name: 'Apricot' }], 'ap', prefixFirst)
    expect(names(l)).toEqual(['Apple', 'Apricot', 'Grape', 'Pineapple'])
  })

  it('orders each Group by its best Option, and keeps the Options of a Group best first', () => {
    const l = list([
      { name: 'Grape', group: 'Vine' },
      { name: 'Pineapple', group: 'Tropical' },
      { name: 'Apple', group: 'Orchard' },
      { name: 'Papaya', group: 'Tropical' },
      { name: 'Apricot', group: 'Tropical' },
    ], 'ap', prefixFirst)
    expect(l.groups.value.map(g => [g.label, g.options.map(o => o.label)])).toEqual([
      ['Orchard', ['Apple']],
      ['Tropical', ['Apricot', 'Pineapple', 'Papaya']],
      ['Vine', ['Grape']],
    ])
  })

  it('hides an Option that scores 0, less than 0 or NaN', () => {
    const scores: Record<string, number> = { a: 1, b: 0, c: -1, d: Number.NaN }
    const l = list(['a', 'b', 'c', 'd'].map(name => ({ name })), 'x', item => scores[item.name]!)
    expect(names(l)).toEqual(['a'])
  })

  it('matches `itemKeywords` with the default filter', () => {
    const l = list([{ name: 'United States', aliases: ['US', 'USA'] }, { name: 'Uruguay' }], 'usa')
    expect(names(l)).toEqual(['United States'])
  })
})
