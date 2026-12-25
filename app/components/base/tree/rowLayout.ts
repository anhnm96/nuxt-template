import type { Ref } from 'vue'
import type { TreeNode, useTree } from './useTree'
import { scrollerOf } from '~/components/base/dnd/context'

/** The indentation of one level, in px. `tree.css` reads it in both modes, and a pointer Move in virtual mode. */
export const LEVEL_INDENT = 16.5

/**
 * Where the rows of the Visible Nodes are, for a Move and for a scroll to a Node. A nested Tree reads its rows from the
 * document. A virtual Tree computes them from its layout, because a row can be one that is not
 * rendered. Terms in Title Case are defined in CONTEXT.md.
 */
export interface TreeRowLayout<I> {
  /** The element that scrolls the rows. A pointer Move scrolls it near its edges. */
  scroller: () => HTMLElement | null
  /** The box of the row of a Visible Node. The box starts at the indentation, as the row does. */
  rowRect: (node: TreeNode<I>) => DOMRect | undefined
  /** The Visible Node whose row holds the viewport coordinate `y`. */
  nodeAtY: (y: number) => TreeNode<I> | undefined
  /** Scrolls the smallest distance that shows the row of a Visible Node. */
  scrollToNode: (node: TreeNode<I>) => void
}

/** The rows of a nested Tree, where every Visible Node has a row in the document. */
export function documentRowLayout<I>(options: {
  tree: ReturnType<typeof useTree<I>>
  root: Readonly<Ref<HTMLElement | null>>
  rows: ReadonlyMap<Key, HTMLElement>
}): TreeRowLayout<I> {
  const { tree, root, rows } = options
  const rowRect = (node: TreeNode<I>) => rows.get(node.key)?.getBoundingClientRect()
  return {
    scroller: () => root.value && scrollerOf(root.value),
    rowRect,
    // The rows are in the order of the Visible Nodes from top to bottom, so a binary search reads few boxes.
    nodeAtY: (y) => {
      const visible = tree.visibleNodes.value
      let low = 0
      let high = visible.length - 1
      while (low <= high) {
        const middle = (low + high) >> 1
        const rect = rowRect(visible[middle]!)
        if (!rect) return undefined
        if (y < rect.top) high = middle - 1
        else if (y >= rect.bottom) low = middle + 1
        else return visible[middle]
      }
      return undefined
    },
    scrollToNode: node => rows.get(node.key)?.scrollIntoView?.({ block: 'nearest' }),
  }
}
