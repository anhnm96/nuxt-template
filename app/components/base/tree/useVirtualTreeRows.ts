import type { Ref } from 'vue'
import type { TreeRowLayout } from './rowLayout'
import type { TreeNode, useTree } from './useTree'
import { LEVEL_INDENT } from './rowLayout'

/**
 * The Rendered Rows of a virtual Tree. Terms in Title Case are defined in CONTEXT.md. DESIGN.md,
 * "Virtual mode", has the reasons for flat rows, one fixed height and Kept Rows.
 */

/** The height of a one-line row in `tree.css`: `py-1` and a 20px line. */
const DEFAULT_ROW_HEIGHT = 28
/** Used until the Tree has a height. */
const FALLBACK_VIEW_HEIGHT = 384

/** The `virtual` prop of the Tree. `true` uses `DEFAULT_ROW_HEIGHT` and the default overscan. */
export type TreeVirtualProp = boolean | {
  rowHeight?: number
  /** The number of Rows rendered outside the view on each side. */
  overscan?: number
}

export function toRowHeight(virtual: TreeVirtualProp | undefined) {
  if (!virtual) return undefined
  return (virtual === true ? undefined : virtual.rowHeight) ?? DEFAULT_ROW_HEIGHT
}

interface RenderedRow<I> {
  node: TreeNode<I>
  /** The index within Visible Nodes. */
  index: number
}

/**
 * The Rendered Rows, the style of the root, and the layout of all rows for a Move. In a Tree that is not
 * virtual, `rendered` is empty, `rootStyle` is `undefined`, the layout finds no row and no scroller,
 * and it does not scroll.
 */
export function useVirtualTreeRows<I>(options: {
  tree: ReturnType<typeof useTree<I>>
  /** `undefined`: the Tree is not virtual. */
  rowHeight: () => number | undefined
  /** The number of Rows rendered outside the view on each side. `undefined` uses the default. */
  overscan?: () => number | undefined
  /** The root of the Tree, which scrolls in virtual mode. */
  root: Readonly<Ref<HTMLElement | null>>
  /** The Keys of the Kept Rows. A Key that is not a Visible Node is ignored. */
  keptKeys: () => (Key | null | undefined)[]
}) {
  const { tree, rowHeight } = options

  const total = computed(() => (rowHeight() ?? 0) * tree.visibleNodes.value.length)
  const { rangeFrom, rangeTo, scrollToRow } = useVirtualListScroll({
    // A Tree that is not virtual does not scroll by itself, so nothing observes it.
    scroller: computed(() => rowHeight() ? options.root.value : null),
    total,
    fallbackHeight: FALLBACK_VIEW_HEIGHT,
    rowHeight,
    overscan: options.overscan,
  })

  /** In the order of the Visible Nodes, so that the order of the rows in the document is the order on the screen. */
  const rendered = computed<RenderedRow<I>[]>(() => {
    const visible = tree.visibleNodes.value
    const height = rowHeight()
    const { first, last } = height
      ? indexesBetween(visible.length, height, rangeFrom.value, rangeTo.value)
      : { first: 0, last: -1 }
    const indexes: number[] = []
    for (let index = first; index <= last; index++) indexes.push(index)
    const kept = new Set<number>()
    for (const key of options.keptKeys()) {
      const index = key === undefined || key === null ? undefined : tree.visibleIndex.value.get(key)
      if (index !== undefined && (index < first || index > last)) kept.add(index)
    }
    if (kept.size) {
      indexes.push(...kept)
      indexes.sort((a, b) => a - b)
    }
    return indexes.map(index => ({ node: visible[index]!, index }))
  })

  /** The heights that `tree.css` places the flat rows with. */
  const rootStyle = computed(() => rowHeight()
    ? { '--tree-height': `${total.value}px`, '--tree-row-height': `${rowHeight()}px` }
    : undefined)

  /** The root and the row height; `undefined` in a Tree that is not virtual or not mounted. */
  function measures() {
    const el = options.root.value
    const height = rowHeight()
    return el && height ? { el, height } : undefined
  }

  /** The viewport coordinate of the top of the first row. */
  function rowsTop(el: HTMLElement) {
    return el.getBoundingClientRect().top + el.clientTop - el.scrollTop
  }

  /** Scrolls the smallest distance that shows the row of `node`, which can be a row that is not rendered. */
  function scrollToNode(node: TreeNode<I>) {
    const measured = measures()
    const index = tree.visibleIndex.value.get(node.key)
    if (measured && index !== undefined) scrollToRow(index * measured.height, measured.height)
  }

  function rowRect(node: TreeNode<I>): DOMRect | undefined {
    const measured = measures()
    const index = tree.visibleIndex.value.get(node.key)
    if (!measured || index === undefined) return undefined
    const { el, height } = measured
    const indent = (node.level - 1) * LEVEL_INDENT
    const left = el.getBoundingClientRect().left + el.clientLeft
    const width = Math.max(0, el.clientWidth - indent)
    const isRtl = getComputedStyle(el).direction === 'rtl'
    return new DOMRect(isRtl ? left : left + indent, rowsTop(el) + index * height, width, height)
  }

  /** A division, because every row has the same height. */
  function nodeAtY(y: number) {
    const measured = measures()
    return measured && tree.visibleNodes.value[Math.floor((y - rowsTop(measured.el)) / measured.height)]
  }

  const layout: TreeRowLayout<I> = { scroller: () => measures()?.el ?? null, rowRect, nodeAtY, scrollToNode }

  return { rootStyle, rendered, layout }
}
