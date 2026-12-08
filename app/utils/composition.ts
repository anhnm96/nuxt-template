/**
 * Whether a key or input event belongs to an IME composition, such as Japanese typed as
 * kana and then confirmed. A handler must ignore such an event: Enter confirms a candidate,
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
