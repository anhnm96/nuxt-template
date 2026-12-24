import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { mountGlobal } from '../../tests/utils/mountGlobal'
import AppDialog from './AppDialog.vue'

describe('AppDialog', () => {
  it('settles and removes a dialog that Escape closes', async () => {
    setActivePinia(createPinia())
    const store = useDialogStore()
    const { plugins, directives } = mountGlobal()
    const wrapper = mount(AppDialog, {
      attachTo: document.body,
      global: {
        plugins,
        directives: { ...directives, 'lazy-show': {} },
        // The store removes a dialog after its leave transition.
        stubs: { transition: false },
      },
    })
    onTestFinished(() => wrapper.unmount())

    const result = store.showConfirm({ description: 'Delete?' })
    await flushPromises()
    expect(document.querySelector('[role="alertdialog"]')).not.toBeNull()
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(await result).toBeUndefined()
    expect(store.dialogs).toEqual([])
  })
})
