import type { Locator, Page } from '@playwright/test'
import { expect, test } from '@nuxt/test-utils/playwright'

/**
 * A real native drag in a virtual Tree of 101,000 Nodes: the row under the pointer comes from
 * the layout, and the row that started the drag stays while the Tree scrolls. jsdom has no
 * layout, no scrolling and no native drag.
 *
 * Needs the app running on the host in `playwright.config.ts`.
 */

function treeRow(tree: Locator, label: string) {
  return tree.getByRole('treeitem', { name: label, exact: true })
}

/** Moves the pointer to `fraction` of the height of `box`, in small steps. */
async function moveTo(page: Page, box: { x: number, y: number, width: number, height: number }, fraction: number) {
  await page.mouse.move(box.x + box.width / 2, box.y + box.height * fraction, { steps: 8 })
}

async function largeTree(page: Page) {
  const tree = page.getByRole('tree', { name: 'Large tree' })
  await tree.scrollIntoViewIfNeeded()
  await expect(treeRow(tree, 'Folder 0')).toBeVisible()
  return tree
}

test('a drop "on" a Parent Node moves a Node into it', async ({ page, goto }) => {
  await goto('/playground/tree', { waitUntil: 'hydration' })
  const tree = await largeTree(page)

  await moveTo(page, (await treeRow(tree, 'Folder 1').boundingBox())!, 0.5)
  await page.mouse.down()
  const target = treeRow(tree, 'Folder 0')
  await moveTo(page, (await target.boundingBox())!, 0.45)
  await moveTo(page, (await target.boundingBox())!, 0.5)
  await expect(target).toHaveAttribute('data-drop-position', 'on')
  await page.mouse.up()

  // The drop expands Folder 0, and Folder 1 is its last child.
  await expect(target).toHaveAttribute('aria-expanded', 'true')
  await expect(treeRow(tree, 'Folder 1')).toHaveAttribute('aria-level', '2')
  await expect(treeRow(tree, 'Folder 1')).toBeFocused()
})

test('the row that started a drag stays while the Tree scrolls', async ({ page, goto }) => {
  await goto('/playground/tree', { waitUntil: 'hydration' })
  const tree = await largeTree(page)
  const box = (await tree.boundingBox())!

  await moveTo(page, (await treeRow(tree, 'Folder 0').boundingBox())!, 0.5)
  await page.mouse.down()
  // Near the bottom edge, the drag scrolls the Tree.
  await moveTo(page, { ...box, y: box.y + box.height - 6, height: 0 }, 0)
  await expect.poll(() => tree.evaluate(el => el.scrollTop), { timeout: 3000 }).toBeGreaterThan(20 * 28)
  await expect(treeRow(tree, 'Folder 0')).toHaveCount(1)
  // A row that left the view and was not kept is not rendered.
  await expect(treeRow(tree, 'Folder 1')).toHaveCount(0)
  await page.mouse.up()
})

test('`reveal` shows and focuses a Node inside collapsed Parent Nodes', async ({ page, goto }) => {
  await goto('/playground/tree', { waitUntil: 'hydration' })
  const tree = await largeTree(page)
  await expect(treeRow(tree, 'File 99.9.99.txt')).toHaveCount(0)

  await page.getByRole('button', { name: 'Reveal the last file' }).click()
  await expect(treeRow(tree, 'File 99.9.99.txt')).toBeFocused()
  await expect(treeRow(tree, 'File 99.9.99.txt')).toBeInViewport({ ratio: 1 })
})
