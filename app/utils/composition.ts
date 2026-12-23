import { getInputValue } from './input'

/**
 * Whether a key or input event belongs to an IME composition, such as Japanese typed as
 * kana and then confirmed. A key handler must ignore such an event: Enter confirms a candidate,
 * the arrows walk the candidates, and Escape cancels the composition.
 *
 * Safari sends the `keydown` that ends a composition with `isComposing` false. Its `keyCode`
 * is 229, so that counts too.
 *
 * Adapted from `isComposing` in ui-sdk (`packages/core/src/foundation/kernel/events.ts`).
 */
export function isComposing(event: { isComposing?: boolean, keyCode?: number }) {
  return event.isComposing === true || event.keyCode === 229
}

/**
 * Whether a search uses each step of a composition and does not wait for its end. True on Android: some
 * of its keyboards keep each word in composition, Latin text too, so the list would not change while the
 * user types. A Japanese user then sees the matches of unconfirmed kana.
 *
 * The keyboard behaviour comes from the source of `base-ui` (`mui/base-ui#2942`).
 */
export function searchesInComposition() {
  return /android/i.test(navigator.userAgent)
}

/**
 * Makes the `input` handler of a search field with `v-model`, which always waits for the end of a
 * composition. On Android the handler writes the text of each step. See `searchesInComposition`.
 */
export function onAndroidCompositionStep(write: (text: string) => void) {
  return (event: Event) => {
    if (isComposing(event as InputEvent) && searchesInComposition()) write(getInputValue(event))
  }
}
