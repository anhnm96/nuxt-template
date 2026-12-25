import type { Locator, Page } from '@playwright/test'
import { expect, test } from '@nuxt/test-utils/playwright'

/**
 * A real native drag in the Tree: the hover expansion, the load that it starts, and the drop
 * on the Node that loaded. jsdom has no layout and no native drag, so `Tree.spec.ts` cannot
 * show that the browser sends `drop` to the Tree, or that the timer survives real `dragover`
 * events.
 *
 * Needs the app running on the host in `playwright.config.ts`.
 */

/** By the text and not by the name, because the name of a row includes the button of its menu. */
function treeRow(tree: Locator, label: string) {
  return tree.getByRole('treeitem').filter({ has: tree.page().getByText(label, { exact: true }) })
}

/** Moves the pointer to `fraction` of the height of the row, in small steps. */
async function moveTo(page: Page, row: Locator, fraction: number) {
  const box = (await row.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height * fraction, { steps: 8 })
}

test('a hover expands and loads a Parent Node, and a drop moves a Node into it', async ({ page, goto }) => {
  await goto('/playground/tree', { waitUntil: 'hydration' })

  const tree = page.getByRole('tree', { name: 'Movable files' })
  await tree.scrollIntoViewIfNeeded()
  const archive = treeRow(tree, 'Archive')
  await expect(archive).toHaveAttribute('aria-expanded', 'false')

  await moveTo(page, treeRow(tree, 'README.md'), 0.5)
  await page.mouse.down()
  await moveTo(page, archive, 0.5)
  // `dragover` fires while the pointer rests. The hover expands after 800 ms, and the load
  // of the playground takes 1 s.
  await expect(archive).toHaveAttribute('aria-expanded', 'true', { timeout: 3000 })
  await expect(treeRow(tree, 'old.txt')).toBeVisible({ timeout: 3000 })

  // The children are loaded, so "on" is a Drop Target now.
  await moveTo(page, archive, 0.45)
  await moveTo(page, archive, 0.5)
  await expect(archive).toHaveAttribute('data-drop-position', 'on')
  await page.mouse.up()

  await expect(page.getByText('last move: README.md → Archive, index 1')).toBeVisible()
  await expect(treeRow(tree, 'README.md')).toHaveAttribute('aria-level', '2')
  await expect(treeRow(tree, 'README.md')).toBeFocused()
})

test('a drop that `canDrop` refuses changes nothing', async ({ page, goto }) => {
  await goto('/playground/tree', { waitUntil: 'hydration' })

  const tree = page.getByRole('tree', { name: 'Movable files' })
  await tree.scrollIntoViewIfNeeded()

  await moveTo(page, treeRow(tree, 'README.md'), 0.5)
  await page.mouse.down()
  await moveTo(page, treeRow(tree, 'Read-only'), 0.5)
  await moveTo(page, treeRow(tree, 'Read-only'), 0.55)
  await expect(treeRow(tree, 'Read-only')).not.toHaveAttribute('data-drop-position')
  await page.mouse.up()

  // The playground has another "last move:" for its Departments Tree.
  const section = page.locator('section').filter({ has: tree })
  await expect(section.getByText('last move:', { exact: true })).toBeVisible()
  await expect(treeRow(tree, 'README.md')).toHaveAttribute('aria-level', '1')
})

test('the menu of a row moves a Node with the keyboard alone, and focus follows the Node', async ({ page, goto }) => {
  await goto('/playground/tree', { waitUntil: 'hydration' })

  const tree = page.getByRole('tree', { name: 'Movable files' })
  await treeRow(tree, 'app.vue').focus()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: 'Move app.vue' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('menuitem', { name: 'Move up' })).toBeFocused()
  await page.keyboard.press('Enter')

  await expect(treeRow(tree, 'app.vue')).toHaveAttribute('aria-posinset', '1')
  // The menu returns focus to its trigger only when nothing else took it.
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect(treeRow(tree, 'app.vue')).toBeFocused()
})
