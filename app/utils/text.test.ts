import { createFolder, foldText, visibleLabelOf } from './text'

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

describe('visibleLabelOf', () => {
  function row(html: string) {
    const el = document.createElement('div')
    el.innerHTML = html
    return el
  }

  it('collapses the whitespace of the markup', () => {
    expect(visibleLabelOf(row('\n  <span>Save</span>\n  <span>as</span>\n'))).toBe('Save as')
  })

  it('skips text marked aria-hidden, such as a shortcut hint', () => {
    expect(visibleLabelOf(row('Copy <kbd aria-hidden="true">⌘C</kbd>'))).toBe('Copy')
  })

  it('skips text in a hidden descendant', () => {
    expect(visibleLabelOf(row('<span hidden>Draft</span> Publish'))).toBe('Publish')
  })

  it('uses aria-label when the row shows no text', () => {
    const el = row('<svg aria-hidden="true"></svg>')
    el.setAttribute('aria-label', 'Delete')
    expect(visibleLabelOf(el)).toBe('Delete')
  })

  it('prefers the visible text to aria-label', () => {
    const el = row('Copy')
    el.setAttribute('aria-label', 'Copy to clipboard')
    expect(visibleLabelOf(el)).toBe('Copy')
  })
})
