import type { Page } from '@playwright/test'
import { expect, test } from '@nuxt/test-utils/playwright'

/** What the lists do with real focus, colors and transitions, which happy-dom does not have. */

const activeLabel = (page: Page) => page.locator('.popover-fit [data-active]').textContent()

async function openSelect(page: Page, id: string) {
  await page.locator(id).click()
  await page.locator('.popover-fit [role="listbox"]').waitFor()
  // The enter transition scales the popup, which moves the target of a press.
  await page.waitForTimeout(400)
}

test.describe('a press beside the Rows of a Select keeps the keyboard', () => {
  for (const [name, selector, position] of [
    ['the padding of the list', '[data-slot="listbox"]', { x: 1, y: 1 }],
    ['a Group label', '[data-slot="group-label"]', { x: 5, y: 8 }],
    ['the box of the search field', '[data-slot="select-search"]', { x: 1, y: 1 }],
    ['the search field', 'input', { x: 30, y: 10 }],
  ] as const) {
    test(name, async ({ page, goto }) => {
      await goto('/playground/select', { waitUntil: 'hydration' })
      await openSelect(page, '#t-group')
      const before = await activeLabel(page)
      await page.locator(`.popover-fit ${selector}`).first().click({ position })
      await expect(page.locator('.popover-fit input')).toBeFocused()
      await page.keyboard.press('ArrowDown')
      expect(await activeLabel(page)).not.toBe(before)
    })
  }
})

test.describe('the popup has the width of the control, and holds the list with its scrollbar', () => {
  for (const [name, path, control] of [
    ['Select', '/playground/select', 'select-control'],
    ['Autocomplete', '/playground/autocomplete', 'autocomplete-control'],
  ] as const) {
    // Below the smallest width of a popup, between, and above the largest width that a Label gives it.
    for (const width of [70, 300, 450]) {
      test(`${name}, ${width}px wide`, async ({ page, goto }) => {
        await goto(path, { waitUntil: 'hydration' })
        const box = page.locator(`[data-slot="${control}"]:has(#t-paged)`)
        await box.evaluate((el, value) => (el.style.width = `${value}px`), width)
        await openSelect(page, '#t-paged')
        const edges = await page.evaluate(() => {
          const edgesOf = (selector: string) => {
            const { left, right } = document.querySelector(selector)!.getBoundingClientRect()
            return { left, right }
          }
          return { popup: edgesOf('.popover'), list: edgesOf('.popover [role="listbox"]') }
        })
        expect(edges.list.left).toBeGreaterThanOrEqual(edges.popup.left)
        expect(edges.list.right).toBeLessThanOrEqual(edges.popup.right)
        const popupWidth = edges.popup.right - edges.popup.left
        // The list fills the popup, which has a border of 1px on each side.
        expect(edges.list.right - edges.list.left).toBeCloseTo(popupWidth - 2, 0)
        // The Labels need more than 70px and less than 300px.
        if (width === 70) expect(popupWidth).toBeGreaterThan(width)
        else expect(popupWidth).toBeCloseTo(width, 0)
      })
    }
  }
})

test('an Autocomplete keeps its text while the popup fades', async ({ page, goto }) => {
  await goto('/playground/autocomplete', { waitUntil: 'hydration' })
  await page.addStyleTag({ content: '.popover-leave-active { transition-duration: 1.5s !important }' })
  await page.locator('#t-prefilled').fill('zzz')
  await page.waitForTimeout(400)
  await page.keyboard.press('Tab')
  // The Label is back, and with it every Option.
  await expect(page.locator('#t-prefilled')).not.toHaveValue('zzz')
  await expect(page.locator('.popover-fit')).toHaveText('No results')
  await expect(page.locator('.popover-fit [role="option"]')).toHaveCount(0)
})
