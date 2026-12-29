import type { Page } from '@playwright/test'
import { expect, test } from '@nuxt/test-utils/playwright'

function section(page: Page, name: string) {
  return page.locator('section').filter({ has: page.getByRole('heading', { name, exact: true }) })
}
function tabStop(page: Page, name: string) {
  return section(page, name).getByRole('grid').locator('[tabindex="0"]')
}

// happy-dom does not turn a key into a click, does not drop focus from a disabled button, and has no
// high-contrast theme.
test.beforeEach(async ({ goto }) => {
  await goto('/playground/calendar', { waitUntil: 'hydration' })
})

test('Enter and Space pick the focused day once', async ({ page }) => {
  await tabStop(page, 'single').press('ArrowRight')
  await page.keyboard.press('Enter')
  await expect(section(page, 'single').locator('p')).toContainText('9/21/2026')

  // A second click event would remove the day again.
  await tabStop(page, 'multiple').press('ArrowDown')
  await page.keyboard.press('Space')
  await expect(section(page, 'multiple').locator('p')).toContainText('9/23/2026')
})

test('Enter on a month opens its days and picks none', async ({ page }) => {
  await section(page, 'single').getByRole('button', { name: 'September, Choose month' }).press('Enter')
  await expect(page.getByRole('gridcell', { name: 'September 2026' }).first()).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Enter')

  await expect(tabStop(page, 'single')).toBeFocused()
  await expect(tabStop(page, 'single')).toHaveAccessibleName('Thursday, October 1, 2026')
  await expect(section(page, 'single').locator('p')).toContainText('9/20/2026')
})

test('a paging button that reaches the bound keeps the focus', async ({ page }) => {
  const calendar = section(page, 'bounds & unavailable days')
  await calendar.getByRole('button', { name: 'Next month' }).click()
  const previous = calendar.getByRole('button', { name: 'Previous month' })
  await previous.press('Enter')

  await expect(previous).toHaveAttribute('aria-disabled', 'true')
  await expect(previous).toBeFocused()
})

test('a right-to-left page turns the arrows and the carets', async ({ page }) => {
  await page.evaluate(() => document.documentElement.setAttribute('dir', 'rtl'))
  await tabStop(page, 'single').press('ArrowLeft')
  await expect(tabStop(page, 'single')).toHaveAccessibleName('Monday, September 21, 2026')

  const caret = section(page, 'single').getByRole('button', { name: 'Next month' }).locator('.iconify')
  expect(await caret.evaluate(icon => getComputedStyle(icon).transform)).toBe('matrix(-1, 0, 0, 1, 0, 0)')
})

test('Enter picks both ends of a range, and Escape drops only the start', async ({ page }) => {
  const value = section(page, 'range').locator('p')
  await tabStop(page, 'range').press('Enter')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Enter')
  await expect(value).toHaveText('9/9/2026 – 9/11/2026')

  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  await expect(value).toHaveText('9/9/2026 – 9/11/2026')
  await expect(section(page, 'range').locator('[data-range]')).toHaveCount(3)
  await expect(tabStop(page, 'range')).toBeFocused()
})

test('the band of a range fills the columns between the ends', async ({ page }) => {
  // The band is a pseudo-element of the `td`, which reads the state of the button with `:has()`.
  const band = (name: string) => section(page, 'range').getByRole('button', { name }).evaluate((button) => {
    const { content, left, right, backgroundColor } = getComputedStyle(button.parentElement!, '::before')
    return { isDrawn: content !== 'none' && backgroundColor !== 'rgba(0, 0, 0, 0)', left, right }
  })
  expect(await band('September 9, 2026')).toEqual({ isDrawn: true, left: '20px', right: '0px' })
  expect(await band('September 10, 2026')).toEqual({ isDrawn: true, left: '0px', right: '0px' })
  expect(await band('September 17, 2026')).toEqual({ isDrawn: true, left: '0px', right: '20px' })
  expect((await band('September 18, 2026')).isDrawn).toBe(false)
})

test('a high-contrast theme shows the selected day', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' })
  const borderOf = (selector: string) =>
    section(page, 'single').locator(selector).first().evaluate(cell => getComputedStyle(cell).borderTopWidth)

  expect(await borderOf('[data-selected]')).toBe('2px')
  expect(await borderOf('.calendar-cell:not([data-selected])')).toBe('0px')
})
