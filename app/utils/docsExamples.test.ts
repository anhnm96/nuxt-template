import { existsSync, globSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { EXAMPLES, examplesFor } from './docsExamples'

const app = join(import.meta.dirname, '..')

describe('docs examples', () => {
  it('has a Playground page for each Example', () => {
    const missing = EXAMPLES.filter(({ name }) => !existsSync(join(app, `pages/playground/${name}.vue`)))
    expect(missing).toEqual([])
  })

  it('names only components that have a Component Page', () => {
    const documented = globSync('components/**/README.md', { cwd: app }).map(file => basename(dirname(file)).toLowerCase())
    const unknown = EXAMPLES.flatMap(({ components }) => components).filter(name => !documented.includes(name))
    expect(unknown).toEqual([])
  })

  it('gives a component only its own Examples', () => {
    expect(examplesFor('calendar').map(({ name }) => name)).toEqual(['flight-search', 'stay-booking'])
    expect(examplesFor('select').map(({ name }) => name)).toEqual(['flight-search'])
    expect(examplesFor('slider')).toEqual([])
  })
})
