import type { Ref } from 'vue'
import type { TreeAccessors, TreeNode } from './useTree'
import { computed, effectScope, reactive, readonly, ref, shallowRef } from 'vue'
import { useTree } from './useTree'

interface Entry {
  id: string
  label: string
  code?: number
  locked?: boolean
  children?: Entry[]
  hasChildren?: boolean
}

function makeItems(): Entry[] {
  return [
    { id: 'a', label: 'A', children: [
      { id: 'a1', label: 'A1', children: [{ id: 'a1x', label: 'A1X' }] },
      { id: 'a2', label: 'A2' },
    ] },
    { id: 'b', label: 'B', children: [{ id: 'b1', label: 'B1' }] },
    { id: 'c', label: 'C', hasChildren: true },
  ]
}

let scope: ReturnType<typeof effectScope>
afterEach(() => scope.stop())

function setup(items: Ref<Entry[]>, accessors = shallowRef<TreeAccessors<Entry>>({})) {
  scope = effectScope()
  const tree = scope.run(() => useTree<Entry>({
    items,
    accessors: () => ({ itemKey: 'id', itemHasChildren: 'hasChildren', ...accessors.value }),
    expanded: ref([]),
    selectedValues: [],
    hasModel: false,
    selectParents: true,
  }))!
  const node = (key: string) => tree.nodeByKey.value.get(key)!
  /** The Keys of the Nodes that are not the same object after `change`. */
  function changedBy(change: () => void) {
    const previous = new Map(tree.nodeByKey.value)
    change()
    return [...tree.nodeByKey.value].filter(([key, current]) => previous.get(key) !== current).map(([key]) => key)
  }
  return { tree, node, changedBy }
}

describe('useTree — a Node stays the same object', () => {
  it('makes only the changed Node and its ancestors again', () => {
    const items = ref(makeItems())
    const { node, changedBy } = setup(items)
    expect(changedBy(() => {
      items.value[0]!.children![0]!.children![0]!.label = 'New'
    })).toEqual(['a', 'a1', 'a1x'])
    expect(node('a1x').label).toBe('New')
    expect(node('a').children![0]).toBe(node('a1'))
    expect(node('a').children![1]).toBe(node('a2'))
  })

  it('makes the siblings of a new Node again, because their `setSize` changes', () => {
    const items = ref(makeItems())
    const { node, changedBy } = setup(items)
    expect(changedBy(() => items.value[0]!.children!.push({ id: 'a3', label: 'A3' }))).toEqual(['a', 'a1', 'a2', 'a3'])
    expect(node('a2').setSize).toBe(3)
  })

  it('keeps the Nodes below a Node that only changes its position', () => {
    const items = ref(makeItems())
    const { node, changedBy } = setup(items)
    expect(changedBy(() => items.value.unshift({ id: 'z', label: 'Z' }))).toEqual(['z', 'a', 'b', 'c'])
    expect(node('b').position).toBe(3)
  })

  it('makes two Nodes again when they change places', () => {
    const items = ref(makeItems())
    const { node, changedBy } = setup(items)
    expect(changedBy(() => items.value[0]!.children!.reverse())).toEqual(['a', 'a2', 'a1'])
    expect(node('a2').position).toBe(1)
  })

  it('makes a Node again when only its parent changes', () => {
    const items = ref(makeItems())
    items.value[1]!.children!.push({ id: 'b2', label: 'B2' })
    const { node, changedBy } = setup(items)
    // `a2` and `b2` are both the last of two children at level 2.
    expect(changedBy(() => {
      const [first, second] = items.value
      const [a2, b2] = [first!.children!.pop()!, second!.children!.pop()!]
      first!.children!.push(b2)
      second!.children!.push(a2)
    })).toEqual(['a', 'b2', 'b', 'a2'])
    expect(node('a2').parent).toBe(node('b'))
  })

  it('makes a Node again when its Value or its disabled state changes', () => {
    const items = ref(makeItems())
    const accessors = shallowRef<TreeAccessors<Entry>>({ itemValue: 'code', itemDisabled: 'locked' })
    const { node, changedBy } = setup(items, accessors)
    expect(changedBy(() => {
      items.value[1]!.children![0]!.code = 5
    })).toEqual(['b', 'b1'])
    expect(node('b1').value).toBe(5)
    expect(changedBy(() => {
      items.value[0]!.children![1]!.locked = true
    })).toEqual(['a', 'a2'])
    expect(node('a2').disabled).toBe(true)
  })

  it('makes every Node again when `itemKey` reads other Keys', () => {
    const accessors = shallowRef<TreeAccessors<Entry>>({})
    const { tree } = setup(ref([...makeItems(), { id: 'd', label: 'D' }]), accessors)
    const keys = () => [...tree.nodeByKey.value.keys()]
    expect(keys()).toEqual(['a', 'a1', 'a1x', 'a2', 'b', 'b1', 'c', 'd'])
    accessors.value = { itemKey: 'label' }
    expect(keys()).toEqual(['A', 'A1', 'A1X', 'A2', 'B', 'B1', 'C', 'D'])
  })

  it('makes a subtree again when its level changes', () => {
    const items = ref(makeItems())
    const { node, changedBy } = setup(items)
    expect(changedBy(() => {
      const [a1] = items.value[0]!.children!.splice(0, 1)
      items.value.push(a1!)
    })).toEqual(['a', 'a2', 'b', 'c', 'a1', 'a1x'])
    expect(node('a1x').level).toBe(2)
  })

  it('changes nothing when a new accessor function reads the same values', () => {
    const accessors = shallowRef<TreeAccessors<Entry>>({ itemLabel: item => item.label })
    const { tree } = setup(ref(makeItems()), accessors)
    const { roots, visibleNodes, nodeByKey } = tree
    const before = [roots.value, visibleNodes.value, nodeByKey.value]
    accessors.value = { itemLabel: item => item.label }
    const after = [roots.value, visibleNodes.value, nodeByKey.value]
    expect(after.map((value, index) => value === before[index])).toEqual([true, true, true])
  })

  it('makes a Node again for a new Item with the same fields', () => {
    const items = ref(makeItems())
    const { node, changedBy } = setup(items, shallowRef({ itemValue: 'id' as const }))
    expect(changedBy(() => {
      items.value[1]!.children![0] = { id: 'b1', label: 'B1' }
    })).toEqual(['b', 'b1'])
    expect(node('b1').item).toBe(items.value[1]!.children![0])
  })

  // The Tree cannot see which field of such an Item changed. See README, "Virtual mode".
  it('makes only the Nodes of the Items that are not reactive again', () => {
    const [a, b, c] = makeItems()
    const items = shallowRef([a!, reactive(b!), c!])
    const { changedBy } = setup(items)
    expect(changedBy(() => {
      items.value = [...items.value]
    })).toEqual(['a', 'a1', 'a1x', 'a2', 'c'])
  })

  it('makes every Node again when no Item is reactive', () => {
    const items = shallowRef(makeItems())
    const { changedBy } = setup(items)
    expect(changedBy(() => {
      items.value = [...items.value]
    })).toEqual(['a', 'a1', 'a1x', 'a2', 'b', 'b1', 'c'])
  })

  it('makes every Node again when a read-only list gives proxies of Items that are not reactive', () => {
    const items = shallowRef(makeItems())
    const { changedBy } = setup(computed(() => readonly(items.value) as Entry[]))
    expect(changedBy(() => {
      items.value = [...items.value]
    })).toEqual(['a', 'a1', 'a1x', 'a2', 'b', 'b1', 'c'])
  })
})

describe('useTree — the parent of a Node', () => {
  it('is the current Node, also from a Node that stayed the same object', () => {
    const items = ref(makeItems())
    const { node, changedBy } = setup(items)
    const child = node('a1x')
    expect(changedBy(() => {
      items.value[0]!.children![0]!.label = 'New'
    })).not.toContain('a1x')
    expect(child.parent).toBe(node('a1'))
    expect(child.parent!.label).toBe('New')
    expect(child.parent!.parent!.parent).toBeNull()
  })

  it('stays the last one for a Node that a change replaced or removed', () => {
    const items = ref(makeItems())
    const { node } = setup(items)
    const [moved, removed] = [node('a2'), node('a1x')]
    const [a, a1] = [node('a'), node('a1')]
    const [item] = items.value[0]!.children!.splice(1, 1)
    items.value[1]!.children!.push(item!)
    items.value.shift()
    expect(node('a2').parent).toBe(node('b'))
    expect(moved.parent).toBe(a)
    expect(removed.parent).toBe(a1)
    expect(removed.parent!.parent).toBe(a)
  })

  // A lookup of the parent by its Key would find the Node itself here, and never reach a root.
  it.each([
    ['a parent', 'src < src < main'],
    ['a higher ancestor', 'src < app < src'],
  ])('is the real one when %s has the same Key', (_, path) => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const keys = path.split(' < ')
    const item = keys.reduceRight<Entry | undefined>((child, id) => ({ id, label: id, children: child && [child] }), undefined)!
    for (const items of [ref([item]), shallowRef([item])]) {
      const { tree } = setup(items)
      const chain: unknown[] = []
      let node: TreeNode<Entry> | null = tree.roots.value[0]!.children![0]!.children![0]!
      // At most one step more than the depth, so that a cycle fails and does not hang the run.
      for (; node && chain.length <= keys.length; node = node.parent) chain.unshift(node.key)
      expect(chain).toEqual(keys)
      scope.stop()
    }
  })

  it('is the current Node from a Node in a reactive array of the consumer', () => {
    const { node } = setup(ref(makeItems()))
    const kept = ref([node('a1x')])
    expect(kept.value[0]!.parent!.key).toBe('a1')
  })
})
