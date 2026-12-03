import type { SplitterOrientation } from './useSplitter'

export interface CrossingHandle {
  el: () => HTMLElement | null
  /** The orientation of the handle's group. */
  orientation: () => SplitterOrientation
  /** Whether the handle can move now. */
  active: () => boolean
  /** Starts a drag of this handle from a press on another handle. */
  start: (event: PointerEvent) => void
}

/**
 * Every mounted handle on the page, of every group. A press on one handle also starts a drag on
 * each handle of the other orientation that crosses it there, so one drag moves a row and a
 * column together. See "Crossing handles" in DESIGN.md beside this file.
 */
const handles = new Set<CrossingHandle>()

/**
 * Adds the handle to the page's registry while it is mounted. The registry is client-only: a
 * server render never mounts, so it never adds a handle that it cannot remove.
 */
export function useCrossingHandle(handle: CrossingHandle) {
  onMounted(() => handles.add(handle))
  onBeforeUnmount(() => handles.delete(handle))
  return handle
}

/**
 * The active handles of the other orientation than `from` whose hit area contains the point.
 * The hit area is the handle's box with `--splitter-hit-margin` on each side.
 */
export function crossingHandles(from: CrossingHandle, x: number, y: number) {
  const orientation = from.orientation()
  return [...handles].filter(other => other.orientation() !== orientation && other.active() && hits(other.el(), x, y))
}

function hits(el: HTMLElement | null, x: number, y: number) {
  if (!el) return false
  const rect = el.getBoundingClientRect()
  const margin = pixels(getComputedStyle(el).getPropertyValue('--splitter-hit-margin'))
  return x >= rect.left - margin && x <= rect.right + margin && y >= rect.top - margin && y <= rect.bottom + margin
}
