import type { ShallowRef } from 'vue'
import type { SplitterOrientation, useSplitter } from './useSplitter'
import type { PanelConstraints } from '~/utils/splitterLayout'

export type SplitterLanding = 'collapsed' | 'expanded'

export interface SplitterPanelEntry {
  kind: 'panel'
  id: string
  el: HTMLElement | null
  constraints: () => PanelConstraints
  onCollapse: () => void
  onExpand: () => void
}

export interface SplitterHandleEntry {
  kind: 'handle'
  el: HTMLElement | null
}

export type SplitterEntry = SplitterPanelEntry | SplitterHandleEntry

export interface SplitterContext {
  splitter: ReturnType<typeof useSplitter>
  orientation: () => SplitterOrientation
  disabled: () => boolean
  handleLabel: () => string
  collapsedText: () => string
  mounted: () => boolean
  /**
   * Adds a Panel or a handle. An entry with an element goes to its place in the document.
   * Returns the function that removes it.
   */
  register: (entry: SplitterEntry) => () => void
  panelIndex: (entry: SplitterPanelEntry) => number
  /** The index of the Panel before the handle, or -1 when the handle is not between two Panels. */
  handleIndex: (entry: SplitterHandleEntry) => number
  panelId: (index: number) => string | undefined
  /** The `flex` of Panel `index` before the first Layout. */
  fallbackFlex: (index: number) => string
  /** Where the Panel below its minimum lands if the drag ends now. Set only during such a drag. */
  landing: () => SplitterLanding | undefined
}

export const [provideSplitterContext, injectSplitterContext]
  = createContext<SplitterContext>('SplitterGroup')

/**
 * Registers a Panel or a handle with its group, and gives it its element on mount.
 *
 * The first render of the group runs setup in document order, so an entry registers in setup
 * and the server render has its index. An entry that mounts later, behind a `v-if`, registers
 * on mount, when its element can find its place. The group sorts the registry again after each
 * render, for entries that a keyed `v-for` moves.
 */
export function useSplitterEntry(group: SplitterContext, entry: SplitterEntry, el: Readonly<ShallowRef<HTMLElement | null>>) {
  let unregister = group.mounted() ? undefined : group.register(entry)
  onMounted(() => {
    entry.el = el.value
    unregister ??= group.register(entry)
  })
  onScopeDispose(() => unregister?.())
}
