import type { Ref, ShallowRef } from 'vue'

export type HeadingLevel = 1 | 2 | 3 | 4 | 5 | 6

interface DisclosureState {
  open: Readonly<Ref<boolean>>
  disabled: Readonly<Ref<boolean>>
  setOpen: (open: boolean) => void
  /** The section is open and cannot close. */
  locked: Readonly<Ref<boolean>>
  /** The heading level of a header that sets none. */
  level: Readonly<Ref<HeadingLevel | undefined>>
  /** The content is a region landmark. */
  region: Readonly<Ref<boolean>>
}

export interface DisclosureContext extends DisclosureState {
  labelId: string
  contentId: string
  triggerEl: ShallowRef<HTMLElement | null>
}

export const [provideDisclosureContext, injectDisclosureContext]
  = createContext<DisclosureContext>(['Collapsible', 'AccordionItem'])

/**
 * Call it in the setup of a component that owns a header and a content. The defaults are those of a
 * section on its own.
 */
export function provideDisclosure(state: Pick<DisclosureState, 'open' | 'disabled' | 'setOpen'> & Partial<DisclosureState>) {
  provideDisclosureContext({
    locked: shallowRef(false),
    level: shallowRef(undefined),
    region: shallowRef(false),
    ...state,
    labelId: useId(),
    contentId: useId(),
    triggerEl: shallowRef(null),
  })
}
