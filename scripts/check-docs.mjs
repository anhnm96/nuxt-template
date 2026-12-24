#!/usr/bin/env node
/**
 * Runs each check of the docs: the links, the README of each base component, and the page of each
 * documented composable.
 *
 * It checks everything and not only the changed files, because a change to `useOptionList.ts` makes
 * a page in another folder stale. It takes about 2 seconds.
 *
 * Usage:
 *   node scripts/check-docs.mjs
 *
 * An argument is ignored, so lint-staged may append the staged paths.
 */
import { spawnSync } from 'node:child_process'
import { globSync } from 'node:fs'
import { basename, dirname } from 'node:path'
import process from 'node:process'

const SKILL = '.agents/skills/component-docs/scripts'

/**
 * Folders in `app/components/base/` that have no README yet. Remove a folder here when it gets one.
 * Do not add a new component: write its README with the `component-docs` skill.
 */
const NO_README = ['accordion', 'sidebar', 'swap-button', 'textarea']

/** Returns whether the check passed. */
function run(script, targets = []) {
  return spawnSync(process.execPath, [script, ...targets], { stdio: 'inherit' }).status === 0
}

const foldersWith = pattern => new Set(globSync(`app/components/base/*/${pattern}`).map(dirname))

const documented = foldersWith('README.md')
const listed = folder => NO_README.includes(basename(folder))
const missing = [...foldersWith('*.{vue,tsx}')].filter(folder => !documented.has(folder) && !listed(folder))
const outdated = [...documented].filter(listed)
for (const folder of missing) console.error(`NO README  ${folder}: write one with the component-docs skill.`)
for (const folder of outdated) console.error(`${folder} has a README now. Remove it from NO_README in scripts/check-docs.mjs.`)

const passed = [
  !missing.length && !outdated.length,
  run(`${SKILL}/check-doc-links.mjs`, ['app', 'content', 'docs', ...globSync('*.md')]),
  run(`${SKILL}/check-docs-current.mjs`, [...documented]),
  run('scripts/check-composable-docs.mjs'),
]
process.exit(passed.every(Boolean) ? 0 : 1)
