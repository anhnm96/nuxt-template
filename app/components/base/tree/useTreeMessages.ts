import type { TreeDropTarget } from './treeMove'
import type { TreeNode } from './useTree'
import { isApplePlatform } from '~/utils/modifiers'

/** The texts of a Move. The Tree has a default in each language of the app. */
export interface TreeMoveMessages<I> {
  /** The description of a Tree with `draggable`. It names the key that starts a keyboard Move. */
  hint: () => string
  /** A keyboard Move starts. */
  start: (nodes: TreeNode<I>[]) => string
  /** A key chooses a new Drop Target. `level` is the level of the Moved Nodes after a drop there. */
  target: (target: TreeDropTarget<I>, level: number) => string
  drop: (nodes: TreeNode<I>[], target: TreeDropTarget<I>) => string
  /** Also after a drop that changes nothing. */
  cancel: () => string
  /** The drag image of a pointer Move of more than one Node. */
  dragImage: (nodes: TreeNode<I>[]) => string
}

/** The text of the live region for the loads of Unloaded Parent Nodes. */
export interface TreeLoadMessages<I> {
  loading: (nodes: TreeNode<I>[]) => string
  failed: (nodes: TreeNode<I>[]) => string
}

/** The default texts of the Tree, in the language of the app. */
export function useTreeMessages<I>() {
  const { t } = useI18n()

  /** The Label of one Node, or the number of several. */
  function itemsText(nodes: TreeNode<I>[]) {
    return nodes.length === 1 ? nodes[0]!.label : t('tree.items', nodes.length)
  }

  // After mount, so that the first client render agrees with the server HTML.
  const isMounted = useMounted()
  const isApple = computed(() => isMounted.value && isApplePlatform())

  // One sentence for each Drop Position and not parts, because the word order differs between languages.
  const move: TreeMoveMessages<I> = {
    hint: () => t('tree.move_hint', { key: isApple.value ? 'Command+X' : 'Ctrl+X' }),
    start: nodes => t('tree.move_start', { items: itemsText(nodes) }),
    target: (target, level) => t(`tree.move_${target.position}`, { target: target.node.label, level }),
    drop: (nodes, target) => t(`tree.moved_${target.position}`, { items: itemsText(nodes), target: target.node.label }),
    cancel: () => t('tree.move_cancelled'),
    dragImage: itemsText,
  }

  const load: TreeLoadMessages<I> = {
    loading: nodes => t('tree.loading', { items: itemsText(nodes) }),
    failed: nodes => t('tree.load_failed', { items: itemsText(nodes) }),
  }

  return { move, load }
}
