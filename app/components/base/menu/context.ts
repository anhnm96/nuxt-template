export interface MenuContext {
  /**
   * Told by a Menu Item that it was activated, after the item has emitted to its consumer.
   * The Menu dismisses its Host from here; the item cannot, because it does not know what
   * the Host is.
   */
  onItemActivate: () => void
  /**
   * Whether a Typeahead buffer is active. A Menu Item does not activate on Space while it is,
   * and the Space bubbles to the Menu, which adds it to the buffer.
   */
  isTyping: () => boolean
}

export const [provideMenuContext, injectMenuContext] = createContext<MenuContext>('MenuContext')
