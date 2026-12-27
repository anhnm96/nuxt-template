import { expect, test } from '@nuxt/test-utils/playwright'

/** happy-dom has no layout, so only a real browser shows that the popup goes past the window. */
test('the calendar scrolls in a window that is too short for it', async ({ page, goto }) => {
  await page.setViewportSize({ width: 1300, height: 420 })
  await goto('/playground/date-picker', { waitUntil: 'hydration' })

  await page.locator('[data-slot="date-picker"] input').first().click()
  const surface = page.locator('[data-slot="date-picker-popover"]')
  await expect(surface).toBeInViewport({ ratio: 1 })

  // Guards the test itself: a Calendar that fits would pass without the limit.
  const hidden = await surface.locator('> div').evaluate(el => el.scrollHeight - el.clientHeight)
  expect(hidden).toBeGreaterThan(0)
})

/** The popup gets its height after the focus moves, so the browser does not scroll to the day. */
test('the day that gets the focus is in view in a short window', async ({ page, goto }) => {
  // A day in the last row of its month. The clock must run: Vue ignores an event as old as its listener.
  await page.clock.install({ time: new Date(2026, 11, 31, 12) })
  await page.setViewportSize({ width: 1300, height: 420 })
  await goto('/playground/date-picker', { waitUntil: 'hydration' })

  const field = page.locator('[data-slot="date-picker"] input').first()
  const day = page.locator('[data-slot="date-picker-popover"] button:focus')

  // The second open checks that nothing stays from the first one.
  for (let open = 0; open < 2; open++) {
    await field.focus()
    await page.keyboard.press('ArrowDown')
    await expect(day).toHaveText('31')
    await expect(day).toBeInViewport({ ratio: 1 })
    await page.keyboard.press('Escape')
    await expect(page.locator('[data-slot="date-picker-popover"]')).toHaveCount(0)
  }
})
