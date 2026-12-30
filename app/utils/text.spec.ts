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

  it('gives the same text for hiragana, katakana and half-width katakana', () => {
    for (const locale of ['en', 'ja']) {
      const fold = createFolder(locale)
      expect(['とうきょう', 'トウキョウ', 'ﾄｳｷｮｳ'].map(fold)).toEqual(['とうきょう', 'とうきょう', 'とうきょう'])
      // Two half-width characters are one voiced kana. A decomposed text has the mark apart too.
      expect(fold('ｶﾞｲﾄﾞ')).toBe(fold('ガイド'))
      expect(fold('ガイド'.normalize('NFD'))).toBe(fold('がいど'))
      // The long mark is a letter in both scripts, so it stays.
      expect(fold('ｺｰﾋｰ')).toBe('こーひー')
      expect(fold('コーヒー')).toBe('こーひー')
    }
  })

  it('gives full-width letters and digits the width of ASCII', () => {
    expect(fold('Ａｐｐ １２')).toBe('app 12')
  })

  it('leaves the other scripts as they are', () => {
    for (const text of ['日本語', '東京都', '한국어', '🍎 apple']) expect(fold(text)).toBe(text)
    // A tone mark or a vowel point makes another word, and a symbol is not the text that it looks like.
    for (const text of ['น้ำใหม่', 'שָׁלוֹם', 'مُحَمَّد', '①', '㈱', '™']) expect(fold(text)).toBe(text)
  })
})

describe('foldText', () => {
  it('folds kana in the locale of the runtime', () => {
    expect(foldText('ﾄｳｷｮｳ')).toBe(foldText('とうきょう'))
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
