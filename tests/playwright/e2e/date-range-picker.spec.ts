import type { Locator, Page } from '@playwright/test'
import { expect, test } from '@nuxt/test-utils/playwright'

const start = (scope: Page | Locator) => scope.getByRole('combobox', { name: 'Start date' })
const end = (scope: Page | Locator) => scope.getByRole('combobox', { name: 'End date' })
const popover = (page: Page) => page.locator('[data-slot="date-range-picker-popover"]')
const day = (page: Page, name: string) => popover(page).getByRole('button', { name })

// happy-dom has no layout and does not turn a key into a click.
async function openDemo(page: Page, goto: (url: string, options?: object) => Promise<unknown>) {
  // The clock must run: Vue ignores an event as old as its listener.
  await page.clock.install({ time: new Date(2026, 8, 15, 12) })
  await goto('/demo', { waitUntil: 'hydration' })
  await expect(start(page)).toHaveValue('2026.09.09')
  await expect(end(page)).toHaveValue('2026.09.15')
}

test('two picks change both dates, and the focus goes back to the field', async ({ page, goto }) => {
  await openDemo(page, goto)
  await start(page).click()
  await expect(start(page)).toBeFocused()
  await day(page, 'September 20, 2026').click()
  await expect(end(page)).toHaveValue('YYYY.MM.DD')
  await day(page, 'October 5, 2026').click()

  await expect(popover(page)).toHaveCount(0)
  await expect(start(page)).toHaveValue('2026.09.20')
  await expect(end(page)).toHaveValue('2026.10.05')
  await expect(start(page)).toBeFocused()
})

test('a new start before the old end changes only the start, and a click outside keeps it', async ({ page, goto }) => {
  await openDemo(page, goto)
  await start(page).click()
  await day(page, 'September 11, 2026').click()
  await expect(start(page)).toHaveValue('2026.09.11')
  await expect(end(page)).toHaveValue('2026.09.15')
  await expect(day(page, 'September 11, 2026')).toBeFocused()
  await expect(end(page)).toHaveAttribute('data-active')

  await page.mouse.click(5, 5)
  await expect(popover(page)).toHaveCount(0)
  await expect(start(page)).toHaveValue('2026.09.11')
  await expect(end(page)).toHaveValue('2026.09.15')
})

test('each field shows its own month, also after a new start', async ({ page, goto }) => {
  await openDemo(page, goto)
  await end(page).click()
  await page.keyboard.press('Home')
  await page.keyboard.type('20270315')
  await expect(end(page)).toHaveValue('2027.03.15')

  await start(page).click()
  await day(page, 'September 11, 2026').click()
  await expect(start(page)).toHaveValue('2026.09.11')
  await end(page).click()
  await expect(end(page)).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(day(page, 'March 15, 2027')).toBeFocused()
  await start(page).click()
  await expect(start(page)).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(day(page, 'September 11, 2026')).toBeFocused()
})

test('the keyboard changes only the end', async ({ page, goto }) => {
  await openDemo(page, goto)
  // The start field opens the popover, and the focus must still go back to the end field.
  await start(page).click()
  await page.keyboard.press('Tab')
  await expect(end(page)).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(day(page, 'September 15, 2026')).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Enter')

  await expect(popover(page)).toHaveCount(0)
  await expect(start(page)).toHaveValue('2026.09.09')
  await expect(end(page)).toHaveValue('2026.09.16')
  await expect(end(page)).toBeFocused()
})

test('a new start stays when the user chooses no end date', async ({ page, goto }) => {
  await openDemo(page, goto)
  await start(page).click()
  await day(page, 'September 20, 2026').click()
  await page.getByText('Unlimited', { exact: true }).click()

  await expect(popover(page)).toHaveCount(0)
  await expect(start(page)).toHaveValue('2026.09.20')
  await expect(end(page)).toHaveValue('9999.12.31')
  await expect(end(page)).toBeDisabled()
})

test('the end comes back after the user typed the year 9999', async ({ page, goto }) => {
  await openDemo(page, goto)
  await end(page).click()
  await page.keyboard.press('Home')
  await page.keyboard.type('9999')
  await expect(end(page)).toBeDisabled()
  await page.getByText('Unlimited', { exact: true }).click()
  await expect(end(page)).toHaveValue('2026.09.15')
})

/**
 * On the computer's own clock. The one of Playwright can give two keys the same time or go back, and Vue then
 * ignores the second key, because the popover is not older than it.
 */
test('Escape in the Calendar closes the popover, unless there is a start with no end to drop', async ({ page, goto }) => {
  await goto('/playground/date-picker', { waitUntil: 'hydration' })
  const contract = page.getByRole('group', { name: 'Contract' })
  await end(contract).press('ArrowDown')
  await expect(day(page, 'September 20, 2026')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(popover(page)).toHaveCount(0)
  await expect(end(contract)).toBeFocused()

  await start(contract).press('ArrowDown')
  await expect(day(page, 'September 14, 2026')).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Enter')
  await expect(day(page, 'September 15, 2026')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(popover(page)).toHaveCount(0)
  await expect(start(contract)).toHaveValue('2026.09.15')
  await expect(end(contract)).toHaveValue('2026.09.20')

  await start(contract).press('ArrowDown')
  await expect(day(page, 'September 15, 2026')).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(start(contract)).toHaveValue('2026.09.22')
  await expect(end(contract)).toHaveValue('YYYY.MM.DD')
  await page.keyboard.press('Escape')
  await expect(start(contract)).toHaveValue('2026.09.15')
  await expect(end(contract)).toHaveValue('2026.09.20')
  await expect(popover(page)).toBeVisible()
})

test('the fields leave room for a control beside them', async ({ page, goto }) => {
  await goto('/playground/date-picker', { waitUntil: 'hydration' })
  const contract = page.getByRole('group', { name: 'Contract' })
  const text = contract.getByText('No end date', { exact: true })
  const overflow = (element: Locator) => element.evaluate(({ scrollWidth, clientWidth }) => scrollWidth - clientWidth)

  // Two phones, a tablet and a desktop. Only CSS changes between them.
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    const lines = await text.evaluate(element => element.getBoundingClientRect().height / Number.parseFloat(getComputedStyle(element).lineHeight))
    expect.soft(lines, `lines of text at ${width}px`).toBeLessThan(1.5)
    for (const element of [start(contract), end(contract), contract]) {
      expect.soft(await overflow(element), `overflow at ${width}px`).toBeLessThanOrEqual(1)
    }
  }
})
