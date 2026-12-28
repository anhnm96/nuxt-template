import type { UseAutocompleteReturn } from './useAutocomplete'

/** What `AutocompletePopup` needs beyond the rows. The rows read `ListboxContext`. */
export interface AutocompleteContext {
  autocomplete: UseAutocompleteReturn<any>
  /** The popup takes the name of the Trigger with this id for its list. */
  triggerId: ComputedRef<string>
  listboxId: ComputedRef<string>
  /** Shown when there are no Visible Options and nothing is loading. */
  emptyText: ComputedRef<string>
}

export const [provideAutocompleteContext, injectAutocompleteContext]
  = createContext<AutocompleteContext>('AutocompleteContext')
