import type { Ref } from 'vue'
import dayjs from 'dayjs/esm'
import 'dayjs/esm/locale/ja'

/**
 * Keeps dayjs's locale in step with the active i18n locale.
 *
 * Without this dayjs stays on its built-in `en` whatever the app is set to, and
 * every date it formats enters a message as English. The damage is invisible in
 * the layout, which reads timestamps rather than labels, and shows up only in
 * the strings around them: `schedule.all_day_bar_label` is "{kind}、{title}、
 * {from}～{to}", so a Japanese screen-reader user hears "終日、会議、Mon 14 Dec
 * ～Tue 15 Dec".
 *
 * `en` is dayjs's own built-in, so only `ja` is imported here. A locale added
 * to `nuxt.config.ts` needs its dayjs locale imported above as well; dayjs
 * keeps the previous locale when asked for one it does not have, which fails
 * silently.
 *
 * The locale is read off the injected i18n instance rather than through
 * `useI18n`, which throws outside a `setup` function.
 */
export default defineNuxtPlugin({
  name: 'dayjs-locale',
  // After the i18n plugin, so `$i18n` is there to read.
  enforce: 'post',
  setup(nuxtApp) {
    const locale = (nuxtApp.$i18n as { locale: Ref<string> } | undefined)?.locale
    if (!locale) return
    watch(locale, code => dayjs.locale(code), { immediate: true })
  },
})
