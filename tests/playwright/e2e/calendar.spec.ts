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

test('a flight search changes only the return', async ({ page, goto }) => {
  // The page sells flights from today, and has none on a Tuesday.
  await page.clock.setFixedTime(new Date(2026, 8, 1))
  await goto('/playground/flight-search', { waitUntil: 'hydration' })
  const departure = page.locator('#departure')
  const back = page.locator('#return')
  const dialog = page.getByRole('dialog')

  await departure.click()
  await dialog.getByRole('button', { name: 'September 10, 2026' }).click()
  await expect(back).toContainText('Choose a day')
  await dialog.getByRole('button', { name: 'September 14, 2026' }).click()
  await expect(dialog).toBeHidden()
  // The focus goes back to the field that opened the popover.
  await expect(departure).toBeFocused()

  await back.click()
  await expect(dialog.getByRole('button', { name: 'September 10, 2026' })).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Enter')
  await expect(dialog).toBeHidden()
  await expect(departure).toContainText('Thu, Sep 10')
  await expect(back).toContainText('Sat, Sep 12')

  // A new departure stays when the user goes on with a click on the other field.
  await departure.click()
  await dialog.getByRole('button', { name: 'September 17, 2026' }).click()
  await back.click()
  await expect(departure).toContainText('Thu, Sep 17')
  await dialog.getByRole('button', { name: 'September 21, 2026' }).click()
  await expect(departure).toContainText('Thu, Sep 17')
  await expect(back).toContainText('Mon, Sep 21')

  // Singapore has no flight on a Wednesday, and Paris has none on a Monday.
  const goTo = async (city: string) => {
    await page.locator('#destination').click()
    await page.getByRole('option', { name: city }).click()
  }
  await goTo('Singapore')
  await expect(back).toContainText('Mon, Sep 21')
  await goTo('Paris')
  await expect(departure).toContainText('Choose a day')
  await expect(back).toContainText('Choose a day')
})

test('a stay ends on the day that the next guest arrives', async ({ page, goto }) => {
  await page.clock.setFixedTime(new Date(2026, 8, 1))
  await goto('/playground/stay-booking', { waitUntil: 'hydration' })
  const day = (name: string) => page.locator('.calendar').getByRole('button', { name })

  // The nights of the 7th, the 8th and the 9th are booked, and a stay has two nights or more.
  await expect(day('September 7, 2026')).toHaveAttribute('aria-disabled', 'true')
  await day('September 3, 2026').click()
  await expect(day('September 4, 2026')).toHaveAttribute('aria-disabled', 'true')
  await expect(day('September 8, 2026')).toHaveAttribute('aria-disabled', 'true')
  await day('September 7, 2026').click()

  // The 7th cannot be a new start, and it must not lose its fill under the pointer.
  await expect(day('September 7, 2026')).toHaveAttribute('aria-disabled', 'true')
  const fillOf = (name: string) => day(name).evaluate(button => getComputedStyle(button).backgroundColor)
  await expect.poll(async () => await fillOf('September 7, 2026') === await fillOf('September 3, 2026')).toBe(true)

  const price = page.getByRole('region', { name: 'Price' })
  await expect(price).toContainText('Mon, Sep 7')
  await expect(price).toContainText('4 nights')

  // The price of the old stay must not stand below a new check-in.
  await day('September 5, 2026').click()
  await expect(price).toContainText('Sat, Sep 5')
  await expect(price).not.toContainText('nights')

  // No stay can start on the 6th, but this one has that night.
  await day('September 7, 2026').click()
  await expect(price).toContainText('2 nights')
  await expect(page.locator('.calendar [data-selected]')).toHaveCount(3)
  await expect(page.locator('.calendar [data-selected][data-unavailable]')).toHaveCount(0)
})

test('a high-contrast theme shows the selected day', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' })
  const borderOf = (selector: string) =>
    section(page, 'single').locator(selector).first().evaluate(cell => getComputedStyle(cell).borderTopWidth)

  expect(await borderOf('[data-selected]')).toBe('2px')
  expect(await borderOf('.calendar-cell:not([data-selected])')).toBe('0px')
})
