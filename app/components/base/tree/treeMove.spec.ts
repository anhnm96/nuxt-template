import type { TreeDropTarget, TreeMoveEvent } from './treeMove'
import type { TreeNode } from './useTree'
import { dropTargetSequence, isPossibleTarget, moveTreeItems, placementOf, pointerTarget, topmostNodes } from './treeMove'

interface Entry {
  id: string
  children?: Entry[]
  unloaded?: boolean
}

/** Builds Nodes as `useTree` does, without Vue. */
function build(items: Entry[], parent: TreeNode<Entry> | null = null): TreeNode<Entry>[] {
  return items.map((item, index) => {
    const node: TreeNode<Entry> = {
      item,
      key: item.id,
      value: item.id,
      label: item.id,
      disabled: false,
      children: null,
      unloaded: !!item.unloaded,
      parent,
      level: parent ? parent.level + 1 : 1,
      position: index + 1,
      setSize: items.length,
    }
    if (item.children) node.children = build(item.children, node)
    else if (item.unloaded) node.children = []
    return node
  })
}

function makeItems(): Entry[] {
  return [
    { id: 'a', children: [{ id: 'a1' }, { id: 'a2', children: [{ id: 'a2x' }] }] },
    { id: 'b', children: [] },
    { id: 'c' },
    { id: 'd', unloaded: true },
  ]
}

function setup() {
  const items = makeItems()
  const roots = build(items)
  const all: TreeNode<Entry>[] = []
  const walk = (nodes: TreeNode<Entry>[]) => nodes.forEach((node) => {
    all.push(node)
    walk(node.children ?? [])
  })
  walk(roots)
  const node = (id: string) => all.find(n => n.key === id)!
  return { items, roots, all, node }
}

const ids = (nodes: TreeNode<Entry>[]) => nodes.map(n => n.key)
const label = (t: TreeDropTarget<Entry>) => `${t.position} ${String(t.node.key)}`

describe('topmostNodes', () => {
  it('keeps tree order and leaves out a Node below another accepted Node', () => {
    const { all } = setup()
    const picked = new Set(['a2x', 'a', 'c'])
    expect(ids(topmostNodes(all, n => picked.has(n.key as string)))).toEqual(['a', 'c'])
  })
})

describe('isPossibleTarget', () => {
  it('refuses a Moved Node and the Nodes below it, in every position', () => {
    const { node } = setup()
    const moved = new Set<Key>(['a'])
    for (const position of ['before', 'after', 'on'] as const) {
      expect(isPossibleTarget({ node: node('a'), position }, moved)).toBe(false)
      expect(isPossibleTarget({ node: node('a2'), position }, moved)).toBe(false)
    }
    expect(isPossibleTarget({ node: node('b'), position: 'on' }, moved)).toBe(true)
  })

  it('refuses "on" a Leaf Node and an Unloaded Parent Node', () => {
    const { node } = setup()
    const moved = new Set<Key>(['b'])
    expect(isPossibleTarget({ node: node('c'), position: 'on' }, moved)).toBe(false)
    expect(isPossibleTarget({ node: node('d'), position: 'on' }, moved)).toBe(false)
    expect(isPossibleTarget({ node: node('d'), position: 'after' }, moved)).toBe(true)
  })
})

describe('placementOf', () => {
  it('counts the index after the Moved Nodes are removed', () => {
    const { node, roots } = setup()
    // Roots a, b, c, d. Moving a after c: without a, c is at 1, so a goes to 2.
    expect(placementOf([node('a')], { node: node('c'), position: 'after' }, roots)).toEqual({ parent: null, index: 2 })
    expect(placementOf([node('c')], { node: node('a'), position: 'before' }, roots)).toEqual({ parent: null, index: 0 })
  })

  it('puts the Nodes after the last child for "on"', () => {
    const { node, roots } = setup()
    expect(placementOf([node('c')], { node: node('a'), position: 'on' }, roots)).toEqual({ parent: node('a'), index: 2 })
    expect(placementOf([node('a1')], { node: node('b'), position: 'on' }, roots)).toEqual({ parent: node('b'), index: 0 })
  })

  it('returns null when no Node changes place', () => {
    const { node, roots } = setup()
    expect(placementOf([node('b')], { node: node('c'), position: 'before' }, roots)).toBeNull()
    expect(placementOf([node('b')], { node: node('a'), position: 'after' }, roots)).toBeNull()
    expect(placementOf([node('a2')], { node: node('a'), position: 'on' }, roots)).toBeNull()
    expect(placementOf([node('a1')], { node: node('a'), position: 'on' }, roots)).toEqual({ parent: node('a'), index: 1 })
  })

  it('gathers Nodes that were apart, even next to their old place', () => {
    const { node, roots } = setup()
    expect(placementOf([node('a'), node('c')], { node: node('b'), position: 'before' }, roots)).toEqual({ parent: null, index: 0 })
  })
})

describe('dropTargetSequence', () => {
  it('lists each place one time, with every level below a last child', () => {
    const { roots, node } = setup()
    const expanded = new Set(['a', 'a2'])
    const visible = ['a', 'a1', 'a2', 'a2x', 'b', 'c', 'd'].map(node)
    const sequence = dropTargetSequence(visible, n => expanded.has(n.key as string)).map(label)
    expect(roots.length).toBe(4)
    expect(sequence).toEqual([
      'before a',
      'on a',
      'before a1',
      'after a1',
      'on a2',
      'before a2x',
      'after a2x',
      'after a2',
      'after a',
      'on b',
      'after b',
      'after c',
      'on d',
      'after d',
    ])
  })
})

describe('pointerTarget', () => {
  const rowStart = (n: TreeNode<Entry>) => (n.level - 1) * 16

  it('splits a Parent Node row into before, on and after', () => {
    const { node } = setup()
    const read = (fraction: number) => label(pointerTarget({ node: node('b'), fraction, isExpanded: () => false, inline: 100, rowStart }))
    expect(read(0.1)).toBe('before b')
    expect(read(0.5)).toBe('on b')
    expect(read(0.9)).toBe('after b')
  })

  it('splits a Leaf Node row and an Unloaded Parent Node row in half', () => {
    const { node } = setup()
    expect(label(pointerTarget({ node: node('c'), fraction: 0.4, isExpanded: () => false, inline: 100, rowStart }))).toBe('before c')
    expect(label(pointerTarget({ node: node('d'), fraction: 0.6, isExpanded: () => false, inline: 100, rowStart }))).toBe('after d')
  })

  it('puts the place below an Expanded Parent Node before its first child', () => {
    const { node } = setup()
    expect(label(pointerTarget({ node: node('a'), fraction: 0.9, isExpanded: () => true, inline: 100, rowStart }))).toBe('before a1')
  })

  it('picks the level below a last child from the inline position', () => {
    const { node } = setup()
    const read = (inline: number) => label(pointerTarget({ node: node('a2x'), fraction: 0.9, isExpanded: () => false, inline, rowStart }))
    expect(read(40)).toBe('after a2x')
    expect(read(20)).toBe('after a2')
    expect(read(4)).toBe('after a')
  })

  it('does not leave a child that is not the last', () => {
    const { node } = setup()
    expect(label(pointerTarget({ node: node('a1'), fraction: 0.9, isExpanded: () => false, inline: 0, rowStart }))).toBe('after a1')
  })
})

describe('moveTreeItems', () => {
  function moveOf(nodes: TreeNode<Entry>[], target: TreeDropTarget<Entry>, roots: TreeNode<Entry>[]): TreeMoveEvent<Entry> {
    return { nodes, target, ...placementOf(nodes, target, roots)! }
  }

  it('moves Items between arrays in place', () => {
    const { items, node, roots } = setup()
    moveTreeItems(items, moveOf([node('a1'), node('c')], { node: node('b'), position: 'on' }, roots))
    expect(items.map(i => i.id)).toEqual(['a', 'b', 'd'])
    expect(items[1]!.children!.map(i => i.id)).toEqual(['a1', 'c'])
    expect(items[0]!.children!.map(i => i.id)).toEqual(['a2'])
  })

  it('moves Items inside one array', () => {
    const { items, node, roots } = setup()
    moveTreeItems(items, moveOf([node('a')], { node: node('c'), position: 'after' }, roots))
    expect(items.map(i => i.id)).toEqual(['b', 'c', 'a', 'd'])
  })

  it('reads the place of every Moved Node before the first change', () => {
    const { items, node, roots } = setup()
    const move = moveOf([node('a1'), node('c')], { node: node('b'), position: 'on' }, roots)
    // A read of `parent` after a change would run the build of a reactive `items` again.
    const lengths: number[] = []
    Object.defineProperty(move.nodes[1]!, 'parent', {
      get: () => {
        lengths.push(items[0]!.children!.length)
        return null
      },
    })
    moveTreeItems(items, move)
    expect(lengths).toEqual([2])
    expect(items[1]!.children!.map(i => i.id)).toEqual(['a1', 'c'])
  })

  it('throws when the new parent has no children array', () => {
    const { items, node } = setup()
    expect(() => moveTreeItems(items, { nodes: [node('c')], target: { node: node('d'), position: 'on' }, parent: node('d'), index: 0 }))
      .toThrow(/no children array/)
  })
})
