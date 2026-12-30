#!/usr/bin/env node
/**
 * Compares the options and the return value of each composable that has a page in
 * `content/docs/composables/` with that page.
 *
 * It finds a member that the page does not name, and a table row that names nothing in the source.
 * It cannot find a sentence that became false.
 *
 * It parses one source file and resolves no import, so it does not see a member that comes from a
 * type of another file.
 *
 * Usage, from the project root:
 *   node scripts/check-composable-docs.mjs            # every page
 *   node scripts/check-composable-docs.mjs <page.md>  # some pages
 */
import { globSync, readFileSync } from 'node:fs'
import { basename } from 'node:path'
import process from 'node:process'
import ts from 'typescript'
import { backticked, mentions, readPage } from '../.agents/skills/component-docs/scripts/lib/page.mjs'

/** `members` holds `[kind, name]` pairs, and `words` holds each identifier and string of the code. */
function extractComposable(file, name) {
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true)
  const members = new Map()
  const words = new Set()

  /** The type declarations of this file, by name. */
  const types = new Map()
  const signatures = []
  for (const statement of source.statements) {
    if (ts.isInterfaceDeclaration(statement)) types.set(statement.name.text, statement)
    if (ts.isTypeAliasDeclaration(statement)) types.set(statement.name.text, statement.type)
    if (ts.isFunctionDeclaration(statement) && statement.name?.text === name) signatures.push(statement)
  }
  if (!signatures.length) throw new Error(`${file} does not export a function ${name}`)

  /** Adds the members of an object type. A function type or a type of another file has none here. */
  function add(kind, type) {
    if (!type) return
    if (ts.isTypeReferenceNode(type)) return add(kind, types.get(type.typeName.getText()))
    if (ts.isIntersectionTypeNode(type)) return type.types.forEach(each => add(kind, each))
    for (const member of type.members ?? []) if (member.name) members.set(member.name.getText(), kind)
  }

  for (const { parameters, type, body } of signatures) {
    for (const parameter of parameters) add('option', parameter.type)
    add('return value', type)
    // Without a declared type, the object after `return` is the surface.
    for (const statement of body?.statements ?? []) {
      if (!ts.isReturnStatement(statement) || !statement.expression) continue
      if (!ts.isObjectLiteralExpression(statement.expression)) continue
      for (const property of statement.expression.properties) {
        if (property.name) members.set(property.name.getText(), 'return value')
      }
    }
  }

  ;(function walk(node) {
    if (ts.isIdentifier(node) || ts.isStringLiteral(node)) words.add(node.text)
    ts.forEachChild(node, walk)
  })(source)

  return { members: [...members].map(([member, kind]) => [kind, member]), words }
}

/** `use-option-list.md` documents `useOptionList.ts` in `app/composables/` or a folder of it. */
function checkPage(page) {
  const name = basename(page, '.md').replace(/-(\w)/g, (_, letter) => letter.toUpperCase())
  const [source] = globSync(`app/composables/**/${name}.ts`)
  if (!source) return [`  NO SOURCE     ${name}.ts in app/composables`]

  const { members, words } = extractComposable(source, name)
  const problems = []
  const blocks = readPage(page)
  // The signature is a fence, and it documents what it declares.
  const texts = [
    ...backticked(blocks.map(block => block.prose.join('\n')).join('\n')),
    ...blocks.filter(block => /signature/i.test(block.heading)).map(block => block.code.join('\n')),
  ]
  for (const [kind, member] of members) {
    if (!mentions(texts, member)) problems.push(`  UNDOCUMENTED  ${kind} \`${member}\``)
  }

  for (const { heading, rows } of blocks) {
    for (const cell of rows.flatMap(row => row.names)) {
      // `isSelected(option)` and `binding.bound` name one member each: `isSelected` and `bound`.
      const member = cell.match(/^(?:\w+\.)*([a-z][\w$]*)/i)?.[1]
      if (!member || /^(?:true|false|null|undefined)$/.test(member) || words.has(member)) continue
      problems.push(`  STALE         \`${cell}\` has a row under "${heading}", and is not in ${source}`)
    }
  }
  return problems
}

const pages = process.argv.length > 2 ? process.argv.slice(2) : globSync('content/docs/composables/*.md')
for (const page of pages) {
  const problems = checkPage(page)
  console.info([problems.length ? page : `OK  ${page}`, ...problems].join('\n'))
  if (problems.length) process.exitCode = 1
}
