import type { UseAutocompleteReturn } from './useAutocomplete'
import { mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import { provideListbox } from '~/components/base/listbox/context'
import AutocompletePopup from './AutocompletePopup.vue'
import { provideAutocompleteContext } from './context'
import { useAutocomplete } from './useAutocomplete'

/**
 * The popup draws against a frozen view once the Autocomplete closes.
 *
 * Driven here through a harness rather than through `Autocomplete`, because the real artifact
 * only appears while `Popover` plays its leave transition — and happy-dom runs no transitions,
 * so the popover unmounts immediately and the window this guards never opens in a unit mount.
 */

interface Game { gameId: string, gameName: string }

const games: Game[] = [
  { gameId: 'g1', gameName: 'Alpha Strike' },
  { gameId: 'g2', gameName: 'Battle Chasm' },
  { gameId: 'g4', gameName: 'Dune Racer' },
]

function mountPopup() {
  const isOpen = ref(true)
  const model = ref<string | null>('g1')
  let autocomplete!: UseAutocompleteReturn<Game>

  const Harness = defineComponent({
    setup() {
      autocomplete = useAutocomplete<Game>({
        items: () => games,
        accessors: { itemLabel: 'gameName', itemValue: 'gameId' },
        id: 'h',
        isOpen,
        query: ref(''),
        selectedValue: () => model.value,
        onValueChange: value => (model.value = value as string | null),
      })
      provideAutocompleteContext({
        autocomplete,
        listboxId: computed(() => 'h-listbox'),
        isOpen,
        triggerId: computed(() => 'h'),
        emptyText: computed(() => 'No results'),
      })
      provideListbox(autocomplete, option => autocomplete.commit(option))
      return () => h(AutocompletePopup)
    },
  })

  return { wrapper: mount(Harness), isOpen, autocomplete }
}

function optionLabels(wrapper: ReturnType<typeof mountPopup>['wrapper']) {
  return wrapper.findAll('[role="option"]').map(o => o.text())
}

describe('autocompletePopup — the view freezes while closing', () => {
  it('draws live state while open', async () => {
    const { wrapper, autocomplete } = mountPopup()
    expect(optionLabels(wrapper)).toHaveLength(games.length)
    autocomplete.handleInput('zzz')
    await nextTick()
    expect(wrapper.text()).toContain('No results')
  })

  it('ignores Abandon, which runs after it closed', async () => {
    const { wrapper, autocomplete } = mountPopup()
    autocomplete.handleInput('zzz')
    await nextTick()
    expect(wrapper.text()).toContain('No results')

    // The Label is back and is not a search, so the live list has every Option again.
    autocomplete.close()
    autocomplete.abandon()
    await nextTick()
    expect(autocomplete.fieldText.value).toBe('Alpha Strike')

    expect(wrapper.text()).toContain('No results')
    expect(optionLabels(wrapper)).toHaveLength(0)
  })

  it('tracks again once it reopens', async () => {
    const { wrapper, autocomplete, isOpen } = mountPopup()
    autocomplete.handleInput('zzz')
    await nextTick()
    autocomplete.close()
    autocomplete.abandon()
    await nextTick()

    // Reopening alone must refresh it — the view itself has not changed since the freeze.
    isOpen.value = true
    await nextTick()
    expect(wrapper.text()).not.toContain('No results')
    expect(optionLabels(wrapper)).toHaveLength(games.length)
  })
})
