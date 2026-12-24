import type { BrowserContextOptions, CDPSession, Page } from '@playwright/test'
import { chromium, devices } from '@playwright/test'

/**
 * A quick look at a page of the running dev server in Chromium, without the test runner. Use it to
 * find out what a real browser does. Write a spec in `e2e/` for a behaviour that must stay.
 *
 * Start the dev server first. Put the script in a temporary folder, and run it with `node`:
 *
 * ```ts
 * import { probe } from 'file:///C:/path/to/repo/tests/playwright/probe.ts'
 *
 * await probe({
 *   async 'desktop: a composition does not search'({ open, report }) {
 *     const { page, compose } = await open('/playground/autocomplete', '#t-basic')
 *     await page.click('#t-basic')
 *     await compose('ec')
 *     report('text', await page.inputValue('#t-basic'))
 *   },
 * })
 * ```
 */

/** The `userAgent` of an Android phone, for `open`. The app searches during a composition there. */
export const ANDROID = devices['Pixel 7'].userAgent

const BASE_URL = process.env.PROBE_URL ?? 'http://localhost:3007'

/** The dev server compiles a page on its first load, which can take most of a minute. */
const LOAD_TIMEOUT = 60_000

export interface ProbePage {
  page: Page
  /** Types `text` as the open composition of an IME. A second call replaces the text of the first. */
  compose: (text: string) => Promise<void>
  /** Ends the composition with `text`, as a choice in the IME does. */
  commit: (text: string) => Promise<void>
}

export interface ProbeTools {
  /**
   * Opens `path` in a context of its own and waits until the app is ready and `selector` is visible.
   * The probe prints each warning and error of the page after the check.
   */
  open: (path: string, selector: string, options?: BrowserContextOptions) => Promise<ProbePage>
  /** Prints a labelled value below the name of the check. */
  report: (label: string, value: unknown) => void
}

/**
 * Runs the checks at the same time, and prints what each one reports in the order of `checks`. A
 * check that throws does not stop the others. The exit code is then 1.
 */
export async function probe(checks: Record<string, (tools: ProbeTools) => Promise<void>>) {
  const browser = await chromium.launch()

  async function run(check: (tools: ProbeTools) => Promise<void>) {
    const lines: string[] = []
    const problems = new Set<string>()

    async function open(path: string, selector: string, options?: BrowserContextOptions) {
      const context = await browser.newContext({ baseURL: BASE_URL, viewport: { width: 1300, height: 1000 }, ...options })
      const page = await context.newPage()
      page.on('console', message => ['warning', 'error'].includes(message.type()) && problems.add(message.text()))
      page.on('pageerror', error => problems.add(error.message))
      await page.goto(path, { waitUntil: 'domcontentloaded', timeout: LOAD_TIMEOUT })
      await page.waitForFunction(() => window.useNuxtApp?.().isHydrating === false, undefined, { timeout: LOAD_TIMEOUT })
      await page.locator(selector).first().waitFor({ timeout: LOAD_TIMEOUT })
      return { page, ...ime(await context.newCDPSession(page)) }
    }

    try {
      await check({
        open,
        report: (label, value) => lines.push(`  ${label.padEnd(40)} ${typeof value === 'string' ? value : JSON.stringify(value)}`),
      })
    } catch (error) {
      lines.push(`  FAILED ${error instanceof Error ? error.message : error}`)
      process.exitCode = 1
    }
    return [...lines, ...[...problems].map(text => `  PROBLEM ${text}`)]
  }

  try {
    const results = Object.entries(checks).map(([name, check]) => [name, run(check)] as const)
    for (const [name, lines] of results) console.info([name, ...await lines].join('\n'))
  } finally {
    await browser.close()
  }
}

/** Playwright has no API for an IME, so these use the DevTools protocol of Chromium. */
function ime(session: CDPSession): Pick<ProbePage, 'compose' | 'commit'> {
  return {
    async compose(text) {
      await session.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length })
    },
    async commit(text) {
      await session.send('Input.insertText', { text })
    },
  }
}
