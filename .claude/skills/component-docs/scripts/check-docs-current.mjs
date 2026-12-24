#!/usr/bin/env node
/**
 * Compares the real API of a component in `app/components/base/` against what its README documents.
 *
 * Catches the two mechanical halves of doc drift: something added to the code and never
 * written down, and something written down that no longer exists (or never did — an invented
 * prop reads exactly like a removed one).
 *
 * What it cannot catch: prose that has quietly become untrue. A keymap row, a loading
 * behaviour, an a11y claim — those need the diff read by a human or an agent. Treat a clean
 * run as "the surface matches", not "the docs are correct".
 *
 * Usage, with one target or more:
 *   node check-docs-current.mjs <component-directory>       # against its README.md
 *   node check-docs-current.mjs <path/to/Component.vue>
 *
 * Exits non-zero when the surface and the docs disagree.
 */
import { existsSync, readdirSync, statSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { assertBaseComponent, extractApi } from './lib/api.mjs'
import { backticked, mentions, readPage } from './lib/page.mjs'

const targets = process.argv.slice(2)
if (!targets.length) {
  console.error('usage: node check-docs-current.mjs <component directory | Component.vue> [...]')
  process.exit(1)
}

const partName = file => basename(file, '.vue').replace(/\.client$/, '')

function checkComponent(target) {
  const isFolder = statSync(target).isDirectory()
  const folder = isFolder ? target : dirname(target)
  const page = join(folder, 'README.md')
  if (!existsSync(page)) return { problems: [`  NO README     ${page}`] }

  const files = isFolder ? readdirSync(folder).filter(file => file.endsWith('.vue')) : [basename(target)]
  if (!files.length) return { skipped: 'it has no .vue component, and only the compiled output of one gives an API' }

  const parts = files.map(file => ({ name: partName(file), file: join(folder, file) }))
  // The component with the name of the folder. A folder such as `dnd` has none, only equal parts.
  const main = parts.find(part => part.name.toLowerCase() === basename(folder).replaceAll('-', '').toLowerCase())
    ?? (parts.length === 1 ? parts[0] : undefined)

  // A heading with the name of a part starts the section of that part. The rest is about `main`.
  let owner = main
  let ownerLevel = 0
  const sections = new Map(parts.map(part => [part, []]))
  const blocks = readPage(page)
  for (const block of blocks) {
    // A heading can be `Tabs` or `<Tabs>` in backticks.
    const part = parts.find(({ name }) => name === block.heading.replace(/[`<>]/g, ''))
    if (part) [owner, ownerLevel] = [part, block.level]
    else if (block.level <= ownerLevel) [owner, ownerLevel] = [main, 0]
    if (owner) sections.get(owner).push(block)
  }

  const problems = []
  let checked = 0
  for (const [part, own] of sections) {
    // A part without a section is internal, or the prose about `main` describes it.
    if (part !== main && !own.length) continue
    const api = extractApi(part.file)
    const label = part === main ? '' : ` of \`${part.name}\``
    problems.push(...compareComponent(api, own, part === main ? blocks : own).map(text => text + label))
    checked += api.props.length + api.emits.length + api.slots.length + api.exposed.length
  }
  return { problems, checked }
}

/** `own` holds the tables that describe the component, and `all` each place that can mention a member. */
function compareComponent(api, own, all) {
  const problems = []
  const prose = all.map(block => block.prose.join('\n')).join('\n')
  const terms = backticked(prose)
  const documentsVModel = /v-model/.test(prose)
  /** A `v-model` prop is conventionally documented in prose, not as a props-table row. */
  const models = new Set(documentsVModel ? api.emits.filter(e => e.startsWith('update:')).map(e => e.slice(7)) : [])

  const members = [
    ...api.props.filter(p => !models.has(p.name)).map(p => ['prop', p.name]),
    ...api.emits.filter(e => !(documentsVModel && e.startsWith('update:'))).map(e => ['event', e]),
    ...api.slots.filter(s => s.name !== 'default').map(s => ['slot', s.name]),
    ...api.exposed.map(x => ['exposed', x]),
  ]
  for (const [kind, name] of members) {
    if (!mentions(terms, name)) problems.push(`  UNDOCUMENTED  ${kind} \`${name}\``)
  }

  // The reverse direction: an API-table row that names something the component no longer has.
  const real = new Set([
    ...api.props.map(p => p.name),
    ...api.emits,
    ...api.slots.map(s => s.name),
    ...api.exposed,
  ])
  for (const block of own) {
    // Other tables — keyboard maps, CSS variables — use the same row shape, and `Escape` is no prop.
    if (!/prop|event|emit|slot|api|exposed/i.test(block.heading)) continue
    for (const { column, names } of block.rows) {
      // Under "Slots", a table with a "Prop" column lists what a slot receives.
      if (/slot/i.test(block.heading) && !/slot/i.test(column)) continue
      const name = names[0]
      if (!name || !/^[a-z][\w$]*$/i.test(name) || real.has(name)) continue
      problems.push(`  STALE         \`${name}\` has a row under "${block.heading}", and is not a prop, event, slot or exposed member`)
    }
  }
  return problems
}

// -------------------------------------------------------------------- report

let failed = false
targets.forEach(assertBaseComponent)
for (const target of targets) {
  if (!existsSync(target)) {
    console.info(`${target}\n  NOT FOUND`)
    failed = true
    continue
  }
  const { problems = [], checked, skipped } = checkComponent(target)
  if (problems.length) failed = true
  if (skipped) console.info(`SKIPPED  ${target}: ${skipped}.`)
  else if (problems.length) console.info(`${target}\n${problems.join('\n')}`)
  else console.info(`OK  ${target}: ${checked} member(s).`)
}

if (!failed) console.info('\nNote: this checks the API surface only. Prose can still be out of date.')
process.exit(failed ? 1 : 0)
