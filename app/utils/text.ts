// Letters that NFD cannot take apart, such as ø or ł, are compared with these.
const LATIN_LETTERS = 'abcdefghijklmnopqrstuvwxyz'
const DIACRITICS = /\p{Diacritic}/gu
const LATIN = /\p{Script=Latin}/u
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
 * Adapted from `createFolder` in ui-sdk (`packages/core/src/foundation/text/match.ts`),
 * without its switch to a new locale when the user's language changes.
 */
export function createFolder(locale?: string) {
  const collator = new Intl.Collator(locale, { sensitivity: 'base', usage: 'search' })
  const foldedChars = new Map<string, string>()
  const foldedTexts = new Map<string, string>()

  /**
   * Every result has the length of `char`. `'İ'.toLowerCase()` is two UTF-16 units, and one
   * extra unit moves every match range after it.
   */
  function foldChar(char: string): string {
    const cached = foldedChars.get(char)
    if (cached !== undefined) return cached
    const lowered = char.toLowerCase()
    let folded: string | undefined
    if (char < '\u0080') {
      folded = lowered
    } else {
      const stripped = char.normalize('NFD').replace(DIACRITICS, '').toLowerCase()
      if (stripped.length === char.length && stripped !== lowered && collator.compare(char, stripped) === 0) {
        folded = stripped
      } else if (char.length === 1 && LATIN.test(char)) {
        // A letter in `LATIN_LETTERS` is one unit, so a character of two units cannot take one.
        folded = [...LATIN_LETTERS].find(letter => collator.compare(char, letter) === 0)
      }
    }
    folded ??= lowered.length === char.length ? lowered : char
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
      for (const char of text) folded += foldChar(char)
    }
    if (foldedTexts.size > TEXT_CACHE_LIMIT) foldedTexts.clear()
    foldedTexts.set(text, folded)
    return folded
  }
}

/**
 * Text for matching what the user typed: case and accents are removed where the language of
 * the runtime ignores them. In English, `foldText('Łódź')` is `'lodz'`.
 *
 * The result has the same length as `text`. An index into the folded text is therefore the
 * same index into `text`, which is what match highlighting needs.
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
