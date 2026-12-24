import type { Directive } from 'vue'
import { testI18n } from './i18n'

/**
 * The `global` mount options of a component with translated texts and a Popover. Nuxt plugins give the
 * app both, and unit mounts never run them. `clickOutside` does nothing by default: a spec about a
 * click outside gives `realClickOutside()`. `trap-focus`, which a dialog uses, does nothing either.
 */
export function mountGlobal({ i18n = testI18n(), clickOutside = {} as Directive } = {}) {
  return { plugins: [i18n], directives: { clickOutside, 'trap-focus': {} as Directive } }
}
