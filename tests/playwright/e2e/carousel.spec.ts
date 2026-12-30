import type { Page } from '@playwright/test'
import { expect, test } from '@nuxt/test-utils/playwright'

/** What the Carousel does with real layout, snap and smooth scroll, which happy-dom does not have. */

const viewport = (page: Page, id: string) => page.locator(`${id} [data-slot="carousel-viewport"]`)
const currentDot = (page: Page) => page.locator('#t-dots [data-slot="carousel-indicator"][aria-current]')
const nextCards = (page: Page) => page.locator('#t-cards [data-slot="carousel-next"]')
const distanceToEnd = (page: Page, id: string) => viewport(page, id).evaluate(el => el.scrollWidth - el.clientWidth - el.scrollLeft)

/** The text of the first slide that is not cut at the leading edge. */
function firstWholeSlide(page: Page, id: string) {
  return viewport(page, id).evaluate((el) => {
    const start = el.getBoundingClientRect().left
    return Array.from(el.children).find(slide => slide.getBoundingClientRect().left >= start - 1)!.textContent!.trim()
  })
}

async function dragBy(page: Page, id: string, distance: number) {
  await viewport(page, id).scrollIntoViewIfNeeded()
  const box = (await viewport(page, id).boundingBox())!
  const [x, y] = [box.x + box.width / 2, box.y + 20]
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + distance, y, { steps: 5 })
  await page.mouse.up()
}

test.beforeEach(async ({ goto }) => {
  await goto('/playground/carousel', { waitUntil: 'hydration' })
})

test('two fast presses go two pages', async ({ page }) => {
  await nextCards(page).click()
  await nextCards(page).click()
  await expect(page.locator('#t-cards')).toContainText('page 3 of 3')
  await expect.poll(() => distanceToEnd(page, '#t-cards')).toBeLessThan(1)
})

test('with `repeat`, the slides go round and never scroll back', async ({ page }) => {
  const slides = viewport(page, '#t-single')
  /** The slide at the leading edge, and the one before it. */
  const atStart = () => slides.evaluate((el) => {
    const start = el.getBoundingClientRect().left
    const distance = (slide: Element) => slide.getBoundingClientRect().left - start
    const row = Array.from(el.children).sort((a, b) => distance(a) - distance(b))
    const first = row.findIndex(slide => distance(slide) >= -1)
    return `${row[first - 1]?.textContent?.trim()}, ${row[first]!.textContent!.trim()}`
  })
  await slides.scrollIntoViewIfNeeded()
  await expect.poll(atStart).toBe('Card 8, Card 1')

  // Each slide that shows in two frames must go to the left.
  const wentBack = await slides.evaluateHandle((el) => {
    const log: number[] = []
    let last: (number | undefined)[] = []
    requestAnimationFrame(function read() {
      const { left, right } = el.getBoundingClientRect()
      const now = Array.from(el.children, slide => slide.getBoundingClientRect()).map(box => box.right > left && box.left < right ? box.left : undefined)
      now.forEach((x, index) => x !== undefined && last[index] !== undefined && x > last[index]! + 1 && log.push(x - last[index]!))
      last = now
      requestAnimationFrame(read)
    })
    return log
  })
  const next = page.locator('#t-single [data-slot="carousel-next"]')
  for (const expected of ['Card 1, Card 2', 'Card 2, Card 3', 'Card 3, Card 4']) {
    await next.click()
    await expect.poll(atStart).toBe(expected)
  }
  // Fast presses turn the slides during a scroll.
  for (let count = 0; count < 6; count++) await next.click()
  await expect.poll(atStart).toBe('Card 1, Card 2')
  expect(await wentBack.jsonValue()).toEqual([])
})

test('a resize to other pages and back returns to the same slide', async ({ page }) => {
  const size = page.viewportSize()!
  await nextCards(page).click()
  await expect.poll(() => firstWholeSlide(page, '#t-cards')).toBe('Card 4')
  // At 500, Card 4 is the second card of its page.
  for (const [width, status, first] of [[400, 'page 4 of 8', 'Card 4'], [500, 'page 2 of 4', 'Card 3']] as const) {
    await page.setViewportSize({ width, height: size.height })
    await expect(page.locator('#t-cards')).toContainText(status)
    await expect.poll(() => firstWholeSlide(page, '#t-cards')).toBe(first)
    await page.setViewportSize(size)
    await expect(page.locator('#t-cards')).toContainText('page 2 of 3')
    await expect.poll(() => firstWholeSlide(page, '#t-cards')).toBe('Card 4')
  }
})

test('a wheel moves the page, and a short drag moves it back', async ({ page }) => {
  await expect(currentDot(page)).toHaveAttribute('aria-label', 'Page 2 of 4')
  await viewport(page, '#t-dots').hover()
  await page.mouse.wheel(400, 0)
  await expect(currentDot(page)).toHaveAttribute('aria-label', 'Page 3 of 4')
  await expect(page.getByRole('spinbutton', { name: 'Page' })).toHaveValue('3')
  await dragBy(page, '#t-dots', 50)
  await expect(currentDot(page)).toHaveAttribute('aria-label', 'Page 2 of 4')
  await expect.poll(() => viewport(page, '#t-dots').evaluate(el => Math.abs(el.scrollLeft - el.clientWidth))).toBeLessThan(1)
})

test('a drag on a link does not activate it, and the next click does', async ({ page }) => {
  await dragBy(page, '#t-links', -60)
  await expect.poll(() => firstWholeSlide(page, '#t-links')).toBe('Link 4')
  await expect(page.locator('#t-links')).toContainText('Clicks: 0.')
  await page.getByRole('link', { name: 'Link 5' }).click()
  await expect(page.locator('#t-links')).toContainText('Clicks: 1.')
})

test('the focus scrolls its slide into view, and the page follows', async ({ page }) => {
  await page.getByRole('link', { name: 'Link 8' }).focus()
  await expect.poll(() => distanceToEnd(page, '#t-links')).toBeLessThan(1)
})

test('Tab and Shift+Tab never leave the focus on a slide that is cut', async ({ page }) => {
  await page.getByRole('link', { name: 'Link 1' }).focus()
  for (const [key, name] of [['Tab', 'Link 4'], ['Tab', 'Link 7'], ['Shift+Tab', 'Link 5']] as const) {
    const link = page.getByRole('link', { name })
    await expect(async () => {
      await page.keyboard.press(key)
      await expect(link).toBeFocused({ timeout: 1 })
    }).toPass({ intervals: [50] })
    // Two equal positions: the scroll has stopped.
    let before = Number.NaN
    await expect.poll(async () => {
      const now = await viewport(page, '#t-links').evaluate(el => el.scrollLeft)
      const stopped = now === before
      before = now
      return stopped
    }, { intervals: [300] }).toBe(true)
    await expect(link).toBeInViewport({ ratio: 1 })
  }
})

test('a slide that comes during a scroll of the user does not end the scroll', async ({ page }) => {
  await viewport(page, '#t-cards').evaluate(async (el) => {
    el.scrollBy({ left: 500, behavior: 'smooth' })
    await new Promise(resolve => el.addEventListener('scroll', resolve, { once: true }))
  })
  await page.locator('#t-cards').getByRole('button', { name: 'Add' }).dispatchEvent('click')
  await expect(page.locator('#t-cards')).toContainText('page 2 of 3')
  await expect.poll(() => firstWholeSlide(page, '#t-cards')).toBe('Card 4')
})

test('the end of a slide that is wider than the carousel stays in view', async ({ page }) => {
  await page.addStyleTag({ content: '#t-cards .card { width: 900px }' })
  await expect(page.locator('#t-cards')).toContainText('page 1 of 8')
  await viewport(page, '#t-cards').hover()
  await page.mouse.wheel(250, 0)
  await expect.poll(() => viewport(page, '#t-cards').evaluate(el => el.scrollLeft)).toBeGreaterThan(200)
  await page.waitForTimeout(600)
  expect(await viewport(page, '#t-cards').evaluate(el => el.scrollLeft)).toBeGreaterThan(200)
  await expect(page.locator('#t-cards')).toContainText('page 1 of 8')
})

test.describe('with reduced motion', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } })

  test('a move has no animation', async ({ page }) => {
    const positions = await viewport(page, '#t-cards').evaluate(async (el) => {
      const seen = new Set<number>()
      el.addEventListener('scroll', () => seen.add(Math.round(el.scrollLeft)))
      el.focus()
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }))
      await new Promise(resolve => setTimeout(resolve, 500))
      return seen.size
    })
    expect(positions).toBe(1)
  })
})
