import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import { mountGlobal } from '../../tests/utils/mountGlobal'
import Dialog from '../components/dialog/Dialog.vue'

describe('useFullViewMode', () => {
  function mountPage() {
    let view!: ReturnType<typeof useFullViewMode>
    const open = ref(false)
    const wrapper = mount(defineComponent({
      setup() {
        view = useFullViewMode()
        return () => h(Dialog, {
          'open': open.value,
          'onUpdate:open': (value: boolean) => {
            open.value = value
          },
        })
      },
    }), { attachTo: document.body, global: mountGlobal() })
    onTestFinished(() => wrapper.unmount())
    return { view, open }
  }

  async function press(key: string, init: KeyboardEventInit = {}) {
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, ...init }))
    await flushPromises()
  }

  it('starts on Alt+Enter and ends on Escape', async () => {
    const { view } = mountPage()
    await press('Enter')
    expect(view.isFullViewMode.value).toBe(false)
    await press('Enter', { altKey: true })
    expect(view.isFullViewMode.value).toBe(true)
    await press('Escape')
    expect(view.isFullViewMode.value).toBe(false)
  })

  it('stays on for the Escape that closes a dialog above it', async () => {
    const { view, open } = mountPage()
    view.toggleFullViewMode(true)
    await nextTick()
    open.value = true
    await flushPromises()
    await press('Escape')
    expect([open.value, view.isFullViewMode.value]).toEqual([false, true])
    await press('Escape')
    expect(view.isFullViewMode.value).toBe(false)
  })

  // An editor in a dialog can fill the page.
  it('ends before the dialog that it started in closes', async () => {
    const { view, open } = mountPage()
    open.value = true
    await flushPromises()
    view.toggleFullViewMode(true)
    await nextTick()
    await press('Escape')
    expect([open.value, view.isFullViewMode.value]).toEqual([true, false])
    await press('Escape')
    expect(open.value).toBe(false)
  })
})
