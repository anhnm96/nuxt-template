// Letters that NFD cannot take apart, such as ø or ł, are compared with these.
const LATIN_LETTERS = 'abcdefghijklmnopqrstuvwxyz'
const DIACRITICS = /\p{Diacritic}/gu
const LATIN = /\p{Script=Latin}/u
/** The katakana from `ァ` to `ヶ`, and `ヽ` and `ヾ`. The hiragana of each is `0x60` before it in Unicode. */
const KATAKANA = /[\u30A1-\u30F6\u30FD\u30FE]/
/** Full-width Latin letters, digits and marks, and half-width kana. */
const WIDTH_FORMS = /[\uFF01-\uFF9F]+/g
/** Bounds the text cache, so that texts that come and go cannot grow it without limit. */
const TEXT_CACHE_LIMIT = 50_000

function isPrintableAscii(text: string): boolean {
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i)
    if (code < 0x20 || code > 0x7E) return false
  }
  return true
}

/**
 * A fold for one locale. The base sensitivity of its collator decides which accents count:
 * in English `é` is `e`, and in Swedish `ä` stays apart from `a`.
 *
 * Kana fold to full-width hiragana, because a user types `とうきょう` for `トウキョウ` and `ﾄｳｷｮｳ`. The
 * collator treats them as equal, but it can only compare whole texts and a filter needs a substring.
 *
 * Adapted from `createFolder` in ui-sdk (`packages/core/src/foundation/text/match.ts`),
 * without its switch to a new locale when the user's language changes.
 */
export function createFolder(locale?: string) {
  const collator = new Intl.Collator(locale, { sensitivity: 'base', usage: 'search' })
  const foldedChars = new Map<string, string>()
  const foldedTexts = new Map<string, string>()

  function foldChar(char: string): string {
    const cached = foldedChars.get(char)
    if (cached !== undefined) return cached
    const lowered = char.toLowerCase()
    let folded = lowered
    if (char >= '\u0080') {
      // NFC again, because NFD also takes a Hangul syllable apart.
      const stripped = char.normalize('NFD').replace(DIACRITICS, '').normalize('NFC').toLowerCase()
      // A mark alone stays: without its tone mark, a Thai word is another word.
      if (stripped && stripped !== lowered && collator.compare(char, stripped) === 0) {
        folded = stripped
      } else if (LATIN.test(char)) {
        folded = [...LATIN_LETTERS].find(letter => collator.compare(char, letter) === 0) ?? lowered
      }
    }
    if (KATAKANA.test(folded)) folded = String.fromCharCode(folded.charCodeAt(0) - 0x60)
    foldedChars.set(char, folded)
    return folded
  }

  return function fold(text: string): string {
    const cached = foldedTexts.get(text)
    if (cached !== undefined) return cached
    let folded: string
    // Printable ASCII is the fast path. Other text, control characters included, folds one
    // character at a time.
    if (isPrintableAscii(text)) {
      folded = text.toLowerCase()
    } else {
      folded = ''
      // NFC joins a letter and the marks after it, so `ｶﾞ` is one character here, as `ガ` is. NFKC is
      // only for the width: on the whole text it would make `①` equal to `1`.
      const sameWidth = text.replace(WIDTH_FORMS, run => run.normalize('NFKC')).normalize('NFC')
      for (const char of sameWidth) folded += foldChar(char)
    }
    if (foldedTexts.size > TEXT_CACHE_LIMIT) foldedTexts.clear()
    foldedTexts.set(text, folded)
    return folded
  }
}

/**
 * Text for matching what the user typed: case and accents are removed where the language of
 * the runtime ignores them, and kana have one script and one width. In English, `foldText('Łódź')` is
 * `'lodz'`. `foldText('ﾄｳｷｮｳ')` is `'とうきょう'`.
 *
 * The result can have another length than `text`, so an index into it is not an index into `text`.
 */
export const foldText = createFolder()

function isHiddenFromUser(el: Element): boolean {
  return el.hasAttribute('hidden') || el.getAttribute('aria-hidden') === 'true'
}

function collectVisibleText(node: Node): string {
  let text = ''
  for (let child = node.firstChild; child; child = child.nextSibling) {
    if (child.nodeType === Node.TEXT_NODE) text += child.nodeValue ?? ''
    else if (child.nodeType === Node.ELEMENT_NODE && !isHiddenFromUser(child as Element)) text += collectVisibleText(child)
  }
  return text
}

/**
 * The text that a user types to find an element: its visible text with whitespace collapsed,
 * or its `aria-label` when it shows no text, such as an element with only an icon. Text inside
 * `hidden` or `aria-hidden="true"` descendants does not count, so a shortcut hint such as
 * `<kbd aria-hidden="true">⌘C</kbd>` does not join the label.
 *
 * Adapted from `labelOf` in ui-sdk (`packages/core/src/foundation/text/typeahead.ts`).
 */
export function visibleLabelOf(el: HTMLElement) {
  const text = collectVisibleText(el).replace(/\s+/g, ' ').trim()
  return text || (el.getAttribute('aria-label') ?? '')
}
