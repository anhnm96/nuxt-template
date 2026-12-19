import type { Locator, Page } from '@playwright/test'
import { expect, test } from '@nuxt/test-utils/playwright'

/**
 * The month view's gestures and its keyboard map.
 *
 * Every one of these depends on real layout. A day is found from a pointer
 * position by dividing the grid's own box into seven columns and six rows, and
 * the number of lanes a row can draw is measured from the rendered row height.
 * In the unit environment `getBoundingClientRect` returns 0x0, so both read as
 * "day 0, no lanes" there and nothing under test can fail. `month.spec.ts`
 * covers the layout maths; this file covers what the browser adds.
 *
 * The events the seed draws differ from month to month, so each test makes the
 * events it asserts on. The titles carry no digits: the dates these tests read
 * come out of the same labels the titles sit in.
 *
 * Needs the app running on the host in `playwright.config.ts`, with
 * `NUXT_PUBLIC_USE_MOCK_DATA=1` so the schedule has a backend to write to.
 */

/**
 * Cells well inside the month.
 *
 * The grid always draws six rows from the week that holds the 1st, so a leading
 * run of at most six trailing days from the month before cannot reach index 20.
 * Index 20 ends a row and 21 starts the next, which is what the row-boundary
 * test needs.
 */
const ROW_END = 20
const NEXT_ROW_START = 21

/** Rows the month always draws; `MONTH_ROWS` in `utils/month.ts`. */
const ROWS = 6

function monthGrid(page: Page) {
  return page.getByRole('grid', { name: /^Month grid/ })
}

/**
 * The day numbers in a label, in the order they appear.
 *
 * Both labels under test write a date as a day number before an abbreviated
 * month, so one reader serves a cell ("Wednesday 9 December") and a bar
 * ("All-day event, title, Wed 9 Dec to Fri 11 Dec"). A clock time is never a
 * match: no month name follows it.
 */
function dayNumbers(label: string | null) {
  return [...(label ?? '').matchAll(/\b(\d{1,2}) [A-Z][a-z]{2}/g)].map(match => Number(match[1]))
}

/** Empty space low in the cell, clear of the day number. */
async function cellPoint(cell: Locator) {
  const box = (await cell.boundingBox())!
  return { x: box.x + box.width / 2, y: box.y + box.height - 8 }
}

async function openMonth(page: Page, goto: (url: string, options?: object) => Promise<unknown>) {
  await goto('/schedule', { waitUntil: 'hydration' })
  await page.getByRole('tab', { name: 'Month', exact: true }).click()
  await expect(monthGrid(page)).toBeVisible()
}

/**
 * Creates one event on `cell` through the dialog the view opens, and returns
 * its bar.
 *
 * The bar is not waited for: an event past the lane cap is not drawn at all,
 * which is the subject of the last test. The dialog closing is what says the
 * write went through.
 *
 * A double-click rather than a drag: a drag is what one of the tests is for,
 * and a test should not rest on the thing another one proves.
 */
async function createEvent(page: Page, cell: Locator, title: string, allDay: boolean) {
  // Aimed low in the cell: the bars already drawn there stack down from the day
  // number, and one of them would take the double-click instead.
  const point = await cellPoint(cell)
  await page.mouse.dblclick(point.x, point.y)

  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await dialog.getByLabel('Title').fill(title)
  // The month view drafts whole days, so a timed event has to say so.
  await dialog.getByRole('checkbox', { name: 'All day' }).setChecked(allDay)
  await dialog.getByRole('button', { name: 'Create', exact: true }).click()
  await expect(dialog).toBeHidden()

  return page.locator(`[data-bar-key][aria-label*="${title}"]`).first()
}

test('a drag across cells opens the create dialog with the dragged range', async ({ page, goto }) => {
  await openMonth(page, goto)
  const cells = monthGrid(page).getByRole('gridcell')

  const from = await cellPoint(cells.nth(NEXT_ROW_START))
  const to = await cellPoint(cells.nth(NEXT_ROW_START + 3))
  const [firstDay] = dayNumbers(await cells.nth(NEXT_ROW_START).getAttribute('aria-label'))
  const [lastDay] = dayNumbers(await cells.nth(NEXT_ROW_START + 3).getAttribute('aria-label'))

  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(to.x, to.y, { steps: 10 })
  // The selection follows the pointer before the button comes up.
  await expect(page.locator('.border-dashed.border-primary')).toBeVisible()
  await page.mouse.up()

  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()

  // The dialog opens on the days the drag covered, ends included. The fields are
  // found by their form name: the pickers carry their label on a wrapper rather
  // than on the input underneath.
  const startDate = await dialog.locator('[data-field="startDate"] input').inputValue()
  const endDate = await dialog.locator('[data-field="endDate"] input').inputValue()
  expect(Number(startDate.split('.').at(-1))).toBe(firstDay)
  expect(Number(endDate.split('.').at(-1))).toBe(lastDay)
})

test('a pointer drag moves an event into the next row and keeps its clock time', async ({ page, goto }) => {
  await openMonth(page, goto)
  const cells = monthGrid(page).getByRole('gridcell')

  const title = 'e2e drag subject'
  const bar = await createEvent(page, cells.nth(ROW_END), title, false)
  await expect(bar).toBeVisible()
  const time = (await bar.getAttribute('aria-label'))!.match(/\d{2}:\d{2}/)![0]

  const grab = (await bar.boundingBox())!
  const target = await cellPoint(cells.nth(NEXT_ROW_START))
  const [targetDay] = dayNumbers(await cells.nth(NEXT_ROW_START).getAttribute('aria-label'))

  await page.mouse.move(grab.x + grab.width / 2, grab.y + grab.height / 2)
  await page.mouse.down()
  await page.mouse.move(target.x, target.y, { steps: 12 })
  await page.mouse.up()

  /*
   * A drag over a row boundary carries the event a week on, not back to Monday,
   * and the hour it sat at is not the month view's to change.
   *
   * Nothing is announced here, unlike the keyboard paths below: a drag shows
   * the user where the event went as it travels.
   */
  const moved = page.locator(`[data-bar-key][aria-label*="${title}"]`).first()
  await expect(moved).toHaveAttribute('aria-label', new RegExp(`\\b${targetDay} [A-Z][a-z]{2}\\b`))
  const label = await moved.getAttribute('aria-label')
  expect(dayNumbers(label)).toEqual([targetDay])
  expect(label).toContain(time)
})

test('the keyboard moves and resizes an event, keeps focus, and consumes its arrows', async ({ page, goto }) => {
  await openMonth(page, goto)
  const cells = monthGrid(page).getByRole('gridcell')

  const title = 'e2e keyboard subject'
  const bar = await createEvent(page, cells.nth(NEXT_ROW_START), title, true)
  await expect(bar).toBeVisible()
  const [startDay] = dayNumbers(await bar.getAttribute('aria-label'))

  /**
   * Focused directly rather than tabbed to: the events layer holds one tab
   * stop, and which bar has it depends on what else the seed drew that month.
   * What the keys do once focus is on a bar is the subject here.
   */
  await bar.focus()

  // Shift moves the whole event; a week down, then a day back.
  await page.keyboard.press('Shift+ArrowDown')
  await expect(page.getByRole('status')).toContainText(`${title} moved to`)
  await page.keyboard.press('Shift+ArrowLeft')

  const moved = page.locator(`[data-bar-key][aria-label*="${title}"]`).first()
  // Focus follows the event, so a second key lands on the same bar.
  await expect(moved).toBeFocused()
  expect(dayNumbers(await moved.getAttribute('aria-label'))).toEqual([startDay + 6, startDay + 6])

  // Alt resizes the end alone.
  await page.keyboard.press('Alt+ArrowRight')
  await expect(page.getByRole('status')).toContainText(`${title} end moved, now`)
  await expect(moved).toBeFocused()
  expect(dayNumbers(await moved.getAttribute('aria-label'))).toEqual([startDay + 6, startDay + 7])

  /**
   * Alt+Left is the browser's Back on Windows and Linux. The view consumes it,
   * which is checked here rather than by watching the URL: CDP delivers the key
   * to the page without running the browser's own shortcut, so a URL that did
   * not change would pass whether the handler called `preventDefault` or not.
   */
  const consumed = page.evaluate(() => new Promise<boolean>((resolve) => {
    window.addEventListener('keydown', (keyEvent) => {
      if (keyEvent.altKey && keyEvent.key === 'ArrowLeft') resolve(keyEvent.defaultPrevented)
    })
  }))
  await page.keyboard.press('Alt+ArrowLeft')
  expect(await consumed).toBe(true)

  // The pair of Alt presses cancel out.
  expect(dayNumbers(await moved.getAttribute('aria-label'))).toEqual([startDay + 6, startDay + 6])
})

test('events past the lane cap stay reachable through the day popover', async ({ page, goto }) => {
  await openMonth(page, goto)
  const cells = monthGrid(page).getByRole('gridcell')

  const first = 'e2e hidden one'
  const second = 'e2e hidden two'
  await createEvent(page, cells.nth(NEXT_ROW_START), first, true)
  const secondBar = await createEvent(page, cells.nth(NEXT_ROW_START), second, true)
  await expect(secondBar).toBeVisible()

  /*
   * The events are made at full height and the window is shrunk afterwards.
   * Made the other way round there is no room to aim a double-click at: the cap
   * is measured from the rendered row, so the short window is the thing under
   * test, not a precondition of setting it up.
   */
  await page.setViewportSize({ width: 1280, height: 560 })

  // This day's own counter: a short window overflows most of the month, so the
  // first one on screen belongs to some other day.
  const counter = page.locator(`[data-bar-key="more-${NEXT_ROW_START}"]`)
  await expect(counter).toBeVisible()
  await counter.click()

  // The day's full list, so nothing the cap hid is lost. Scoped to the popover:
  // an event the cap left on screen is in the grid under it as well.
  const popover = page.locator('[data-slot="month-day"]')
  await expect(popover.locator(`[aria-label*="${first}"]`)).toBeVisible()
  await expect(popover.locator(`[aria-label*="${second}"]`)).toBeVisible()
})

test('an event tooltip opens clear of its own week row', async ({ page, goto }) => {
  await openMonth(page, goto)
  const cells = monthGrid(page).getByRole('gridcell')

  const title = 'e2e tooltip subject'
  const bar = await createEvent(page, cells.nth(ROW_END), title, false)
  await expect(bar).toBeVisible()

  await bar.hover()
  const surface = page.locator('[data-tooltip-group="schedule-event"]')
  await expect(surface).toBeVisible()
  await expect(surface).toContainText(title)

  /*
   * The band of the row the bar sits in. Read the same way the view does, by
   * dividing the grid rather than measuring a row: `getByRole('row')` uses
   * `display: contents`, so it reports no box of its own.
   */
  const grid = (await monthGrid(page).boundingBox())!
  const barBox = (await bar.boundingBox())!
  const rowHeight = grid.height / ROWS
  const row = Math.floor((barBox.y + barBox.height / 2 - grid.y) / rowHeight)
  const band = { top: grid.y + row * rowHeight, bottom: grid.y + (row + 1) * rowHeight }

  /*
   * Retried, because one surface serves every event and slides between them.
   * Measured as it arrives, it reports a point on the way rather than where it
   * settles. See the Tooltip DESIGN.md on the group surface.
   *
   * Clear of the band on one side or the other; which side is the view's choice.
   */
  await expect(async () => {
    const tip = (await surface.boundingBox())!
    const above = tip.y + tip.height <= band.top + 1
    const below = tip.y >= band.bottom - 1
    expect(
      above || below,
      `tooltip ${tip.y}..${tip.y + tip.height} overlaps row ${row} band ${band.top}..${band.bottom}`,
    ).toBe(true)
  }).toPass({ timeout: 5000 })
})
