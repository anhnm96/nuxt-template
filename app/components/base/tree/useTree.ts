import type { MaybeRefOrGetter, Ref } from 'vue'
import type { OptionAccessor, OptionAccessors } from '~/composables/useOptionList'
import { createQueryMatcher, createWarnOnce, mapKeyByValue, objectKeyWarning, readAccessor, readKey, resolveKeyOfValue } from '~/composables/useOptionList'

/**
 * The Tree model: Items normalised into Nodes, the Expanded state, the Visible Nodes and the
 * selection by Key. Terms in Title Case are defined in CONTEXT.md, section Tree.
 *
 * It owns no focus and no DOM. `useTreeFocus` keeps the Focused Node, because a Tree roves real
 * DOM focus. See DESIGN.md.
 */

/**
 * The accessors of `Select`, except `itemChildren`, which reads the children of an Item here and
 * not the Options of a Group.
 */
export type TreeAccessors<I> = Pick<OptionAccessors<I>, 'itemLabel' | 'itemValue' | 'itemKey' | 'itemDisabled'> & {
  /**
   * Reads the children of an Item. An array, even an empty one, makes a Parent Node.
   * `null` or `undefined` makes a Leaf Node.
   */
  itemChildren?: OptionAccessor<I, I[] | null | undefined>
  /** See the `itemHasChildren` prop of `Tree.vue`, which documents it for consumers. */
  itemHasChildren?: OptionAccessor<I, boolean>
}

/**
 * The normalised view of an Item. See CONTEXT.md — Node. A Node of a reactive Item stays the same
 * object until one of its fields changes or it gets another parent. A change in the parent itself does
 * not count. See DESIGN.md, "A Node stays the same object".
 */
export interface TreeNode<I> {
  item: I
  /** Primitive, stable identity. Never compared against Value. */
  key: Key
  /** What the model holds. May be the whole Item. */
  value: unknown
  label: string
  disabled: boolean
  /**
   * `null` for a Leaf Node. An empty array is a Parent Node with no children, or an Unloaded
   * Parent Node.
   */
  children: TreeNode<I>[] | null
  /** See CONTEXT.md — Unloaded Parent Node. Its `children` is an empty array. */
  unloaded: boolean
  /**
   * `null` for a root Node. On a Node that a change of `items` replaced or removed, this is the parent
   * that the Node had, as it is now or as it last was.
   */
  readonly parent: TreeNode<I> | null
  /** 1 for a root Node, as `aria-level` counts. */
  level: number
  /** 1-based position among the siblings, as `aria-posinset` counts. */
  position: number
  /** The number of siblings, this Node included. */
  setSize: number
}

export interface UseTreeOptions<I> {
  items: MaybeRefOrGetter<I[]>
  /** The Tree copies them in a `computed`, so an accessor that changes at runtime stays reactive. */
  accessors: MaybeRefOrGetter<TreeAccessors<I>>
  /**
   * The Keys of the Expanded Parent Nodes. The Tree writes a new array and never mutates it. A read
   * must return the last write at once, as a model from `useSameTickModel` does.
   */
  expanded: Ref<Key[] | undefined>
  /** The Values the model holds: zero or one for a single Tree, many for a multiple Tree. */
  selectedValues: MaybeRefOrGetter<unknown[]>
  /** A model is bound. Without one, no Node has a selection state. */
  hasModel: boolean
  /**
   * Parent Nodes can be selected. Under a Cascade, a Parent Node always has a state, and this
   * only decides whether its Value enters the model.
   */
  selectParents: MaybeRefOrGetter<boolean>
  /** See CONTEXT.md — Cascade. The caller checks the prerequisites, such as `multiple`. */
  cascade?: MaybeRefOrGetter<boolean>
  /** See CONTEXT.md — Search Query. Blank means no search. */
  searchQuery?: MaybeRefOrGetter<string | undefined>
  /** Matches an Item against the trimmed Search Query. By default, the Label contains it, ignoring case, accents and the kana script. */
  filterFn?: MaybeRefOrGetter<((item: I, query: string) => boolean) | undefined>
}

/** The Nodes that a search shows. See CONTEXT.md — Matching Node, and DESIGN.md, "Search". */
interface TreeSearch<I> {
  matchKeys: Set<Key>
  /** The Parent Nodes with a Matching Node below them. They start Expanded. */
  ancestorKeys: Set<Key>
  /**
   * The children that the search leaves, by the Key of a Parent Node in `ancestorKeys`, and the
   * roots by `null`. A Parent Node without an entry keeps all its children. See `searchedChildren`.
   */
  childrenByKey: Map<Key | null, TreeNode<I>[]>
  /** The 1-based place of a Node in its list in `childrenByKey`. A Node without an entry keeps `position`. */
  positionByKey: Map<Key, number>
}

/** The selection state of a Node. Only a Cascade makes a Node `partly` selected. */
export type TreeSelectionState = 'selected' | 'partly' | 'unselected'

export function isParent<I>(node: TreeNode<I>): node is TreeNode<I> & { children: TreeNode<I>[] } {
  return node.children !== null
}

/** `node`, then its ancestors from the nearest one up. */
export function pathOf<I>(node: TreeNode<I>): TreeNode<I>[] {
  const path: TreeNode<I>[] = []
  for (let current: TreeNode<I> | null = node; current; current = current.parent) path.push(current)
  return path
}

/**
 * The Key of a Node, then the Keys of its ancestors from the nearest one up. A stored one still resolves
 * after the Node leaves `items`, and keeps no Node in memory. See `nearestVisibleOnPath`.
 */
export type KeyPath = [node: Key, ...ancestors: Key[]]

export function keyPathOf<I>(node: TreeNode<I>): KeyPath {
  return pathOf(node).map(current => current.key) as KeyPath
}

/**
 * The parent that siblings share. Every change below a Node makes that Node again, and the children that
 * stay the same object then find the new parent here. One object for all siblings, because a write to each
 * child makes the first build of a large Tree much slower.
 */
interface ParentRef<I> {
  node: BuiltNode<I> | null
}

/**
 * A class, because an object literal with a getter takes about 30 times as long to make. Compare a new
 * field in `build` too: without that, a row keeps the old value.
 */
class BuiltNode<I> implements TreeNode<I> {
  // No `#private` field: a consumer can put the Node in a `ref`, and a proxy cannot read one.
  constructor(
    public item: I,
    public key: Key,
    public value: unknown,
    public label: string,
    public disabled: boolean,
    public children: BuiltNode<I>[] | null,
    public unloaded: boolean,
    public parentRef: ParentRef<I>,
    public level: number,
    public position: number,
    public setSize: number,
    public readBuild: () => unknown,
  ) {}

  get parent(): TreeNode<I> | null {
    this.readBuild()
    return this.parentRef.node
  }
}

/** `previous` when `next` holds the same Nodes, so that the owner of the list has no change. */
function keepList<I>(previous: BuiltNode<I>[] | null | undefined, next: BuiltNode<I>[]) {
  return previous?.length === next.length && next.every((node, index) => node === previous[index]) ? previous : next
}

/** Outside the computed that calls it: a function made there would keep the previous build in memory. */
function createBuild<I>(roots: BuiltNode<I>[], flat: BuiltNode<I>[], hasReactiveItem: boolean) {
  let nodeByKey: Map<Key, BuiltNode<I>> | undefined
  return {
    roots,
    flat,
    /** Without one, no Node can stay the same object. */
    hasReactiveItem,
    /** Built at the first call, because not every Tree needs it. */
    nodeByKey: () => nodeByKey ??= new Map(flat.map(node => [node.key, node])),
  }
}

export function useTree<I>(options: UseTreeOptions<I>) {
  /**
   * A copy, because `Tree.vue` gives its `props`, and a read through that proxy for each Item is slow. Only
   * the accessors, so that a change of another prop builds nothing.
   */
  const accessors = computed<TreeAccessors<I>>(() => {
    const { itemLabel, itemValue, itemKey, itemDisabled, itemChildren, itemHasChildren } = toValue(options.accessors)
    return { itemLabel, itemValue, itemKey, itemDisabled, itemChildren, itemHasChildren }
  })
  const noParent: ParentRef<I> = { node: null }

  const built = computed<ReturnType<typeof createBuild<I>>>((last) => {
    // `undefined` when the last build has no Node to keep, because reading its Nodes costs time.
    const previous = last?.hasReactiveItem ? last : undefined
    let hasReactiveItem = false
    const acc = accessors.value
    const flat: BuiltNode<I>[] = []
    const seen = new Set<Key>()
    const warn = createWarnOnce()

    /** `previousSiblings` are the children that the parent had in the previous build. */
    function build(items: I[], parentRef: ParentRef<I>, level: number, previousSiblings: BuiltNode<I>[] | null | undefined): BuiltNode<I>[] {
      const setSize = items.length
      // A reactive list gives each Item as a proxy, so a comparison with the raw list replaces most
      // calls of `isReactive`, which is slow on a proxy.
      const wrapsItems = isReactive(items)
      const rawItems = toRaw(items)
      const nodes = items.map((item, index) => {
        const key = readKey(item, acc)
        if (isDev) {
          const message = objectKeyWarning('Tree', key)
          if (message) warn(message, item)
          else if (seen.has(key)) warn(`[Tree] Two Items have the Key ${String(key)}. Keys must be unique in the whole Tree.`, item)
          seen.add(key)
        }
        const isReactiveItem = (wrapsItems && rawItems[index] !== item) || isReactive(item)
        hasReactiveItem ||= isReactiveItem
        const samePlace = previousSiblings?.[index]
        // Before the children are built, so that `flat` is in tree order.
        const flatIndex = flat.push(samePlace!) - 1

        // Omitting `itemValue` makes the whole Item the Value.
        const value = readAccessor<I, any>(item, acc.itemValue, item)
        const label = String(readAccessor<I, any>(item, acc.itemLabel ?? ('label' as keyof I), ''))
        const disabled = !!readAccessor(item, acc.itemDisabled, false)
        let childItems = readAccessor<I, I[] | null | undefined>(item, acc.itemChildren ?? ('children' as keyof I), undefined)
        let unloaded = false
        if (!Array.isArray(childItems)) {
          // An Unloaded Parent Node is a Parent Node with no children until they load. A Cascade
          // then counts it as a leaf, as it counts an empty Parent Node.
          unloaded = !!readAccessor<I, any>(item, acc.itemHasChildren, false)
          childItems = unloaded ? [] : null
        }
        let children: BuiltNode<I>[] | null = null
        let childrenParent: ParentRef<I> | undefined
        if (childItems) {
          // A Node in another place is a new object, but the Nodes below it can stay the same.
          const previousChildren = (samePlace?.key === key ? samePlace : previous?.nodeByKey().get(key))?.children
          childrenParent = previousChildren?.[0]?.parentRef ?? { node: null }
          children = build(childItems, childrenParent, level + 1, previousChildren)
        }

        // Only a Node of a reactive Item can stay the same object. In any other Item, a field that only
        // a slot reads can change with no sign, and only a new Node renders the row again. `samePlace`
        // has the same parent and position. Compared before a new Node is made, because in a large
        // Tree most Nodes stay the same.
        if (isReactiveItem && samePlace && samePlace.item === item && samePlace.key === key
          && samePlace.value === value && samePlace.label === label && samePlace.disabled === disabled
          && samePlace.children === children && samePlace.unloaded === unloaded
          && samePlace.level === level && samePlace.setSize === setSize) {
          return samePlace
        }
        const node = new BuiltNode(item, key, value, label, disabled, children, unloaded, parentRef, level, index + 1, setSize, readBuild)
        if (childrenParent) childrenParent.node = node
        flat[flatIndex] = node
        return node
      })
      return keepList(previousSiblings, nodes)
    }

    const roots = build(toValue(options.items) ?? [], noParent, 1, previous?.roots)
    // A change of a Node changes its ancestors, so the same roots mean that nothing changed.
    return roots === previous?.roots ? previous : createBuild(roots, flat, hasReactiveItem)
  })

  const roots = computed<TreeNode<I>[]>(() => built.value.roots)
  /** Every Node, in tree order. A collapsed Parent Node does not hide its children here. */
  const allNodes = computed<TreeNode<I>[]>(() => built.value.flat)
  const nodeByKey = computed<Map<Key, TreeNode<I>>>(() => built.value.nodeByKey())

  /**
   * A build gives a Node its parent, so a read of `parent` needs the current build. The read is then
   * reactive too: a row whose slot reads `node.parent` renders again after each change of `items`.
   */
  function readBuild() {
    return built.value
  }

  /** The Nodes of `keys` in the current build. A Key that left `items` gives no Node. */
  function nodesOf(keys: Iterable<Key>) {
    return [...keys].map(key => nodeByKey.value.get(key)).filter(isNotNullish)
  }

  /** Built only when `itemKey` and `itemValue` are both given: only then does a lookup need it. */
  const keyByValue = computed(() => mapKeyByValue(allNodes.value))

  // ------------------------------------------------------------------ search

  const query = computed(() => (toValue(options.searchQuery) ?? '').trim())

  /** `null` when there is no search. A change of the Search Query, `filterFn` or `items` builds it again. */
  const search = computed<TreeSearch<I> | null>(() => {
    const matcher = createQueryMatcher(query.value, toValue(options.filterFn))
    if (!matcher) return null
    // A function declaration below does not keep the narrowing of `matcher`.
    const matches = matcher
    const result: TreeSearch<I> = { matchKeys: new Set(), ancestorKeys: new Set(), childrenByKey: new Map(), positionByKey: new Map() }

    /** The Nodes of `nodes` that are Matching Nodes or have one below them. */
    function narrow(nodes: TreeNode<I>[]): TreeNode<I>[] | undefined {
      let narrowed: TreeNode<I>[] | undefined
      for (const node of nodes) {
        if (walk(node)) result.positionByKey.set(node.key, (narrowed ??= []).push(node))
      }
      return narrowed
    }

    /** Returns `true` when `node` or a Node below it is a Matching Node. */
    function walk(node: TreeNode<I>): boolean {
      // `createQueryMatcher` returns a score. A Tree keeps the order of its Nodes, so it reads
      // only whether the score is above 0.
      const matched = matches(node.item, node.label) > 0
      if (matched) result.matchKeys.add(node.key)
      const narrowed = node.children && narrow(node.children)
      if (!narrowed) return matched
      result.ancestorKeys.add(node.key)
      result.childrenByKey.set(node.key, narrowed)
      return true
    }

    result.childrenByKey.set(null, narrow(roots.value) ?? [])
    return result
  })

  const isSearching = computed(() => search.value !== null)
  const matchCount = computed(() => search.value?.matchKeys.size ?? 0)

  /** See CONTEXT.md — Matching Node. Always `false` without a search. */
  function isMatch(node: TreeNode<I>) {
    return !!search.value?.matchKeys.has(node.key)
  }

  /**
   * See CONTEXT.md — Context Node. Not true for a Node below a Matching Node with no Matching Node
   * below it, which the user expanded to see.
   */
  function isContextNode(node: TreeNode<I>) {
    const result = search.value
    return !!result && result.ancestorKeys.has(node.key) && !result.matchKeys.has(node.key)
  }

  /**
   * `aria-posinset` of `node`. During a search, it counts only the siblings that the search
   * shows, so that a screen reader does not count hidden Nodes.
   */
  function positionOf(node: TreeNode<I>): number {
    return search.value?.positionByKey.get(node.key) ?? node.position
  }

  /** `aria-setsize` of `node`, with the same rule as `positionOf`. */
  function setSizeOf(node: TreeNode<I>): number {
    return search.value ? searchedChildren(node.parent).length : node.setSize
  }

  const noNodes: TreeNode<I>[] = []

  /**
   * The children of `parent` that the search leaves, or the roots for `null`. Without a search,
   * all of them. Expansion does not change the result.
   *
   * During a search, a Parent Node with no entry in `childrenByKey` is a Matching Node with no
   * Matching Node below it, or a Node below one. It shows all its children when it is Expanded,
   * so that its Expander is not empty. See DESIGN.md, "Search".
   */
  function searchedChildren(parent: TreeNode<I> | null): TreeNode<I>[] {
    if (!parent) return search.value?.childrenByKey.get(null) ?? roots.value
    return search.value?.childrenByKey.get(parent.key) ?? parent.children ?? noNodes
  }

  /**
   * A search hides `node`, whichever Nodes the user expands. `node` must come from the current
   * build. Always `false` without a search.
   */
  function isHiddenBySearch(node: TreeNode<I>) {
    return isSearching.value && pathOf(node).some(current => !searchedChildren(current.parent).includes(current))
  }

  // ------------------------------------------------------------------ expansion

  /**
   * The expansions and collapses that the user made during a search. The `expanded` model does
   * not change during a search, except after a failed load. See CONTEXT.md — Expanded.
   */
  const searchToggles = shallowRef(new Map<Key, boolean>())

  // Each change of the Search Query starts again from `ancestorKeys`, also a return to an earlier
  // one. Synchronous, so that no read of `expandedKeys` sees the old toggles with the new query.
  watch(query, () => {
    if (searchToggles.value.size) searchToggles.value = new Map()
  }, { flush: 'sync' })

  /** A copy of `keys`, with each Key added when its toggle is `true` and removed otherwise. */
  function applyToggles(keys: Set<Key>, toggles: Iterable<readonly [Key, boolean]>) {
    const next = new Set(keys)
    for (const [key, expand] of toggles) {
      if (expand) next.add(key)
      else next.delete(key)
    }
    return next
  }

  /** The Keys of the Expanded Parent Nodes, during a search too. */
  const expandedKeys = computed(() => {
    const result = search.value
    if (!result) return new Set(options.expanded.value ?? [])
    const toggles = searchToggles.value
    return toggles.size ? applyToggles(result.ancestorKeys, toggles) : result.ancestorKeys
  })

  function isExpanded(node: TreeNode<I>) {
    return isParent(node) && expandedKeys.value.has(node.key)
  }

  function setExpanded(nodes: TreeNode<I>[], expand: boolean) {
    const changes = nodes.filter(node => isParent(node) && expandedKeys.value.has(node.key) !== expand)
    if (!changes.length) return
    if (isSearching.value) {
      const toggles = new Map(searchToggles.value)
      for (const node of changes) toggles.set(node.key, expand)
      searchToggles.value = toggles
      return
    }
    options.expanded.value = [...applyToggles(expandedKeys.value, changes.map(node => [node.key, expand] as const))]
  }

  /**
   * Collapses `node` after its load fails. During a search, it collapses in the search expansion
   * and in the `expanded` model. The model can still hold the Node, and the end of the search
   * would then expand it again and load it again without a user action. See ADR-0020.
   */
  function collapseAfterFailedLoad(node: TreeNode<I>) {
    setExpanded([node], false)
    // Without a search, `setExpanded` already removed the Key from the model.
    const model = options.expanded.value ?? []
    if (model.includes(node.key)) options.expanded.value = model.filter(key => key !== node.key)
  }

  function toggle(node: TreeNode<I>) {
    setExpanded([node], !isExpanded(node))
  }

  /** Expands the Parent Nodes of `nodes`, except the unloaded ones: one action must not start many loads. */
  function expandLoaded(nodes: TreeNode<I>[]) {
    setExpanded(nodes.filter(node => !node.unloaded), true)
  }

  /** The `*` key, on `node` and the siblings of it that the search leaves. */
  function expandSiblings(node: TreeNode<I>) {
    expandLoaded(searchedChildren(node.parent))
  }

  function expandAll() {
    expandLoaded(allNodes.value)
  }

  function collapseAll() {
    if (isSearching.value) setExpanded(nodesOf(expandedKeys.value), false)
    // Also removes a Key without a Node, so that the Node does not arrive Expanded later.
    else if (options.expanded.value?.length) options.expanded.value = []
  }

  /** See CONTEXT.md — Visible Nodes. */
  const visibleNodes = computed(() => {
    const result: TreeNode<I>[] = []
    function walk(nodes: TreeNode<I>[]) {
      for (const node of nodes) {
        result.push(node)
        if (isExpanded(node)) walk(searchedChildren(node))
      }
    }
    walk(searchedChildren(null))
    return result
  })

  /** The position of each Visible Node, by Key. Also the set of Visible Nodes. */
  const visibleIndex = computed(() => new Map(visibleNodes.value.map((node, index) => [node.key, index])))

  /**
   * The nearest Visible Node on `path`.
   *
   * `path` can come from an earlier build. The first Key that still has a Node counts, with the
   * ancestors that this Node has now. A Node that changed its parent then resolves at its new place,
   * and a removed Node at its old one. This is what lets focus survive an `items` change.
   */
  function nearestVisibleOnPath(path: KeyPath): TreeNode<I> | undefined {
    const node = nodesOf(path)[0]
    return node && nearestVisible(node)
  }

  /** `path` with the ancestors that its Node has now. The path of a Node that left `items` stays as it is. */
  function currentPath(path: KeyPath): KeyPath {
    const node = nodeByKey.value.get(path[0])
    return node ? keyPathOf(node) : path
  }

  /**
   * `node` when it is a Visible Node, else its nearest ancestor that is one. Without a search, a
   * root Node is always visible, so this always returns a Node. A search can hide all the
   * ancestors, and this then returns `undefined`. `node` must come from the current build.
   */
  function nearestVisible(node: TreeNode<I>) {
    return pathOf(node).find(current => visibleIndex.value.has(current.key))
  }

  // ------------------------------------------------------------------ selection

  /** See `resolveKeyOfValue`. */
  function keyOfValue(value: unknown): Key | null {
    return resolveKeyOfValue(value, accessors.value, v => keyByValue.value.get(v))
  }

  const selectedKeys = computed(() => {
    const keys = new Set<Key>()
    for (const value of toValue(options.selectedValues)) {
      const key = keyOfValue(value)
      if (key !== null) keys.add(key)
    }
    return keys
  })

  // ------------------------------------------------------------------ cascade

  const isCascade = () => !!toValue(options.cascade)

  /**
   * The Keys of the Cascade Leaves. See CONTEXT.md — Cascade Leaf. Nothing below such a Node can
   * decide its state, so its own Value in the model does. Built one time for each build of
   * `items`.
   */
  const cascadeLeafKeys = computed(() => {
    const keys = new Set<Key>()
    /**
     * Adds the Keys of the Cascade Leaves in the subtree of `node` to `keys`. Returns the number
     * of enabled Cascade Leaves in that subtree.
     */
    function count(node: TreeNode<I>): number {
      let enabled = 0
      for (const child of node.children ?? []) enabled += count(child)
      if (enabled > 0) return enabled
      keys.add(node.key)
      return node.disabled ? 0 : 1
    }
    for (const root of roots.value) count(root)
    return keys
  })

  function isCascadeLeaf(node: TreeNode<I>) {
    return cascadeLeafKeys.value.has(node.key)
  }

  /**
   * The state of every Node under a Cascade, from the selected Keys, in one pass from the leaves
   * up. See DESIGN.md, "Cascade".
   *
   * A Parent Node is selected when every enabled leaf below it is selected. It is partly
   * selected when some leaf below it is selected, a disabled one too. A Parent Node in `keys`
   * counts as every enabled leaf below it.
   */
  function cascadeStates(keys: Set<Key>): Map<Key, TreeSelectionState> {
    const states = new Map<Key, TreeSelectionState>()

    function setState(node: TreeNode<I>, selected: boolean, anySelectedBelow: boolean) {
      states.set(node.key, selected ? 'selected' : anySelectedBelow ? 'partly' : 'unselected')
    }

    /** `ancestorInKeys` is true when an ancestor of `node` is in `keys`. */
    function walk(node: TreeNode<I>, ancestorInKeys: boolean) {
      const below = { enabled: 0, enabledSelected: 0, anySelected: false }
      const childAncestorInKeys = ancestorInKeys || keys.has(node.key)
      for (const child of node.children ?? []) {
        const counts = walk(child, childAncestorInKeys)
        below.enabled += counts.enabled
        below.enabledSelected += counts.enabledSelected
        below.anySelected ||= counts.anySelected
      }
      if (isCascadeLeaf(node)) {
        const selected = keys.has(node.key) || (ancestorInKeys && !node.disabled)
        // Only disabled leaves can be below it. A selected one makes it partly selected.
        setState(node, selected, below.anySelected)
        return {
          enabled: node.disabled ? 0 : 1,
          enabledSelected: selected && !node.disabled ? 1 : 0,
          anySelected: selected || below.anySelected,
        }
      }
      // A Parent Node that is not a Cascade Leaf has at least one enabled leaf below it.
      setState(node, below.enabledSelected === below.enabled, below.anySelected)
      return below
    }

    for (const root of roots.value) walk(root, false)
    return states
  }

  /**
   * The states that the rows show. A Value of a Parent Node in the model counts as every
   * enabled leaf below it, so that a consumer can select a whole subtree by its Parent Node.
   * The model is not rewritten until a gesture changes the selection.
   */
  const shownStates = computed(() => isCascade() ? cascadeStates(selectedKeys.value) : null)

  function forEachLeaf(node: TreeNode<I>, callback: (leaf: TreeNode<I>) => void) {
    if (isCascadeLeaf(node)) callback(node)
    else for (const child of node.children!) forEachLeaf(child, callback)
  }

  /**
   * The model after `nodes` are set to `selected`. The caller gives only Nodes whose state
   * differs and that `canChangeState` accepts.
   *
   * Without a Cascade, the Values of `nodes` are added at the end or removed, and the other
   * Values keep their order.
   */
  function nextValues(nodes: TreeNode<I>[], selected: boolean): unknown[] {
    if (isCascade()) return cascadeValues(nodes, selected)
    if (selected) return [...toValue(options.selectedValues), ...nodes.map(node => node.value)]
    return valuesOutside(new Set(nodes.map(node => node.key)))
  }

  /** The Values in the model whose Key is not in `keys`. A Value without a Key stays. */
  function valuesOutside(keys: { has: (key: Key) => boolean }): unknown[] {
    return toValue(options.selectedValues).filter((value) => {
      const key = keyOfValue(value)
      return key === null || !keys.has(key)
    })
  }

  /**
   * The model after a Cascade sets `nodes` to `selected`. A disabled leaf keeps its state.
   *
   * The Values are in tree order. A Parent Node is in it only under `selectParents`. A Value
   * that matches no Node of the current `items` stays, at the end, so that a filtered `items`
   * does not clear it.
   */
  function cascadeValues(nodes: TreeNode<I>[], selected: boolean): unknown[] {
    const states = shownStates.value!
    // Only Cascade leaves, so no Parent Node in it stands for the leaves below it.
    const leaves = new Set<Key>()
    for (const node of allNodes.value) {
      if (isCascadeLeaf(node) && states.get(node.key) === 'selected') leaves.add(node.key)
    }
    for (const node of nodes) {
      forEachLeaf(node, (leaf) => {
        if (leaf.disabled) return
        if (selected) leaves.add(leaf.key)
        else leaves.delete(leaf.key)
      })
    }

    const next = cascadeStates(leaves)
    const parents = toValue(options.selectParents)
    const values = allNodes.value
      .filter(node => next.get(node.key) === 'selected' && (parents || isCascadeLeaf(node)))
      .map(node => node.value)
    return [...values, ...valuesOutside(nodeByKey.value)]
  }

  // ------------------------------------------------------------------ selection state

  /**
   * Under a Cascade, the state of the Node and not whether the model holds its Value. Without
   * one, never `partly`.
   */
  function selectionState(node: TreeNode<I>): TreeSelectionState {
    const states = shownStates.value
    if (states) return states.get(node.key) ?? 'unselected'
    return selectedKeys.value.has(node.key) ? 'selected' : 'unselected'
  }

  function isSelected(node: TreeNode<I>) {
    return selectionState(node) === 'selected'
  }

  /** See CONTEXT.md — Partly Selected Node. Always `false` without a Cascade. */
  function isPartlySelected(node: TreeNode<I>) {
    return selectionState(node) === 'partly'
  }

  /**
   * The Node takes `aria-selected`, or `aria-checked` under a Cascade: a model is bound, and
   * the Node is a Leaf Node, `selectParents` is on, or a Cascade gives it a state. A disabled
   * Node has a selection state too.
   */
  function hasSelectionState(node: TreeNode<I>) {
    return options.hasModel && (!isParent(node) || toValue(options.selectParents) || isCascade())
  }

  function canSelect(node: TreeNode<I>) {
    return hasSelectionState(node) && !node.disabled
  }

  /**
   * A change of the selection can reach the Node. This is wider than `canSelect`: under a
   * Cascade, a disabled Parent Node passes the change to the enabled leaves below it, as a click
   * on its ancestor does. Its own Value does not change. A gesture on the Node itself checks
   * `canSelect`, so a click on a disabled Parent Node still does nothing.
   */
  function canChangeState(node: TreeNode<I>) {
    return canSelect(node) || (isCascade() && hasSelectionState(node) && !isCascadeLeaf(node))
  }

  /**
   * The first Selected Node in tree order that has a selection state. A Selected Node without
   * one, such as a Parent Node under `selectParents: false`, shows no selection.
   */
  const firstSelected = computed(() => {
    if (!selectedKeys.value.size) return undefined
    return allNodes.value.find(node => isSelected(node) && hasSelectionState(node))
  })

  return {
    roots,
    visibleNodes,
    visibleIndex,
    nodeByKey,
    nodesOf,
    nearestVisibleOnPath,
    currentPath,
    nearestVisible,
    query,
    isSearching,
    matchCount,
    isMatch,
    isContextNode,
    searchedChildren,
    isHiddenBySearch,
    positionOf,
    setSizeOf,
    expandedKeys,
    isExpanded,
    setExpanded,
    collapseAfterFailedLoad,
    toggle,
    expandSiblings,
    expandAll,
    collapseAll,
    keyOfValue,
    selectedKeys,
    nextValues,
    selectionState,
    isSelected,
    isPartlySelected,
    hasSelectionState,
    canSelect,
    canChangeState,
    firstSelected,
  }
}
