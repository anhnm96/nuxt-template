import type { Page } from '@playwright/test'
import { expect, test } from '@nuxt/test-utils/playwright'

/**
 * A Popover is at the end of the document, where `Tab` once left from. It must leave from the element that
 * had the focus before the Popover opened, so it goes where the same key goes with the Popover closed.
 */
const focused = (page: Page) => page.evaluateHandle(() => document.activeElement)

for (const [name, path, open, start] of [
  ['the Menu of a Dropdown', '/playground/menu', 'ArrowDown', 'button:text-is("Table")'],
  ['a ContextMenu', '/playground/menu', 'Shift+F10', 'div[tabindex="0"]:has-text("focus me, then Shift+F10")'],
  ['a Listbox in a Dropdown', '/playground/listbox', 'ArrowDown', 'button[aria-haspopup="listbox"]:has-text("Columns")'],
  ['a searchable Select', '/playground/select', 'ArrowDown', '#t-search'],
] as const) {
  for (const key of ['Tab', 'Shift+Tab']) {
    test(`${key} in ${name} goes to the neighbor of the trigger`, async ({ page, goto }) => {
      await goto(path, { waitUntil: 'hydration' })
      const trigger = page.locator(start)
      await trigger.focus()
      await page.keyboard.press(key)
      const neighbor = await focused(page)

      await trigger.focus()
      await page.keyboard.press(open)
      await expect(page.locator('.popover :focus')).toBeVisible()
      await page.keyboard.press(key)
      await expect(page.locator('.popover')).toBeHidden()
      expect(await page.evaluate(el => document.activeElement === el && el !== document.body, neighbor)).toBe(true)
    })
  }
}
