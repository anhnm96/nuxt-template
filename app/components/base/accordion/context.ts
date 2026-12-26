import type { Ref } from 'vue'
import type { HeadingLevel } from '../collapsible/context'

interface AccordionContext {
  isOpen: (key: Key) => boolean
  isLocked: (key: Key) => boolean
  setOpen: (key: Key, open: boolean) => void
  disabled: Readonly<Ref<boolean>>
  level: Readonly<Ref<HeadingLevel>>
  region: Readonly<Ref<boolean>>
}

export const [provideAccordionContext, injectAccordionContext]
  = createContext<AccordionContext>('Accordion')
