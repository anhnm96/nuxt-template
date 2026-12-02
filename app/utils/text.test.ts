import { createFolder, foldText } from './text'

// A fixed locale, so that the results do not change with the locale of the machine.
const fold = createFolder('en')

describe('createFolder', () => {
  it('removes case and accents', () => {
    expect(fold('Crème Brûlée')).toBe('creme brulee')
  })

  it('folds letters that NFD cannot take apart', () => {
    expect(fold('Łódź')).toBe('lodz')
    expect(fold('Øresund')).toBe('oresund')
  })

  it('keeps an accent that the locale counts as a letter of its own', () => {
    expect(createFolder('sv')('Malmö')).toBe('malmö')
  })

  it('keeps the length, so match ranges stay correct', () => {
    // `'İ'.toLowerCase()` is two UTF-16 units. A fold that used it would move every range after it.
    for (const text of ['İstanbul', 'Łódź', 'Crème', '日本語', '🍎 Apple', '𝐀𝐁𝐂']) {
      expect(fold(text)).toHaveLength(text.length)
    }
  })
})

describe('foldText', () => {
  it('keeps the length in the locale of the runtime', () => {
    for (const text of ['İstanbul', 'Łódź', 'Crème', '🍎 Apple']) {
      expect(foldText(text)).toHaveLength(text.length)
    }
  })
})
