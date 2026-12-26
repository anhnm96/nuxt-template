import type { Page } from '@playwright/test'
import { expect, test } from '@nuxt/test-utils/playwright'

const shippingHeader = (page: Page) => page.getByRole('button', { name: 'Shipping', exact: true })
const shippingContent = (page: Page) => page.getByTestId('single').locator('[data-slot="collapsible-content"]')

// happy-dom has no layout, no transitions, and no reveal of `hidden="until-found"`.
test.beforeEach(async ({ goto }) => {
  await goto('/playground/collapsible', { waitUntil: 'hydration' })
})

test('the keyboard opens a section, and a close from outside keeps focus', async ({ page }) => {
  const header = shippingHeader(page)
  const content = shippingContent(page)

  await header.press('Enter')
  await expect(header).toHaveAttribute('aria-expanded', 'true')
  await page.keyboard.press('Tab')
  await expect(page.getByRole('link', { name: 'Returns' })).toBeFocused()

  await page.getByRole('button', { name: 'Close shipping' }).dispatchEvent('click')

  await expect(header).toBeFocused()
  await expect(content).toHaveAttribute('hidden', 'until-found')
  await expect(page.getByTestId('submits')).toHaveText('Submits: 0')
})

test('a reversed animation goes on from the height on screen', async ({ page }) => {
  const heights = await shippingContent(page).evaluate(async (content) => {
    const trigger = document.querySelector<HTMLElement>(`[aria-controls="${content.id}"]`)!
    const out: number[] = []
    async function frame() {
      await new Promise(resolve => requestAnimationFrame(resolve))
      out.push(content.getBoundingClientRect().height)
    }
    async function untilSettled() {
      do await frame()
      while (content.hasAttribute('data-animating'))
    }
    trigger.click()
    await untilSettled()
    trigger.click()
    for (let i = 0; i < 7; i++) await frame()
    trigger.click()
    await untilSettled()
    return out
  })

  const full = Math.max(...heights)
  const steps = heights.slice(1).map((height, i) => Math.abs(height - heights[i]!))

  expect(Math.max(...steps)).toBeLessThan(full / 4)
  expect(heights.at(-1)).toBe(full)
})

// A margin that leaves the content is not in the height that the animation measures. The page would
// jump by it at each end.
test('the page moves by the height of the content, margins too', async ({ page }) => {
  const next = page.getByRole('button', { name: 'Close shipping' })
  const before = (await next.boundingBox())!.y

  await shippingHeader(page).click()
  await expect(shippingContent(page)).not.toHaveAttribute('data-animating')

  const { height } = (await shippingContent(page).boundingBox())!
  expect(height).toBeGreaterThan(0)
  expect((await next.boundingBox())!.y - before).toBeCloseTo(height)
})

test('a close starts from the full height inside a parent that scales', async ({ page }) => {
  await page.getByTestId('single').evaluate(root => root.style.transform = 'scale(0.5)')
  await shippingHeader(page).click()
  await expect(shippingContent(page)).not.toHaveAttribute('data-animating')

  const [full, first] = await shippingContent(page).evaluate(async (content) => {
    const full = content.offsetHeight
    document.querySelector<HTMLElement>(`[aria-controls="${content.id}"]`)!.click()
    await new Promise(resolve => requestAnimationFrame(resolve))
    return [full, content.offsetHeight]
  })

  expect(first).toBeGreaterThan(full! * 0.8)
})

test('an open item that cannot close does not look disabled', async ({ page }) => {
  await expect(page.getByRole('button', { name: 'Email' })).toHaveCSS('opacity', '1')
  await expect(page.getByRole('button', { name: 'Phone' })).toHaveCSS('opacity', '0.6')
})

// The tap area of a checkbox is larger than its box, and reaches past the gap before the title.
test('a click on the start of the title does not reach the checkbox beside it', async ({ page }) => {
  const title = (await shippingHeader(page).boundingBox())!

  await page.mouse.click(title.x + 1, title.y + title.height / 2)

  await expect(page.getByRole('checkbox', { name: 'Select shipping' })).not.toBeChecked()
  await expect(shippingHeader(page)).toHaveAttribute('aria-expanded', 'true')
})

test('a link into closed content opens it', async ({ page }) => {
  await page.evaluate(() => location.hash = 'returns')

  await expect(shippingHeader(page)).toHaveAttribute('aria-expanded', 'true')
  await expect(page.getByRole('link', { name: 'Returns' })).toBeVisible()
})

test('an endless animation on the content does not stop it from hiding', async ({ page }) => {
  const header = shippingHeader(page)
  const content = shippingContent(page)
  await content.evaluate(el => void el.animate([{ opacity: 1 }, { opacity: 0.5 }], { duration: 500, iterations: Infinity }))

  await header.click()
  await expect(content).not.toHaveAttribute('data-animating')
  await header.click()

  await expect(content).toHaveAttribute('hidden', 'until-found')
})
