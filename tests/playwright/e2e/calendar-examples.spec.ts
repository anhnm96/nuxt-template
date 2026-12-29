import type { Locator, Page } from '@playwright/test'
import { expect, test } from '@nuxt/test-utils/playwright'

// The example pages of the Calendar. Each test opens its own page.

async function openFlightSearch(page: Page, goto: (url: string, options?: object) => Promise<unknown>) {
  // The page sells flights from today, and has none on a Tuesday.
  await page.clock.setFixedTime(new Date(2026, 8, 1))
  await goto('/playground/flight-search', { waitUntil: 'hydration' })
  return { departure: page.locator('#departure'), back: page.locator('#return'), dialog: page.getByRole('dialog') }
}

test('a held Enter is one press of a day, and of the field that has the focus after it', async ({ page, goto }) => {
  const { departure, back, dialog } = await openFlightSearch(page, goto)
  const tenth = dialog.getByRole('button', { name: 'September 10, 2026' })

  /** The second `down` of a key that is not up is a repeat. `focused` has the focus after the first press. */
  async function hold(focused: Locator) {
    await page.keyboard.down('Enter')
    await expect(focused).toBeFocused()
    for (let i = 0; i < 3; i++) await page.keyboard.down('Enter')
    await page.keyboard.up('Enter')
  }

  await departure.click()
  await tenth.click()
  await dialog.getByRole('button', { name: 'September 14, 2026' }).click()
  await expect(departure).toBeFocused()

  await hold(tenth)
  await expect(dialog).toBeVisible()
  await expect(back).toContainText('Mon, Sep 14')

  await hold(tenth)
  await expect(dialog).toBeVisible()
  await expect(back).toContainText('Choose a day')

  await page.keyboard.press('ArrowRight')
  await hold(departure)
  await expect(dialog).toBeHidden()
  await expect(back).toContainText('Fri, Sep 11')
})

test('a flight search changes only the return', async ({ page, goto }) => {
  const { departure, back, dialog } = await openFlightSearch(page, goto)

  await departure.click()
  await dialog.getByRole('button', { name: 'September 10, 2026' }).click()
  await expect(back).toContainText('Choose a day')
  await dialog.getByRole('button', { name: 'September 14, 2026' }).click()
  await expect(dialog).toBeHidden()
  // The focus goes back to the field that opened the popover.
  await expect(departure).toBeFocused()

  await back.click()
  await expect(dialog.getByRole('button', { name: 'September 14, 2026' })).toBeFocused()
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('ArrowLeft')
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
