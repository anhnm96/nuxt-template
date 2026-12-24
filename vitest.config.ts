import { fileURLToPath } from 'node:url'
import { defineVitestConfig } from '@nuxt/test-utils/config'
import { configDefaults } from 'vitest/config'
// import { playwright } from '@vitest/browser-playwright'

export default defineVitestConfig({
  test: {
    globals: true,
    environment: 'nuxt',
    restoreMocks: true,
    // Each worker holds a full Nuxt environment. With the default count, a machine with 16 GB can use
    // all its memory: workers then abort with exit code 134, and the run loses their specs.
    maxWorkers: 4,
    // Playwright e2e specs are run by Playwright, not Vitest. `.claude/worktrees` holds
    // sibling checkouts of this repo at other commits — their specs are not ours to run,
    // and they fail against whatever the current tree has renamed.
    exclude: [...configDefaults.exclude, '**/tests/playwright/**', '**/.claude/**'],
    // Absolute path: the Nuxt vitest env sets root to `app/` (srcDir), so a
    // relative `./tests/...` would resolve against the wrong directory.
    setupFiles: [fileURLToPath(new URL('./tests/setup-vitest.ts', import.meta.url))],
    environmentOptions: {
      nuxt: {
        domEnvironment: 'happy-dom',
        overrides: {
          msw: {
            testUtils: true,
          },
        },
      },
    },
    // browser: {
    //   enabled: true,
    //   provider: playwright(),
    //   instances: [
    //     { browser: 'chromium' },
    //   ],
    // }
  },
})
