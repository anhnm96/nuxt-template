import type { MaybeRefOrGetter } from 'vue'
import type { TreeNode, useTree } from './useTree'

export interface UseTreeLoadingOptions<I> {
  tree: ReturnType<typeof useTree<I>>
  loadChildren: MaybeRefOrGetter<((node: TreeNode<I>) => Promise<void>) | undefined>
}

/**
 * Loads the children of an Unloaded Parent Node when it becomes Expanded, and keeps the Keys
 * whose load has not settled. See CONTEXT.md — Unloaded Parent Node, and ADR-0020.
 *
 * It owns no data. `loadChildren` writes the children into the Item in `items`.
 */
export function useTreeLoading<I>(options: UseTreeLoadingOptions<I>) {
  const { tree } = options

  /** Vue tracks `has` for each Key, so a load re-renders only its own row. */
  const loadingKeys = reactive(new Set<Key>())
  let isActive = true
  onScopeDispose(() => {
    isActive = false
  })

  async function load(node: TreeNode<I>) {
    const loadChildren = toValue(options.loadChildren)
    if (!loadChildren) {
      if (import.meta.dev) console.warn(`[Tree] The Node ${String(node.key)} has unloaded children, and the Tree has no \`loadChildren\`.`)
      return
    }
    loadingKeys.add(node.key)
    try {
      await loadChildren(node)
      if (import.meta.dev) {
        // A consumer that replaces `items` in a parent reaches this Tree at the next render.
        await nextTick()
        if (isActive && tree.nodeByKey.value.get(node.key)?.unloaded) {
          console.warn(`[Tree] \`loadChildren\` wrote no children for the Node ${String(node.key)}. Write \`[]\` for no children.`)
        }
      }
    } catch {
      // The consumer reports the error from `loadChildren`. The Node collapses, so that the
      // next expansion loads again.
      if (isActive) tree.collapseAfterFailedLoad(node)
    } finally {
      // After an unmount, nothing reads the Set.
      loadingKeys.delete(node.key)
    }
  }

  /**
   * The Unloaded Parent Nodes that are Expanded. A Key loads when it enters this list: the
   * Node expands, or an Expanded Node becomes an Unloaded Parent Node after a change of
   * `items`. A load that wrote no children leaves the Key in the list, so it loads again only
   * after the Node collapses and expands. A collapse and an expansion during a load count as
   * no retry: the Key enters the list while the load runs, and the guard on `loadingKeys`
   * skips it.
   */
  const expandedUnloaded = computed(() => [...tree.expandedKeys.value]
    .map(key => tree.nodeByKey.value.get(key))
    .filter((node): node is TreeNode<I> => !!node?.unloaded))

  // After mount, so that a server render does not call `loadChildren`, and the first client
  // render matches the server HTML. The watch stops when the component unmounts.
  // The list from before the search. The end of a search compares with it, and not with the
  // search expansion. A Key that a load left in the list then does not load again, and a Key
  // that entered `expanded` during the search loads.
  let beforeSearch: Set<Key> | undefined

  onMounted(() => {
    watch([expandedUnloaded, tree.isSearching], ([nodes, isSearching], [previous, wasSearching]) => {
      let before = new Set(previous?.map(node => node.key))
      if (isSearching && !wasSearching) beforeSearch = before
      else if (!isSearching && wasSearching && beforeSearch) before = beforeSearch
      for (const node of nodes) {
        if (!before.has(node.key) && !loadingKeys.has(node.key)) load(node)
      }
    }, { immediate: true })
  })

  function isLoading(node: TreeNode<I>) {
    return loadingKeys.has(node.key)
  }

  return { isLoading }
}
