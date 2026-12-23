import { createI18n } from 'vue-i18n'
import en from '../../i18n/locales/en/common.json'
import ja from '../../i18n/locales/ja/common.json'

/**
 * The i18n plugin with the `common` texts of the app. Nuxt plugins do not run in a unit mount, and a
 * component that calls `useI18n` throws without it.
 */
export function testI18n(locale: 'en' | 'ja' = 'en') {
  return createI18n({ legacy: false, locale, messages: { en, ja } })
}
