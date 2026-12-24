/**
 * Reads a documentation page into blocks, and answers whether it names something.
 *
 * Shared by `check-docs-current.mjs` and `scripts/check-composable-docs.mjs` of the repo.
 */
import { readFileSync } from 'node:fs'

/**
 * The prose, the tables and the code of a page, each with the heading it is under.
 *
 * Fenced code stays out of the prose: a ``` marker pairs with a real backtick further down and
 * swallows everything between, so a term genuinely present in the prose reads as missing.
 */
export function readPage(file) {
  const blocks = []
  let block = { level: 0, heading: '', prose: [], code: [], rows: [] }
  let fence = 0
  let column = ''

  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const mark = line.match(/^[\s>]*(`{3,})/)
    if (mark && (!fence || mark[1].length >= fence)) {
      fence = fence ? 0 : mark[1].length
      continue
    }
    if (fence) {
      block.code.push(line)
      continue
    }
    const heading = line.match(/^(#{1,6})\s+(.*)$/)
    if (heading) {
      blocks.push(block)
      block = { level: heading[1].length, heading: heading[2].trim(), prose: [line], code: [], rows: [] }
      continue
    }
    block.prose.push(line)

    // A row has the header of its first column, which says what its first cell names.
    const cell = line.match(/^\|((?:\\\||[^|])*)\|/)?.[1].trim()
    if (cell === undefined) column = ''
    else if (!column) column = cell
    else if (!/^:?-+:?$/.test(cell)) block.rows.push({ column, names: backticked(cell) })
  }
  return [...blocks, block]
}

export function backticked(text) {
  return [...text.matchAll(/`([^`]+)`/g)].map(m => m[1].trim())
}

/** Whether a page names `name`, matched loosely — `toggleShow(value?: boolean)`. */
export function mentions(texts, name) {
  const word = new RegExp(`(?<![\\w$-])${name.replace(/\$/g, '\\$&')}(?![\\w$-])`)
  return texts.some(text => word.test(text))
}
