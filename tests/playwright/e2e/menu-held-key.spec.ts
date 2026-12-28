import { expect, test } from '@nuxt/test-utils/playwright'

/**
 * A button clicks again for each repeat of a held key, which only a real browser does. A held `Enter`
 * once opened the Menu, used its first row, gave the focus back and opened the Menu again, in a loop.
 */
test('a held Enter opens a Menu one time, and uses a row one time', async ({ page, goto }) => {
  await goto('/playground/menu', { waitUntil: 'hydration' })
  const trigger = page.getByRole('button', { name: 'Table', exact: true })
  const menu = page.getByRole('menu')
  const lastAction = page.getByText('last action:')
  const before = await lastAction.textContent()

  /** The second `down` of a key that is not up is a repeat. */
  async function hold() {
    await page.keyboard.down('Enter')
    // The focus moves when the Menu opens, and again when it has closed.
    await page.waitForTimeout(400)
    for (let i = 0; i < 3; i++) {
      await page.keyboard.down('Enter')
      await page.waitForTimeout(100)
    }
    await page.keyboard.up('Enter')
  }

  await trigger.focus()
  await hold()
  await expect(menu).toBeVisible()
  await expect(lastAction).toHaveText(before!)

  await hold()
  await expect(menu).toBeHidden()
  await expect(lastAction).toContainText('Add row above')
  await expect(trigger).toBeFocused()
})
