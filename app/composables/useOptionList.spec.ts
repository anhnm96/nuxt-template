import { createQueryMatcher } from './useOptionList'

// The default filter of `Select`, `Autocomplete` and `Tree`.
describe('createQueryMatcher', () => {
  it('matches a Label that contains the Query, ignoring case and accents', () => {
    const matches = createQueryMatcher('cafe', undefined)!
    expect(matches(null, 'Le Café Noir')).toBe(true)
    expect(matches(null, 'Coffee')).toBe(false)
  })

  it('folds the Query too', () => {
    const matches = createQueryMatcher('  CAFÉ ', undefined)!
    expect(matches(null, 'cafe')).toBe(true)
  })

  it('gives the trimmed Query to `filterFn`, unfolded', () => {
    const filterFn = vi.fn(() => true)
    createQueryMatcher('  Café ', filterFn)!('item', 'Label')
    expect(filterFn).toHaveBeenCalledWith('item', 'Café')
  })

  it('returns null for a blank Query', () => {
    expect(createQueryMatcher('   ', undefined)).toBeNull()
  })
})
