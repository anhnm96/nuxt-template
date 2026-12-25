/**
 * Compares the speed of the working copy with a commit, for components and composables in a production
 * build. Vitest cannot do this: it runs the development build of Vue, which gives other times.
 *
 * Put the file with the measurements in a temporary folder:
 *
 * ```ts
 * import { h, shallowRef } from 'vue'
 * import Tree from '~/components/base/tree/Tree.vue'
 *
 * export default async ({ mount, measure }) => {
 *   const items = shallowRef(makeItems())
 *   mount(() => h(Tree, { 'items': items.value, 'aria-label': 'Files', 'virtual': true }))
 *   await measure('new items array', () => { items.value = [...items.value] })
 * }
 * ```
 *
 * Then run `node tests/bench.mjs <file> [--against <commit>] [--pairs <number>]`. The default is `HEAD`
 * and 5 pairs. A pair runs the file one time for each version, each time in a new process.
 *
 * `measure` calls its function 5 times to warm up and 30 times to measure, and takes the median. Its third
 * parameter changes that: `{ warmup, runs }`.
 *
 * - **Only `app/` comes from the commit.** Both versions use the packages and the auto-import lists of the
 *   working copy. Run `npx nuxt prepare` first when the lists in `.nuxt` are old.
 * - **It has no layout and no paint.** happy-dom is the DOM, so a time covers only the script. Use
 *   `playwright/probe.ts` for the time until the user sees the change.
 * - **It has no Nuxt app.** A call of a function from `#app`, such as `useNuxtApp`, throws.
 */
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import process from 'node:process'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'

const SELF = fileURLToPath(import.meta.url)
const ROOT = resolve(SELF, '../..')
const ENTRY = '\0bench-entry'
/** Stands for `#app` and the other modules of Nuxt. Each import from it is `undefined`. */
const NUXT_STUB = '\0bench-nuxt'
/**
 * The packages whose dependencies a bundle can use. pnpm puts only the direct dependencies of the project
 * in the root `node_modules`, and `vite` and `vue-i18n` are not among them.
 */
const PACKAGE_OWNERS = ['package.json', 'node_modules/nuxt/package.json', 'node_modules/@nuxtjs/i18n/package.json']
  .map(path => realpathSync(join(ROOT, path)))

const { values: args, positionals: [file] } = parseArgs({
  allowPositionals: true,
  options: { against: { type: 'string', default: 'HEAD' }, pairs: { type: 'string', default: '5' }, child: { type: 'boolean' } },
})
if (!file) throw new Error('Usage: node tests/bench.mjs <file> [--against <commit>] [--pairs <number>]')
if (args.child) runBundle(file)
else compare(resolve(file))

async function compare(benchFile) {
  // `native`, because Windows can give a short name such as `USER~1`, and Vite compares paths as text.
  const temp = realpathSync.native(mkdtempSync(join(tmpdir(), 'bench-')))
  try {
    // Without this file, Vite uses a `tsconfig.json` from a folder above for the old sources.
    writeFileSync(join(temp, 'tsconfig.json'), JSON.stringify({
      compilerOptions: { paths: { '~/*': ['./app/*'], '@/*': ['./app/*'] } },
      include: ['app/**/*', 'app/**/*.vue'],
    }))
    execFileSync('git', ['archive', '--output', join(temp, 'app.tar'), args.against, 'app'], { cwd: ROOT })
    // `cwd` keeps the drive letter out of the arguments, because GNU `tar` reads `C:` as a host name.
    execFileSync('tar', ['-xf', 'app.tar'], { cwd: temp })
    const before = await bundle(benchFile, join(temp, 'app'), join(temp, 'before'))
    const after = await bundle(benchFile, join(ROOT, 'app'), join(temp, 'after'))

    const times = { before: {}, after: {} }
    for (let pair = 0; pair < Number(args.pairs); pair++) {
      // The order changes, so that neither version always runs first.
      const order = pair % 2 ? ['after', 'before'] : ['before', 'after']
      for (const version of order) {
        const output = execFileSync(process.execPath, [SELF, '--child', version === 'before' ? before : after], { encoding: 'utf8' })
        for (const [label, time] of Object.entries(JSON.parse(output.trim().split('\n').at(-1)))) (times[version][label] ??= []).push(time)
      }
    }
    const row = (label, ...cells) => console.info(label.padEnd(50), ...cells.map(cell => String(cell).padStart(12)))
    row('median in ms', args.against, 'working copy', 'ratio')
    for (const label of Object.keys(times.after)) {
      const [old, now] = [median(times.before[label]), median(times.after[label])]
      row(label, round(old), round(now), round(now / old))
    }
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
}

/** Builds `benchFile` with the sources in `app`. As in Nuxt, functions and components need no import. */
async function bundle(benchFile, app, outDir) {
  const { resolve: find } = createRequire(PACKAGE_OWNERS[1])
  const load = name => import(pathToFileURL(find(name)).href)
  const [{ build }, { default: vue }, { default: vueJsx }, { createUnimport }] = await Promise.all(['vite', '@vitejs/plugin-vue', '@vitejs/plugin-vue-jsx', 'unimport'].map(load))

  /** Resolves a path that a file in `.nuxt` contains. A path into `app/` goes to `app`, which can be the old version. */
  const locate = path => path.startsWith('../app/') ? join(app, path.slice('../app/'.length)) : path.startsWith('.') ? resolve(ROOT, '.nuxt', path) : path
  const generated = name => readFileSync(join(ROOT, '.nuxt', name), 'utf8')
  const imports = [...generated('imports.d.ts').matchAll(/^export \{ (.+) \} from '(.+)';?$/gm)].flatMap(([, names, from]) =>
    names.split(', ').map((entry) => {
      const [name, as = name] = entry.split(' as ')
      return { name, as, from: locate(from).replaceAll('\\', '/') }
    }))
  const components = new Map([...generated('components.d.ts').matchAll(/^export const (\w+): typeof import\("(\.\.\/app\/.+?)"\)/gm)]
    .map(([, name, path]) => [name, locate(path)])
    .filter(([, path]) => ['', '.ts', '.tsx'].some(extension => existsSync(path + extension))))
  const { injectImports } = createUnimport({ imports, addons: { vueTemplate: true } })

  await build({
    configFile: false,
    tsconfig: join(ROOT, 'tsconfig.json'),
    root: ROOT,
    logLevel: 'error',
    mode: 'production',
    resolve: { alias: { '~': app, '@': app } },
    define: { 'import.meta.dev': 'false', 'import.meta.client': 'true', 'import.meta.server': 'false' },
    build: { outDir, emptyOutDir: true, target: 'esnext', minify: false, copyPublicDir: false, rolldownOptions: { input: ENTRY, shimMissingExports: true, output: { entryFileNames: 'bench.mjs' } } },
    plugins: [{
      name: 'bench-packages',
      enforce: 'pre',
      load: id => id === NUXT_STUB ? 'export {}' : undefined,
      // The measurements and the old sources are outside the project, so they have no `node_modules`.
      async resolveId(id, importer) {
        if (id.startsWith('#')) return NUXT_STUB
        if (!/^(?:@[\w-]+\/)?[\w-]{2}/.test(id) || importer?.includes('node_modules')) return
        for (const owner of PACKAGE_OWNERS) {
          const found = await this.resolve(id, owner, { skipSelf: true })
          if (found) return found
        }
      },
    }, vue(), vueJsx(), {
      name: 'bench',
      enforce: 'post',
      resolveId: id => id === ENTRY ? id : undefined,
      load: id => id === ENTRY ? entrySource(benchFile) : undefined,
      async transform(code, id) {
        if (id.includes('node_modules') || !/\.(?:vue|ts|tsx)$/.test(id.split('?')[0])) return
        const used = new Set()
        const resolved = code.replace(/_?resolveComponent\("(\w+)"(?:, true)?\)/g, (call, name) => {
          if (!components.has(name)) return call
          used.add(name)
          return `Bench${name}`
        })
        const lines = [...used].map(name => `import Bench${name} from ${JSON.stringify(components.get(name))}\n`)
        return { code: (await injectImports(lines.join('') + resolved, id)).code, map: null }
      },
    }],
  })
  return join(outDir, 'bench.mjs')
}

/** The code around the measurements. It is in the bundle, so that it uses the same Vue as the components. */
function entrySource(benchFile) {
  const path = name => JSON.stringify(name.replaceAll('\\', '/'))
  return `
    import { createApp, nextTick } from 'vue'
    import run from ${path(benchFile)}
    import { POPOVER_HOST } from '~/components/base/popover/usePopover'
    import { mountGlobal } from ${path(join(ROOT, 'tests/utils/mountGlobal.ts'))}

    document.body.appendChild(document.createElement('div')).className = POPOVER_HOST.slice(1)
    const { plugins, directives } = mountGlobal()
    const results = {}
    await run({
      mount(render) {
        const el = document.body.appendChild(document.createElement('div'))
        const app = createApp({ render })
        for (const plugin of plugins) app.use(plugin)
        for (const [name, directive] of Object.entries(directives)) app.directive(name, directive)
        app.mount(el)
        return { el, unmount: () => { app.unmount(); el.remove() } }
      },
      async measure(label, change, { runs = 30, warmup = 5 } = {}) {
        const times = []
        for (let i = 0; i < warmup + runs; i++) {
          const start = performance.now()
          await change(i)
          await nextTick()
          times.push(performance.now() - start)
        }
        results[label] = times.slice(warmup).sort((a, b) => a - b)[runs >> 1]
      },
    })
    console.log(JSON.stringify(results))
  `
}

/** Runs one bundle. `compare` starts a new process for each call. */
async function runBundle(path) {
  const { GlobalWindow } = await import('happy-dom')
  const window = new GlobalWindow()
  // Node already has some of these names, such as `Event` and `navigator`, but happy-dom accepts only its own.
  for (const name of Object.getOwnPropertyNames(window)) {
    if (/^(?:[A-Z]\w*(?:Event|Element|Node|Observer|Rect)|Event|Node|Element|Text|Comment|document|navigator|location|getComputedStyle|matchMedia|requestAnimationFrame|cancelAnimationFrame)$/.test(name)) {
      const value = window[name]
      Object.defineProperty(globalThis, name, { value: /^[a-z]/.test(name) && typeof value === 'function' ? value.bind(window) : value, configurable: true, writable: true })
    }
  }
  globalThis.window = window
  await import(pathToFileURL(path).href)
  process.exit(0)
}

function median(times) {
  return times?.toSorted((a, b) => a - b)[times.length >> 1]
}

function round(value) {
  return Number(value?.toPrecision(3))
}
