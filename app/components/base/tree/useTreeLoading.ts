import type { MaybeRefOrGetter } from 'vue'
import type { TreeNode, useTree } from './useTree'
import type { TreeLoadMessages } from './useTreeMessages'

/** What `loadChildren` receives besides the Node. */
export interface TreeLoadContext {
  /** Aborts when the Tree unmounts or the Node leaves `items`. A collapse does not abort it. */
  signal: AbortSignal
}

export type TreeLoadChildren<I> = (node: TreeNode<I>, context: TreeLoadContext) => Promise<void>

export interface UseTreeLoadingOptions<I> {
  tree: ReturnType<typeof useTree<I>>
  loadChildren: MaybeRefOrGetter<TreeLoadChildren<I> | undefined>
  messages: TreeLoadMessages<I>
  /** The live region of the Tree. */
  status: ReturnType<typeof useAnnouncement>
}

/** A load that settles sooner is not announced. */
const SLOW_LOAD_TIME = 500
/** Loads that fail within this time make one text. Without a network, every load of a level fails. */
const FAILURE_BATCH_TIME = 100

/**
 * Loads the children of an Unloaded Parent Node when it becomes Expanded, and keeps the Keys
 * whose load has not settled or has failed. See CONTEXT.md — Unloaded Parent Node, and ADR-0020.
 *
 * It owns no data. `loadChildren` writes the children into the Item in `items`.
 */
export function useTreeLoading<I>(options: UseTreeLoadingOptions<I>) {
  const { tree } = options

  /**
   * The controller of each load that has not settled, by Key. A load that settles checks that it
   * is still the entry for its Key: after an abort, a new load of the same Key can own the entry.
   * Shallow, so that the identity check sees the raw controller. Vue tracks `has` for each Key,
   * so a load re-renders only its own row.
   */
  const loads = shallowReactive(new Map<Key, AbortController>())
  const failedKeys = reactive(new Set<Key>())

  onScopeDispose(() => {
    for (const controller of loads.values()) controller.abort()
  })

  async function load(node: TreeNode<I>) {
    const loadChildren = toValue(options.loadChildren)
    if (!loadChildren) {
      if (isDev) console.warn(`[Tree] The Node ${String(node.key)} has unloaded children, and the Tree has no \`loadChildren\`.`)
      return
    }
    const controller = new AbortController()
    const { signal } = controller
    loads.set(node.key, controller)
    failedKeys.delete(node.key)
    announceStart(node)
    try {
      await loadChildren(node, { signal })
      // Not `isDev`: this wait would then make a load end later in a spec than in production.
      if (import.meta.dev) {
        // A consumer that replaces `items` in a parent reaches this Tree at the next render.
        await nextTick()
        if (!signal.aborted && tree.nodeByKey.value.get(node.key)?.unloaded) {
          console.warn(`[Tree] \`loadChildren\` wrote no children for the Node ${String(node.key)}. Write \`[]\` for no children.`)
        }
      }
    } catch {
      // An aborted load is not a failure: the Node left `items`, or the Tree unmounted.
      // Otherwise the consumer reports the error from `loadChildren`. The Node collapses, so
      // that the next expansion loads again.
      if (!signal.aborted) {
        failedKeys.add(node.key)
        tree.collapseAfterFailedLoad(node)
        announceFailure(node)
      }
    } finally {
      if (loads.get(node.key) === controller) loads.delete(node.key)
    }
  }

  // A load of a Node that left `items` has nothing to write into. A rebuild that keeps the Key
  // keeps the load. Only a load or a failure reads `nodeByKey` here, so that a Tree without one
  // does not build the map.
  watch(() => (loads.size || failedKeys.size) ? tree.nodeByKey.value : null, (nodes) => {
    if (!nodes) return
    for (const [key, controller] of loads) {
      if (nodes.has(key)) continue
      controller.abort()
      loads.delete(key)
    }
    for (const key of failedKeys) {
      if (!nodes.get(key)?.unloaded) failedKeys.delete(key)
    }
  })

  /**
   * The Unloaded Parent Nodes that are Expanded. A Key loads when it enters this list: the
   * Node expands, or an Expanded Node becomes an Unloaded Parent Node after a change of
   * `items`. A load that wrote no children leaves the Key in the list, so it loads again only
   * after the Node collapses and expands. A collapse and an expansion during a load count as
   * no retry: the Key enters the list while the load runs, and the guard on `loads`
   * skips it.
   */
  const expandedUnloaded = computed(() => tree.nodesOf(tree.expandedKeys.value).filter(node => node.unloaded))

  /**
   * The Keys of `expandedUnloaded` from before the search. The end of a search compares with them, and
   * not with the search expansion. A Key that a load left in the list then does not load again, and a
   * Key that entered `expanded` during the search loads.
   */
  let beforeSearch = new Set<Key>()

  // After mount, so that a server render does not call `loadChildren`, and the first client
  // render matches the server HTML. The watch stops when the component unmounts.
  onMounted(() => {
    watch([expandedUnloaded, tree.isSearching], ([nodes, isSearching], [previous, wasSearching]) => {
      let before = new Set(previous?.map(node => node.key))
      if (isSearching && !wasSearching) beforeSearch = before
      else if (!isSearching && wasSearching) before = beforeSearch
      for (const node of nodes) {
        if (!before.has(node.key) && !loads.has(node.key)) load(node)
      }
    }, { immediate: true })
  })

  // ------------------------------------------------------------------ status

  /** The Keys of the loads whose start is not announced yet. */
  const startedKeys = new Set<Key>()
  let loadingText = ''

  // The wait begins at the first load and does not begin again at the next one, so that a row of
  // short loads cannot silence a slow load.
  const { start: waitForSlowLoads } = useTimeoutFn(() => {
    const nodes = tree.nodesOf([...startedKeys].filter(key => loads.has(key)))
    startedKeys.clear()
    if (!nodes.length) return
    loadingText = options.messages.loading(nodes)
    options.status.announce(loadingText)
  }, SLOW_LOAD_TIME, { immediate: false })

  function announceStart(node: TreeNode<I>) {
    startedKeys.add(node.key)
    if (startedKeys.size === 1) waitForSlowLoads()
  }

  // The end of the last load removes only the text of the loads. A failure or a Move can have
  // written another text since then.
  watch(() => loads.size, (size) => {
    if (!size && options.status.announcement.value === loadingText) options.status.announce('')
  })

  /** The failures that are not announced yet. A text for each would replace the one before it. */
  let failedNodes: TreeNode<I>[] = []
  const { start: waitForFailures } = useTimeoutFn(() => {
    options.status.announce(options.messages.failed(failedNodes))
    failedNodes = []
    // A loading text right after this one would replace it.
    if (startedKeys.size) waitForSlowLoads()
  }, FAILURE_BATCH_TIME, { immediate: false })

  function announceFailure(node: TreeNode<I>) {
    failedNodes.push(node)
    if (failedNodes.length === 1) waitForFailures()
  }

  function isLoading(node: TreeNode<I>) {
    return loads.has(node.key)
  }

  /**
   * The last load failed. The next load of the Node clears it, and so does a rebuild in which
   * the Node is no longer an Unloaded Parent Node.
   */
  function isLoadFailed(node: TreeNode<I>) {
    return failedKeys.has(node.key)
  }

  return { isLoading, isLoadFailed }
}
