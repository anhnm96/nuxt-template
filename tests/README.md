# Tests and measurements

This page tells how to check a change in this repo. It also lists the traps that gave a wrong answer before.

| Question | Tool |
| --- | --- |
| Does the logic work? | A spec beside the source: `npx vitest run <paths>` |
| Does it work with real layout, focus, drag or an IME? | [`playwright/probe.ts`](playwright/probe.ts) for a quick look, a spec in `playwright/e2e/` for a behavior that must stay |
| Did a refactor change the behavior? | [Compare it with the old version](#compare-a-refactor-with-the-old-version) |
| Is it faster? | [`bench.mjs`](bench.mjs) |

## Vitest

- **Name each spec `*.spec.ts`,** and not `*.test.ts`.
- **Run one Vitest process at a time.** Two at once use the same Nuxt Content SQLite file, and one stops with
  `no such table: _content_info`. Give all paths to one `vitest run`, which runs the files in parallel.
- **Do not trust a run that lost a worker** (exit code 134). It does not report the specs of that worker.
- **Compare failures with `HEAD`.** Some specs fail without your change, and `npx vue-tsc --noEmit` shows about
  100 errors without it. Look for new failures, and not for zero.
- **Guard a development warning with `isDev`,** not with `import.meta.dev`, which is `false` here. A spec
  cannot see a warning behind it.
- **`console.error` throws,** because of `setup-vitest.ts`. A Vue warning only prints.
- **An AI agent does not see the console output of a spec that passes.** Vitest gives it another reporter.
  Write the values to a file, or put them in an `expect` that fails.
- **happy-dom is not a browser.** It has no layout and no transitions, and `trigger('click')` does not move
  focus. A `keydown` that a spec sends to a button does not become a click. A spec that sends only the `click`
  does not show that the key works. Check such a key in a real browser.

## A spec must be able to fail

Before you trust a new spec, break the line that it covers. Then run the spec, and make sure that it fails. In the
Tree, this found two rules with no spec, and a comparison in the source that could never be `false`.

## Compare a refactor with the old version

Specs cover only the cases that someone thought of. One refactor of the Tree stopped the page on a repeated
Key, and another one took focus from a field in a slot. All specs passed both times. Random input in both versions
found the second defect.

1. Put the old version in a temporary folder of `app/`. Do not use `app/components/`, because Nuxt registers the
   copy there under the same name.

   ```sh
   mkdir app/old.tmp
   git archive -o app/old.tmp/old.tar HEAD app/components/base/tree
   tar -xf app/old.tmp/old.tar -C app/old.tmp --strip-components=4
   ```

2. In the copy, find each component tag that has no import, and import that component by path. Without an import,
   Nuxt gives the tag the new version. A component that renders itself also needs this: in the old
   `TreeRow.vue`, add `import SelfRow from './TreeRow.vue'` and write `<SelfRow>` for `<TreeRow>`.
3. Write a spec that runs the same random steps on both versions. It compares a trace of the events, the focus and
   the HTML. This one is `app/components/base/tree/compare.tmp.spec.ts`:

   ```ts
   import { mount } from '@vue/test-utils'
   import { mountGlobal } from '../../../../tests/utils/mountGlobal'
   import OldTree from '../../../old.tmp/Tree.vue'
   import NewTree from './Tree.vue'

   /** Random numbers from a seed, so that a run with a difference can run again. */
   function randomFrom(seed: number) {
     return () => (seed = (seed * 48271) % 2147483647) / 2147483647
   }

   async function traceOf(component: any, seed: number) {
     const random = randomFrom(seed)
     const pick = <T>(list: T[]) => list[Math.floor(random() * list.length)]!
     const trace: string[] = []
     const makeItems = () => pick([[], [{ id: 'a', label: 'A' }], [{ id: 'b', label: 'B', children: [{ id: 'a', label: 'A' }] }]])
     const wrapper = mount(component, {
       props: { 'items': makeItems(), 'itemKey': 'id', 'virtual': random() < 0.5, 'onUpdate:expanded': (keys: Key[]) => trace.push(`expanded ${keys}`) },
       attachTo: document.body,
       global: mountGlobal(),
     })
     for (let step = 0; step < 30; step++) {
       const rows = wrapper.findAll<HTMLElement>('[role="treeitem"]')
       await pick([
         () => rows.length && pick(rows).element.focus(),
         () => rows.length && pick(rows).trigger('click'),
         () => document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: pick(['ArrowDown', 'ArrowRight', 'ArrowLeft']), bubbles: true })),
         () => wrapper.setProps({ items: makeItems() }),
         () => wrapper.setProps({ searchQuery: pick(['', 'a', 'none']) }),
       ])()
       await nextTick()
       // `useId` gives each mount other ids.
       trace.push(`focus: ${document.activeElement!.outerHTML} page: ${wrapper.html()}`.replace(/v-\d+(?:-\d+)*/g, 'id'))
     }
     wrapper.unmount()
     return trace
   }

   it('does the same as the old version', async () => {
     for (let seed = 1; seed <= 200; seed++) expect(await traceOf(NewTree, seed), `seed ${seed}`).toEqual(await traceOf(OldTree, seed))
   }, 60_000)
   ```

4. **Break the old copy, and run the spec again.** The comparison must fail. A trace that does not show which
   element has focus can miss a defect. So can steps that never move focus.
5. Add the input that a consumer gives by mistake or by habit:
   - a repeated Key
   - an inline accessor
   - a parent that refuses a write
   - a control in a slot
   - several steps in one tick
6. Remove the folder and the spec.

This does not compare the files in `composables/` and `utils/`. Both versions use the new ones.

## Measure speed

`node tests/bench.mjs <file>` compares the speed of the working copy with a commit, in a production build. The
comment at the start of the script has an example. These traps gave a wrong number before:

- **The development build gives other times.** It showed 8% more time for a change that cost about 20% in
  production. It also showed 250 ms for a search that takes about 100 ms in production.
- **A part alone is not the component.** `useTree` with a plain object of accessors was fast. In `Tree.vue`,
  the accessors are `props`, and the build took about five times as long.
- **A small difference can be noise.** With no change in the source, the default settings gave a ratio of 1.00 to
  1.02. With fewer pairs or runs, the ratio was between 0.8 and 1.2. Measure one time before your change, to see
  the noise of your computer.

Count the renders and the calls before you measure time. A count is exact, and a spec can check it. For an example,
see "Tree — rendering" in `Tree.spec.ts`. The `vue-stable-computed` skill tells when a time is worth a change.

## A real browser

- **Playwright does not start the app.** Start it on port 3000, which is the host in
  [`playwright.config.ts`](../playwright.config.ts). For another port, use a temporary copy of the config in the
  root of the repo.
- **`probe.ts` uses port 3007.** Set `PROBE_URL` for another one.
- **For a temporary page, add one file to `app/pages/playground/`.** The dev server does not always register a
  page in a new folder.
