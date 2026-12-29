import type { Locator } from '@playwright/test'
import { expect, test } from '@nuxt/test-utils/playwright'

/**
 * Forced colors, such as a Windows contrast theme, replace each background and remove each shadow. A control
 * that shows its state only with one of them then shows nothing. happy-dom has no colors.
 */

test.beforeEach(({ page }) => page.emulateMedia({ forcedColors: 'active' }))

/** Without the alpha: forced colors keep it, and transparent white and white look the same on a white page. */
function backgroundOf(target: Locator, pseudo?: '::before' | '::after') {
  return target.first().evaluate((el, pseudo) => getComputedStyle(el, pseudo).backgroundColor.match(/\d+/g)!.slice(0, 3).join(), pseudo)
}

/** Whether a user can see the element: the page looks different without it. */
async function isDrawn(target: Locator) {
  const shown = await target.screenshot()
  await target.evaluate(el => (el.style.opacity = '0'))
  const hidden = await target.screenshot()
  await target.evaluate(el => (el.style.opacity = ''))
  return !shown.equals(hidden)
}

for (const [path, parts] of [
  ['switch', ['switch', 'switch-thumb']],
  ['slider', ['slider-track', 'slider-fill', 'slider-thumb']],
  ['progress-bar', ['progress-track', 'progress-fill']],
  ['splitter', ['splitter-handle']],
] as const) {
  test(`draws each part of the ${path}`, async ({ page, goto }) => {
    await goto(`/playground/${path}`, { waitUntil: 'hydration' })
    for (const part of parts) expect(await isDrawn(page.locator(`[data-slot="${part}"]`).first()), part).toBe(true)
  })
}

for (const [path, on, off] of [
  ['switch', '[aria-checked="true"]', '[role="switch"][aria-checked="false"]'],
  ['toggle-button', '.btn[aria-pressed="true"]', '.btn[aria-pressed="false"]'],
  ['tab', '[role="tab"][aria-selected="true"]', '[role="tab"][aria-selected="false"]'],
] as const) {
  test(`shows the state of the ${path}`, async ({ page, goto }) => {
    await goto(`/playground/${path}`, { waitUntil: 'hydration' })
    expect(await backgroundOf(page.locator(on))).not.toBe(await backgroundOf(page.locator(off)))
  })
}

for (const [path, field, box] of [
  ['/playground/select', '.select-trigger', '.select-control'],
  ['/playground/autocomplete', '.autocomplete-input', '.select-control'],
  ['/playground/listbox', '.select-list', '.listbox'],
  ['/color', '.tiptap', '.tiptap-container'],
] as const) {
  test(`draws a focus ring for ${field}, and only with the focus`, async ({ page, goto }) => {
    await goto(path, { waitUntil: 'hydration' })
    const target = page.locator(box).filter({ has: page.locator(field) }).first()
    await expect(target.locator(field)).toHaveCSS('outline-style', 'none')
    await expect(target).toHaveCSS('outline-style', 'none')
    // A key first, so that the browser shows the focus on a button too.
    await page.keyboard.press('Shift')
    await target.locator(field).focus()
    await expect(target).toHaveCSS('outline-style', 'solid')
  })
}

test('shows the focused Segment and the selected times of a TimePicker', async ({ page, goto }) => {
  await goto('/playground/time-picker', { waitUntil: 'hydration' })
  const segments = page.locator('[role="spinbutton"]')
  await segments.first().click()
  expect(await backgroundOf(segments.first())).not.toBe(await backgroundOf(segments.nth(1)))
  await page.keyboard.press('ArrowUp')
  await expect(page.locator('[role="option"][data-selected]').first()).toBeVisible()
  expect(await backgroundOf(page.locator('[role="option"][data-selected]')))
    .not
    .toBe(await backgroundOf(page.locator('[role="option"]:not([data-selected])')))
})

test('draws the guide of a column drag', async ({ page, goto }) => {
  await goto('/playground/column-resize', { waitUntil: 'hydration' })
  await page.getByText('a guide line during the drag').click()
  const { x, y } = (await page.locator('[data-slot="column-resize-handle"]').first().boundingBox())!
  await page.mouse.move(x + 3, y + 8)
  await page.mouse.down()
  await page.mouse.move(x + 60, y + 8, { steps: 4 })
  expect(await backgroundOf(page.locator('[data-slot="column-resize-guide"]'))).not.toBe(await backgroundOf(page.locator('body')))
})

test('draws where a Node of a Tree lands', async ({ page, goto }) => {
  await goto('/playground/tree', { waitUntil: 'hydration' })
  const node = page.locator('.tree-node').nth(1)
  await node.locator('.tree-row').first().evaluate((row: HTMLElement) => (row.dataset.dropPosition = 'before'))
  expect(await backgroundOf(node, '::before')).not.toBe(await backgroundOf(page.locator('body')))
})

test('shows the current page of a Pagination', async ({ page, goto }) => {
  await goto('/management/list', { waitUntil: 'hydration' })
  await page.locator('.btn-page--active').waitFor()
  expect(await backgroundOf(page.locator('.btn-page--active')))
    .not
    .toBe(await backgroundOf(page.locator('.btn-page:not(.btn-page--active)')))
})

test('keeps the colors that are the content: a swatch and the status of an Avatar', async ({ page, goto }) => {
  await goto('/color', { waitUntil: 'hydration' })
  const swatch = page.locator('[style*="background-color"].size-9, [style*="background-color"].cursor-pointer').first()
  expect(await swatch.evaluate(el => getComputedStyle(el).backgroundColor)).toBe(await swatch.evaluate((el: HTMLElement) => el.style.backgroundColor))

  await goto('/demo', { waitUntil: 'hydration' })
  const [dot, surface] = await page.locator('.avatar.status').first().evaluate(el =>
    [getComputedStyle(el, '::after').backgroundColor, getComputedStyle(document.body).backgroundColor])
  expect(dot).not.toBe(surface)
})

test('draws the edge of a Dialog', async ({ page, goto }) => {
  await goto('/demo', { waitUntil: 'hydration' })
  await page.getByRole('button', { name: 'Default Confirm', exact: true }).click()
  await expect(page.locator('[aria-modal="true"]')).toHaveCSS('border-top-width', '1px')
})

test('shows the selected day and the selected month of a Calendar', async ({ page, goto }) => {
  await goto('/playground/calendar', { waitUntil: 'hydration' })
  for (const cell of ['.calendar-cell.is-day', '.calendar-cell.is-period']) {
    await expect(page.locator(`${cell}[data-selected]`).first()).toHaveCSS('border-top-width', '2px')
    await expect(page.locator(`${cell}:not([data-selected])`).first()).toHaveCSS('border-top-width', '0px')
  }
})

test('shows the field of a DateRangePicker that gets the next pick', async ({ page, goto }) => {
  await goto('/demo', { waitUntil: 'hydration' })
  const start = page.getByRole('combobox', { name: 'Start date' })
  const end = page.getByRole('combobox', { name: 'End date' })
  await start.click()
  // The same day again: the pick then goes on to the end, and the focus is in the Calendar.
  await page.locator('[data-slot="date-range-picker-popover"] [data-range="start"]').click()
  await expect(end).toHaveAttribute('data-active')
  await expect(end).toHaveCSS('outline-style', 'solid')
  await expect(start).toHaveCSS('outline-style', 'none')
})

test('shows the selected Node of a Tree and the focused Menu item', async ({ page, goto }) => {
  await goto('/playground/tree', { waitUntil: 'hydration' })
  const rows = page.locator('[role="tree"]').first().locator('[role="treeitem"][aria-selected]')
  await rows.nth(1).click()
  expect(await backgroundOf(rows.nth(1))).not.toBe(await backgroundOf(rows.nth(0)))
  // The keyboard shows the focus ring, which must differ from the background of the selected row.
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('ArrowDown')
  await expect(rows.nth(1)).toBeFocused()
  await expect(rows.nth(1)).toHaveCSS('outline-color', await rows.nth(1).evaluate(el => getComputedStyle(el).color))

  await goto('/playground/menu', { waitUntil: 'hydration' })
  await page.getByRole('button', { name: 'Font size' }).click()
  await page.keyboard.press('ArrowDown')
  await expect(page.locator('.menu-item:focus')).toHaveCSS('outline-style', 'solid')
  await expect(page.locator('.menu-item:not(:focus)').first()).toHaveCSS('outline-style', 'none')
})

test('shows the Active Option and the tick', async ({ page, goto }) => {
  await goto('/playground/select', { waitUntil: 'hydration' })
  await page.locator('#t-basic').click()
  await page.keyboard.press('Enter')
  await page.locator('.popover-fit').waitFor({ state: 'detached' })
  await page.locator('#t-basic').click()

  await expect(page.locator('.popover-fit [data-active]')).toHaveCSS('outline-style', 'solid')
  expect(await backgroundOf(page.locator('.popover-fit .select-option-check .iconify'))).not.toBe(await backgroundOf(page.locator('.popover')))
})

test('shows a checked checkbox of a Listbox', async ({ page, goto }) => {
  await goto('/playground/listbox', { waitUntil: 'hydration' })
  // The browser draws the checkbox, so its look is not in the computed colors.
  const checkbox = page.locator('[role="option"][aria-selected="true"] input[type="checkbox"]').first()
  await expect(checkbox).toHaveCSS('appearance', 'auto')
})

test('shows a checked Radio', async ({ page, goto }) => {
  await goto('/playground/listbox', { waitUntil: 'hydration' })
  // No playground page has a Radio, and its styles are global.
  await page.evaluate(() => (document.body.innerHTML = '<input type="radio" checked><input type="radio">'))
  const look = (index: number) => page.locator('input').nth(index).screenshot()
  expect((await look(0)).equals(await look(1))).toBe(false)
})

// The seed always gives the current week events of several calendars, also in the all-day row.
test.describe('the schedule', () => {
  /** A color for each match, without repeats. More than one means that the calendars keep their colors. */
  function colorsOf(targets: Locator, property: 'backgroundColor' | 'borderLeftColor') {
    return targets.evaluateAll((els, key) => [...new Set(els.map(el => getComputedStyle(el)[key]))], property)
  }

  for (const [view, event] of [
    ['Week', '.week-event'],
    ['Week', '.week-all-day-bar'],
    ['Month', '.month-event.event-box'],
    ['Timeline', '.timeline-event'],
  ] as const) {
    test(`draws the box of ${event} in the color of its calendar`, async ({ page, goto }) => {
      await goto('/schedule', { waitUntil: 'hydration' })
      await page.getByRole('tab', { name: view, exact: true }).click()
      const events = page.locator(event)
      await events.nth(1).waitFor()
      await expect(events.first()).toHaveCSS('border-top-width', '1px')
      expect((await colorsOf(events, 'borderLeftColor')).length).toBeGreaterThan(1)
    })
  }

  test('marks today, the calendar of a moment, and the calendars of the sidebar', async ({ page, goto }) => {
    await goto('/schedule', { waitUntil: 'hydration' })
    await page.getByRole('tab', { name: 'Month', exact: true }).click()
    await page.locator('.month-event__dot').first().waitFor()
    expect((await colorsOf(page.locator('.month-event__dot'), 'backgroundColor')).length).toBeGreaterThan(1)
    const date = '.month-cell__date'
    expect(await backgroundOf(page.locator(`[aria-current="date"] ${date}`))).not.toBe(await backgroundOf(page.locator(`:not([aria-current]) > div > ${date}`)))
    const look = (name: string) => page.getByRole('checkbox', { name, exact: true }).screenshot()
    expect((await look('Personal')).equals(await look('Support'))).toBe(false)
  })

  test('marks the time now, today and the zoom of the week', async ({ page, goto }) => {
    await goto('/schedule', { waitUntil: 'hydration' })
    await page.getByRole('tab', { name: 'Week', exact: true }).click()
    const surface = await backgroundOf(page.locator('body'))
    expect(await backgroundOf(page.locator('span.bg-red-500'))).not.toBe(surface)
    expect((await colorsOf(page.locator('.week-grid span.size-7'), 'backgroundColor')).length).toBe(2)
    expect(await backgroundOf(page.locator('.btn.bg-primary\\/10'))).not.toBe(surface)
  })
})
