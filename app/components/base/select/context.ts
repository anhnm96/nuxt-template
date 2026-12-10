import type { InjectionKey, ShallowRef } from 'vue'
import type { UseSelectReturn } from './useSelect'

/** What a `SelectAction` in the `#action` slot tells the Select about the action Row. */
export interface ActionHandle {
  disabled: boolean
  /** Emits the `select` event of the `SelectAction`. */
  run: () => void
}

/** What `SelectPopup` needs beyond the rows. The rows read `ListboxContext`. */
export interface SelectContext {
  /** The `SelectAction` that is in the `#action` slot now. `null` when there is none. */
  action: ShallowRef<ActionHandle | null>
  select: UseSelectReturn<any>
  /** Labels the popup's listbox, so the control's own label is announced with it. */
  labelledBy: ComputedRef<string | undefined>
  listboxId: ComputedRef<string>
  multiple: boolean
  loading: ComputedRef<boolean>
  searchable: ComputedRef<boolean>
  /** Placeholder for the search field. */
  searchPlaceholder: ComputedRef<string | undefined>
  /** Shown when there are no Visible Options and nothing is loading. */
  emptyText: ComputedRef<string>
}

export const [provideSelectContext, injectSelectContext]
  = createContext<SelectContext>('SelectContext')

/**
 * The action handle, provided only around the content of the `#action` slot. A `SelectAction`
 * reads it from here and not from `SelectContext`, which the `#option` slot can also reach. A
 * `SelectAction` in another slot therefore finds nothing and cannot take the action Row.
 */
const actionScopeKey: InjectionKey<ShallowRef<ActionHandle | null>> = Symbol('SelectActionScope')

/** `null` outside the `#action` slot. Not `createContext`, whose inject throws when it finds nothing. */
export function injectActionScope() {
  return inject(actionScopeKey, null)
}

/** Wraps the content of the `#action` slot. See `injectActionScope`. */
export const SelectActionScope = defineComponent({
  name: 'SelectActionScope',
  setup(_, { slots }) {
    provide(actionScopeKey, injectSelectContext().action)
    return () => slots.default?.()
  },
})
