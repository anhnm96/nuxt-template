# Tree

A hierarchy of Nodes that the user expands, collapses and selects from, with the ARIA tree
pattern. With `draggable`, the user also moves Nodes. Use it to pick something inside a
hierarchy: a file, a category, a department. For site navigation, use nested links instead: a
Tree is one tab stop, and links are not.

This file is how to **use** it. For why it is built this way (the focus model, the row as
the treeitem, and why it does not share the Select listbox) see [DESIGN.md](./DESIGN.md).
Terms in Title Case, such as Parent Node and Visible Node, are defined in
[CONTEXT.md](../../../../CONTEXT.md), section Tree.

```vue
<script setup lang="ts">
import Tree from '~/components/base/tree/Tree.vue'

const items = [
  { id: 'docs', label: 'Docs', children: [{ id: 'intro', label: 'Intro.md' }] },
  { id: 'readme', label: 'README.md' },
]
const selected = ref<string | null>(null)
</script>

<template>
  <Tree v-model="selected" :items="items" item-value="id" aria-label="Files" />
</template>
```

> Give every Tree an accessible name with `aria-label` or `aria-labelledby`. In development,
> the Tree warns when it has neither.

## Items and Nodes

`items` holds the root Items. The Tree reads each Item through the `item*` accessors, which
take a key of the Item or a function, as in `Select`:

| Accessor | Default | Reads |
| --- | --- | --- |
| `itemChildren` | `'children'` | The children. An array, even an empty one, makes a Parent Node. `null` or no field makes a Leaf Node. |
| `itemLabel` | `'label'` | The text of the row, and what Typeahead matches. |
| `itemValue` | the whole Item | What `v-model` holds. |
| `itemKey` | `itemValue` | The identity of the Node. |
| `itemDisabled` | `false` | Whether the Node is disabled. |
| `itemHasChildren` | `false` | Whether an Item without a children array has children to load. See [Children on demand](#children-on-demand). |

**Keys must be unique in the whole Tree, not only among siblings.** Two Parent Nodes that are
both called `2000s` need two Keys. A duplicate Key breaks the expansion and the selection of the
other Node with that Key. In development, the Tree warns about a duplicate Key.

`{ label: 'public', children: [] }` is a Parent Node with no children. It shows the Expander and
expands to nothing.

## Expansion

The Tree starts with every Parent Node collapsed. Bind `v-model:expanded` to hold the Keys of
the Expanded Parent Nodes yourself, for example to expand a Parent Node at the start or to keep
the state across routes:

```vue
<script setup lang="ts">
import Tree from '~/components/base/tree/Tree.vue'

const items = [{ id: 'src', label: 'src', children: [{ id: 'main', label: 'main.ts' }] }]
const expanded = ref<Key[]>(['src'])
</script>

<template>
  <Tree v-model:expanded="expanded" :items="items" item-key="id" aria-label="Files" />
</template>
```

The Tree writes a new array on each change. It never expands a Node by itself: a Selected Node
inside a collapsed Parent Node stays hidden. It collapses a Node only when its children fail to
load. The page can expand, collapse and reveal Nodes with the methods in [Exposed](#exposed).

### Children on demand

An Item can have children that are not loaded yet. `itemHasChildren` marks it, and
`loadChildren` loads its children when it expands. Write them into the Item in `items`, which
must be reactive. See
[ADR-0020](../../../../docs/adr/0020-tree-owns-the-loading-state.md).

```vue
<script setup lang="ts">
import type { TreeLoadContext } from '~/components/base/tree/Tree.vue'
import type { TreeNode } from '~/components/base/tree/useTree'
import Tree from '~/components/base/tree/Tree.vue'

interface Folder { id: string, label: string, hasChildren?: boolean, children?: Folder[] }

const items = ref<Folder[]>([{ id: 'src', label: 'src', hasChildren: true }])

async function loadChildren(node: TreeNode<Folder>, { signal }: TreeLoadContext) {
  const children = await $fetch<Folder[]>(`/api/folders/${node.key}`, { signal })
  // Write `[]` when there are no children. Without an array, the Node stays unloaded.
  node.item.children = children
}
</script>

<template>
  <Tree :items="items" item-key="id" item-has-children="hasChildren" :load-children="loadChildren" aria-label="Files" />
</template>
```

- Every way to expand one Node loads it, for example a click, ArrowRight, `toggleExpanded`, a hover
  during a drag, or `v-model:expanded`, also at the start. `*` and `expandAll` skip an Unloaded Parent
  Node, so that one action does not start a load for each Node of a level. A Node has at most one load
  at a time, and a collapse does not cancel it.
- The Node expands at once. Until the promise settles, the Expander shows a spinner, the row has
  `aria-busy="true"`, and the slots receive `loading: true`.
- A rejection collapses the Node, and the next expansion loads again. Until then the Expander shows
  a warning icon, the row has `[data-load-failed]`, and the slots receive `loadFailed: true`. The
  Tree announces that the load failed, but not why. Report the error from `loadChildren`, for
  example in a toast.
- `signal` aborts when the Tree unmounts or the Node leaves `items`. Pass it to `$fetch` or
  `fetch`. An aborted load does not collapse the Node and does not set `loadFailed`.
- ArrowRight on an Expanded Node whose children load waits for them, then moves to the first
  child. A move of focus or a collapse before the children arrive cancels this.
- Under `cascade`, an Unloaded Parent Node counts as a leaf. When it is selected and its
  children arrive, they show as selected, because a Parent Node in `v-model` counts as every
  enabled leaf below it.
- `node.item` is the Item in `items` only when `items` is reactive and the Tree received that
  array. A copy of the Item does not reach the Tree.

## Selection

The model follows `multiple` and `itemValue`, as in `Select`:

| `multiple` | `itemValue` | `v-model` type |
| --- | --- | --- |
| off | omitted | `I \| null` |
| off | `'id'` | `I['id'] \| null` |
| on | omitted | `I[]` |
| on | `'id'` | `I['id'][]` |

- Enter, Space or a click selects. By default the arrow keys move the focus only, so a watcher
  on `v-model` does not run on each arrow key. `selectionBehavior: 'replace'` changes this.
- A plain click on a Parent Node row selects it and toggles it. A click on the Expander only
  expands or collapses it. See [Clicks and Enter](#clicks-and-enter).
- In `multiple`, each Node toggles on its own. Selecting a Parent Node does not select its
  children, and selecting all children does not select the parent.
- `:select-parents="false"` makes a picker of Leaf Nodes. A Parent Node then has no
  `aria-selected`, and Enter, Space and a click only expand or collapse it.
- A disabled Node cannot be selected. It stays focusable and expandable, and its children are
  not disabled with it. To disable a Parent Node and all its descendants, use an `itemDisabled`
  function that reads the ancestors of the Item.

**A Tree without `v-model` has no selection.** It is navigable and expandable, and no row has
`aria-selected`. Use it to browse a hierarchy. The Tree detects `v-model` by its binding, so
`:model-value` or `@update:model-value` alone also turns selection on.

### Selection Behavior

`selectionBehavior` sets how a plain click changes the selection. It applies to a single Tree
and to a multiple Tree.

| Gesture | `toggle` (default) | `replace` |
| --- | --- | --- |
| Click | Toggles one Node. | Selects only this Node. |
| Ctrl+click | Same as a click. | Toggles one Node and keeps the others. |
| Shift+click | Every Node of the Range takes the new state of the clicked Node. | Replaces the selection with the Range. |
| Ctrl+Shift+click | Same as Shift+click. | Adds the Range to the selection. |
| Arrow keys | Move focus only. | Move focus, and select only the Focused Node. |

On macOS, ⌘ replaces Ctrl. In a single Tree, Ctrl and Shift do nothing extra. A single Tree
under `toggle` never clears its model on a click.

A **Range** is the Visible Nodes from the **Anchor Node** to the clicked or Focused Node. A
Node inside a collapsed Parent Node is never in a Range, and a Node that cannot be selected
keeps its state. A Range without a Node that can be selected changes nothing.

A gesture without Shift that changes the selection sets the Anchor Node: a click, Enter,
Space, or `toggleSelected`. Under `replace`, a key that moves the selection sets it too. Under
`toggle`, a key that only moves focus does not. Shift never moves it. Without an Anchor Node,
the Focused Node before the gesture is the Anchor Node. Without either, a Shift gesture works
as the same gesture without Shift. A change of `v-model` from outside, such as a "Clear" button,
removes the Anchor Node.

Use `replace` for a master–detail layout, where the detail follows the arrow keys. It writes
`v-model` on each arrow key.

### Checkboxes

`checkboxes` shows a checkbox on each row. The checkbox is a view of the selection and not a
second state: a checked box is a Selected Node. See
[ADR-0018](../../../../docs/adr/0018-tree-checkbox-is-a-view-of-the-selection.md).

```vue
<script setup lang="ts">
import Tree from '~/components/base/tree/Tree.vue'

const items = [{ id: 'src', label: 'src', children: [{ id: 'main', label: 'main.ts' }] }]
const selected = ref<string[]>([])
</script>

<template>
  <Tree v-model="selected" :items="items" item-value="id" multiple checkboxes aria-label="Files" />
</template>
```

- It requires `multiple`, `selectionBehavior: 'toggle'` and `v-model`. Otherwise the Tree shows
  no checkbox, and warns in development.
- A click on the checkbox selects as a click on the row does, but never expands.
- A Node without a selection state has an empty checkbox column. A disabled Node has a disabled
  checkbox.
- A checked Parent Node does not check its children, unless the Tree has `cascade`. See
  [Cascade](#cascade).
- The `item-checkbox` slot replaces the built-in checkbox, for a different design. Render a
  picture only: the slot is inside an `aria-hidden` element, and the row must keep focus. Give
  a native input `tabindex="-1"` and `pointer-events: none`, as the built-in checkbox has. Do
  not put a button or a focusable element in it.

### Cascade

`cascade` makes a selection change on a Parent Node apply to the Nodes below it, and a Parent
Node shows the state of the Nodes below it. A Parent Node with only some of them selected is a
Partly Selected Node, and its checkbox is indeterminate. See
[ADR-0019](../../../../docs/adr/0019-tree-cascade-derives-partly-selected-nodes.md).

```vue
<script setup lang="ts">
import Tree from '~/components/base/tree/Tree.vue'

const items = [{ id: 'src', label: 'src', children: [{ id: 'main', label: 'main.ts' }, { id: 'app', label: 'app.vue' }] }]
const selected = ref<string[]>(['main'])
</script>

<template>
  <Tree v-model="selected" :items="items" item-value="id" multiple checkboxes cascade aria-label="Files" />
</template>
```

- It requires `multiple`, `selectionBehavior: 'toggle'` and `v-model`, as `checkboxes` does.
  It does not require `checkboxes`.
- Every gesture cascades: a click, Enter and Space, the checkbox, `toggleSelected` and a Range.
  A Partly Selected Node becomes selected on a click.
- A Parent Node is selected when every enabled leaf below it is selected. An empty Parent Node,
  and a Parent Node with only disabled leaves below it, count as leaves: their own Value in
  `v-model` carries their state.
- A disabled leaf keeps its state. It does not stop its parent from being selected, and when it
  is selected, its parent is at least partly selected. A disabled Parent Node does not stop a
  Cascade to the Nodes below it, from a click on its ancestor or from a Range.
- `selectParents` chooses what `v-model` holds. With `true`, it holds every selected Node,
  Parent Nodes too. With `false`, it holds the leaves only. A Parent Node shows its state in
  both.
- A Parent Node in `v-model` counts as every enabled leaf below it, so `['src']` selects the
  whole Parent Node. The Tree does not rewrite `v-model` until the next gesture. Then it writes the
  selected Nodes in tree order.
- A Value that matches no Node in `items` stays in `v-model`, after the others. A filtered
  `items` does not clear it.

### Clicks and Enter

A plain click on a Parent Node row also expands or collapses it. `:expand-on-click="false"`
turns this off. These clicks never expand, whatever the prop says:

- A click with Ctrl or Shift.
- A click on the checkbox.

A click on a Node that cannot be selected always expands or collapses it. Otherwise the click
does nothing.

`activate` fires for a plain click on a row and for `Enter`, so an action works with the pointer and
the keyboard. It fires before the Tree acts. Call `event.preventDefault()` in the handler to cancel
the default:

```vue
<script setup lang="ts">
import type { TreeActivatePayload } from '~/components/base/tree/Tree.vue'
import Tree from '~/components/base/tree/Tree.vue'

interface Page { id: string, label: string, url?: string }

const items: Page[] = [{ id: 'docs', label: 'Docs', url: '/docs' }]
const selected = ref<string | null>(null)

function onActivate({ node, event }: TreeActivatePayload<Page>) {
  if (!node.item.url) return
  // Navigates instead of selecting.
  event.preventDefault()
  navigateTo(node.item.url)
}
</script>

<template>
  <Tree v-model="selected" :items="items" item-value="id" aria-label="Pages" @activate="onActivate" />
</template>
```

| Gesture | `activate` | Default |
| --- | --- | --- |
| Click on a row | Yes | Selects the Node, and toggles it as `expandOnClick` says. |
| `Enter` | Yes | Selects the Node. Toggles a Parent Node that cannot be selected. |
| `Space` | No | As `Enter`. |
| Click on the checkbox | No | Selects the Node. |
| Click or `Enter` with Ctrl or Shift | No | Changes the selection. Toggles a Parent Node that cannot be selected. |
| Any gesture on a disabled Node | No | Toggles a Parent Node. |

A Tree without `v-model` emits `activate` too. A click that a control in the row canceled does not
reach the Tree: a `NuxtLink` cancels its own click, so the row does not act as well.

`expanderClick` fires for a click on the Expander, and `event.preventDefault()` cancels the
expansion.

## Moves

With `draggable`, the user moves Nodes with the pointer and the keyboard. The Tree emits `move`
and never changes `items`: change them in the handler. `moveTreeItems` does it for Items that
hold their children in an array. See
[ADR-0021](../../../../docs/adr/0021-tree-reports-a-move-and-the-consumer-changes-the-items.md).

```vue
<script setup lang="ts">
import Tree, { moveTreeItems } from '~/components/base/tree/Tree.vue'

const items = ref([
  { id: 'docs', label: 'Docs', children: [{ id: 'intro', label: 'Intro.md' }] },
  { id: 'readme', label: 'README.md' },
])
</script>

<template>
  <Tree :items="items" item-value="id" draggable aria-label="Files" @move="event => moveTreeItems(items, event)" />
</template>
```

- **Moved Nodes.** A drag of a Selected Node moves every Selected Node that can move, without
  the Nodes below another one, because they go with it. A drag of any other Node moves that
  Node only, and the selection does not change.
- **Drop Targets.** A Parent Node row splits into before, on and after: 25%, 50% and 25% of its
  height. Any other row splits in half. "On" puts the Nodes after the last child. Below the last
  child of a Parent Node, the inline position of the pointer picks the level: move the pointer
  left of the row to drop after the parent. Below the last row, a drop goes after the last root
  Node.
- **Refused Drop Targets.** A Moved Node, a Node below one, "on" a Leaf Node and "on" an
  Unloaded Parent Node. `canDrop` refuses more. A disabled Node can move and takes drops:
  `itemDisabled` is about selection only. Use `itemDraggable` and `canDrop` to lock a Node.
- **Hover.** The pointer on the middle of a collapsed Parent Node row expands it after 800 ms,
  unless `canDrop` refuses "on" that Node. An Unloaded Parent Node then loads, and takes "on"
  when its children arrive.
- **After a drop.** "On" expands the Parent Node. Focus moves to the first Moved Node. A drop
  that changes no place emits nothing. The model does not change.

The `move` payload:

| Field | Type | Meaning |
| --- | --- | --- |
| `nodes` | `TreeNode<I>[]` | The Moved Nodes, in tree order. |
| `target` | `{ node, position }` | The Drop Target. `position` is `'before'`, `'after'` or `'on'`. |
| `parent` | `TreeNode<I> \| null` | The new parent. `null` for the root. |
| `index` | `number` | The index in the children of `parent`, counted after the Moved Nodes are removed. |

`node.parent` of a Moved Node stays the parent from before the Move, also after you change `items`.

For Items with another shape, such as flat rows with a `parentId`, write the handler from
`parent` and `index`. With `itemChildren` as a function, give `moveTreeItems` its third argument,
which returns the children array of an Item.

Under `cascade` with `selectParents`, a Node moved into a Parent Node that the model holds shows
as selected: a Parent Node in the model counts as every enabled leaf below it.

### A Move without a drag

Some users cannot drag and have no keyboard, so give them another way to move a Node, such as a menu
in the row. `moveNodes` does what a drop does: it uses the same rules, emits the same `move` event,
announces the result and focuses the first Moved Node.

```vue
<script setup lang="ts">
import type { TreeExposed } from '~/components/base/tree/Tree.vue'
import type { TreeNode } from '~/components/base/tree/useTree'
import Tree, { moveTreeItems } from '~/components/base/tree/Tree.vue'

interface Entry { id: string, label: string, children?: Entry[] }

const items = ref<Entry[]>([
  { id: 'archive', label: 'Archive', children: [] },
  { id: 'readme', label: 'README.md' },
])
const tree = useTemplateRef<TreeExposed>('tree')

function archive(node: TreeNode<Entry>) {
  tree.value?.moveNodes([node.key], { key: 'archive', position: 'on' })
}
</script>

<template>
  <Tree ref="tree" :items="items" item-key="id" draggable aria-label="Files" @move="event => moveTreeItems(items, event)">
    <template #item-trailing="{ node, focused }">
      <button
        v-if="node.key !== 'archive'"
        type="button"
        :tabindex="focused ? 0 : -1"
        :aria-label="`Archive ${node.label}`"
        @click.stop="archive(node)"
      >
        <Icon name="ph:archive" />
      </button>
    </template>
  </Tree>
</template>
```

`moveNodes` requires `draggable`. It moves all the Nodes or none, and returns `false` when it moves
nothing: a rule refuses one of the Nodes or the target, or the user runs a Move now. A "Move up" menu is
in `pages/playground/tree.vue`.

- **Give all the Keys in one call.** When the handler replaces the `items` array, the Tree gets the new
  array at the next render. A second call before that returns `false`, and the Tree warns in
  development. Wait for `nextTick()` between two calls.
- **Change `items` in the handler.** The Tree then reveals the first Moved Node. A page that saves the
  Move first can put the Node in a collapsed Parent Node later: call `reveal` after that change.

## Search

`searchQuery` shows only the Matching Nodes and their ancestors. The Tree has no search field:
render one outside it.

```vue
<script setup lang="ts">
import type { TreeExposed } from '~/components/base/tree/Tree.vue'
import Tree from '~/components/base/tree/Tree.vue'

const files = [{ id: 'src', label: 'src', children: [{ id: 'src/main.ts', label: 'main.ts' }] }]
const query = ref('')
const tree = useTemplateRef<TreeExposed>('tree')
</script>

<template>
  <input v-model="query" type="search" aria-label="Search files" aria-controls="files">
  <Tree
    id="files"
    ref="tree"
    :items="files"
    item-value="id"
    :search-query="query"
    aria-label="Files"
  >
    <template #empty="{ query: text }">
      No file matches “{{ text }}”.
    </template>
  </Tree>
  <p role="status" class="sr-only">
    {{ query.trim() ? `${tree?.matchCount ?? 0} matching nodes` : '' }}
  </p>
</template>
```

- **Matching.** The Tree trims the Search Query, and a blank one shows every Node. By default, a
  Node matches when its Label contains the Search Query, ignoring case, accents and the kana script. `filterFn(item, query)`
  replaces this rule. Define it in `<script setup>`: a new function searches again.
- **Only loaded Nodes match.** The Tree does not call `loadChildren` to search. For a server
  search, change `items` and leave `searchQuery` empty.
- **Expansion.** Every ancestor of a Matching Node starts Expanded. The user can collapse and
  expand Nodes during the search, but `expanded` does not change. The Tree discards these
  changes when the Search Query changes, and shows the user's own expansion again when it is
  blank. A load that fails during the search also removes its Node from `expanded`, so that the
  end of the search does not load it again.
- **A Matching Node with no Matching Node below it** starts collapsed. When it expands, it shows
  all its children, so that the user can look inside a matching Parent Node.
- **Selection.** A Selected Node that the search hides stays selected. A Cascade on a Parent
  Node also reaches the Nodes below it that the search hides. Keyboard navigation, Typeahead and
  a Range use only the Visible Nodes.
- **No Move.** During a search, no row is draggable and `Ctrl+X` does nothing, because a Drop
  Position can be next to a hidden Node. A search that starts during a keyboard Move cancels it.
- **Focus and scroll.** When the search hides the Focused Node, focus moves to its nearest
  ancestor that is a Visible Node, else to the first Visible Node. A new Search Query scrolls the
  Tree to the top.
- **No Matching Nodes.** With no Visible Nodes, the Tree renders the `empty` slot, and the root
  takes `tabindex="0"`, so that Tab still reaches the Tree and its message. An empty `items`
  without a search does the same.
- **Count.** The Tree does not announce the count. The exposed `matchCount` is the number of
  Matching Nodes. Announce it in a polite live region, as above.
- **Highlight.** A row that the search shows only because a Matching Node is below it has
  `[data-context-node]` and a muted label. The Tree does not mark the matched text, because a
  `filterFn` can match on something other than the Label. Use the `matched` slot prop and the
  `item-label` slot. `pages/playground/tree.vue` has an example.

## Virtual mode

`virtual` renders only the rows in view, and a few on each side. Use it for a Tree with
thousands of Visible Nodes. Only what is in the document changes: keyboard navigation,
Typeahead, selection and Moves see every Visible Node.

```vue
<Tree
  v-model:expanded="expanded"
  :items="files"
  item-value="id"
  virtual
  aria-label="Files"
  class="h-96"
/>
```

- **Give the Tree a height.** The Tree scrolls, and it renders the rows that fit in its height.
- **Every row has one height.** It is 28px, the height of a one-line row. For taller rows, such
  as a custom `item` slot with two lines, pass `:virtual="{ rowHeight: 44 }"`. A row cannot be
  taller than `rowHeight`.
- **Four rows render outside the view on each side.** If a fast drag of the scrollbar shows a
  gap, pass more: `:virtual="{ overscan: 10 }"`.
- **The rows are flat.** There is no `role="group"` element and no expand animation. The
  indentation and the guide lines come from the level of each Node. Long Labels truncate.
- **The padding of the Tree is ignored.** Put padding on a wrapper.
- **The row of the Focused Node stays in the document** when it scrolls out of view, so focus
  stays on it. A key that focuses a row that is not rendered, such as End, first scrolls to it.

For a large `items`, keep it in a `shallowRef`, so that Vue does not make a proxy for each Item.
A change inside a `shallowRef` does not render: replace the root array after the change, for
example after `moveTreeItems`. Every rendered row then re-renders, which costs little here because
only the rows in view are rendered.

## Props

| Prop | Type | Default | What it does |
| --- | --- | --- | --- |
| `items` | `I[]` | `[]` | The root Items. |
| `itemChildren` | `keyof I \| (item) => I[] \| null \| undefined` | `'children'` | See [Items and Nodes](#items-and-nodes). |
| `itemLabel` | `keyof I \| (item) => string` | `'label'` | See [Items and Nodes](#items-and-nodes). |
| `itemValue` | `keyof I \| (item) => V` | the whole Item | What `v-model` holds. See [Gotchas](#gotchas). |
| `itemKey` | `keyof I \| (item) => Key` | `itemValue` | Identity. See [Items and Nodes](#items-and-nodes). |
| `itemDisabled` | `keyof I \| (item) => boolean` | — | The Node cannot be selected and emits no `activate`. See [Selection](#selection). |
| `itemHasChildren` | `keyof I \| (item) => boolean` | — | Marks an Unloaded Parent Node. See [Children on demand](#children-on-demand). |
| `loadChildren` | `(node, { signal }) => Promise<void>` | — | Loads the children of an Unloaded Parent Node. See [Children on demand](#children-on-demand). |
| `multiple` | `boolean` | `false` | Several Nodes can be selected, and `v-model` becomes an array. |
| `selectParents` | `boolean` | `true` | Parent Nodes can be selected. |
| `selectionBehavior` | `'toggle' \| 'replace'` | `'toggle'` | How a plain click changes the selection. See [Selection Behavior](#selection-behavior). |
| `expandOnClick` | `boolean` | `true` | A plain click on a Parent Node row also expands or collapses it. See [Clicks and Enter](#clicks-and-enter). |
| `checkboxes` | `boolean` | `false` | Shows a checkbox on each row. See [Checkboxes](#checkboxes). |
| `cascade` | `boolean` | `false` | A selection change on a Parent Node applies to the Nodes below it. See [Cascade](#cascade). |
| `draggable` | `boolean` | `false` | The user can move Nodes. See [Moves](#moves). |
| `itemDraggable` | `keyof I \| (item) => boolean` | `true` | The Node can move. See [Moves](#moves). |
| `canDrop` | `(nodes, target) => boolean` | — | Return `false` to refuse a Drop Target. The Tree calls it many times, also for each Drop Target that an arrow key passes, so keep it fast. `parentOf(target)` gives the new parent. |
| `moveMessages` | `Partial<TreeMoveMessages<I>>` | In the language of the app | Replaces the texts of a Move: the hint, the live region, and the drag image of several Nodes. The defaults are in `i18n/locales`, under `tree`. |
| `virtual` | `boolean \| { rowHeight?: number, overscan?: number }` | `false` | Renders only the rows in view. See [Virtual mode](#virtual-mode). |
| `searchQuery` | `string` | — | Shows only the Matching Nodes and their ancestors. See [Search](#search). |
| `filterFn` | `(item, query) => boolean` | Label contains, ignoring case, accents and the kana script | Matches an Item against the trimmed Search Query. See [Search](#search). |
| `disabled` | `boolean` | `false` | Removes the Tree from the tab order and ignores every interaction. |
| `modelValue` | `V \| null`, or `V[]` with `multiple` | — | The selection. See [Selection](#selection). |
| `expanded` | `Key[]` | `[]` | The Keys of the Expanded Parent Nodes. |

## Events

| Event | Payload | When |
| --- | --- | --- |
| `update:modelValue` | `V \| null`, or `V[]` with `multiple` | The selection changes. |
| `update:expanded` | `Key[]` | A Parent Node expands or collapses. |
| `activate` | `{ node, event }` | A plain click on a row or `Enter`, before the Tree acts. `event.preventDefault()` cancels the selection and the expansion. See [Clicks and Enter](#clicks-and-enter). |
| `expanderClick` | `{ node, event }` | The Expander is clicked, before the Tree acts. `event.preventDefault()` cancels the expansion. |
| `move` | `{ nodes, target, parent, index }` | A drop or `moveNodes` changes the place of the Moved Nodes. Change `items` in the handler. See [Moves](#moves). |

## Slots

Every row slot receives the same props:

| Prop | Type | Meaning |
| --- | --- | --- |
| `item` | `I` | The Item. |
| `node` | `TreeNode<I>` | The Node: `key`, `value`, `label`, `level`, `parent`, `children`. |
| `level` | `number` | 1 for a root Node. |
| `expanded` | `boolean` | The Node is an Expanded Parent Node. |
| `selected` | `boolean` | The Node is a Selected Node. Under `cascade`, a Parent Node is selected when every enabled leaf below it is. |
| `partlySelected` | `boolean` | The Node is a Partly Selected Node. Always `false` without `cascade`. |
| `focused` | `boolean` | The row, or a control in it, has DOM focus. |
| `disabled` | `boolean` | The Node or the Tree is disabled. |
| `loading` | `boolean` | `loadChildren` runs for the Node. |
| `loadFailed` | `boolean` | The last load of the Node failed. The next load of the Node clears it. |
| `moving` | `boolean` | The Node is one of the Moved Nodes. |
| `dropPosition` | `'before' \| 'after' \| 'on' \| null` | The Drop Position when the Drop Target is on this Node. |
| `matched` | `boolean` | The Node is a Matching Node. Always `false` without a search. |
| `toggleExpanded` | `() => void` | Expands or collapses the Node. |
| `toggleSelected` | `() => void` | Adds or removes this one Node and keeps the others, under both Selection Behaviors. Under `cascade`, also the Nodes below it. Sets the Anchor Node. |

Use the two actions from custom content in a row, such as a pin button. See
[Controls in a row](#controls-in-a-row).

| Slot | Content |
| --- | --- |
| `item` | The row after the Expander and the checkbox. It replaces the three slots below. |
| `item-checkbox` | Replaces the built-in checkbox. Only rows that show a checkbox render it. |
| `item-leading` | Before the label, for example an icon. Empty by default. |
| `item-label` | The label. Defaults to the Label. |
| `item-trailing` | At the end of the row, for example a count. |
| `empty` | Shown when there are no Visible Nodes. It receives `{ query }`, the trimmed Search Query. See [Search](#search). |

The Expander is not part of any slot, so a custom row keeps its expand affordance.

```vue
<script setup lang="ts">
import Tree from '~/components/base/tree/Tree.vue'

const items = [{ path: 'src', name: 'src', children: [{ path: 'src/main.ts', name: 'main.ts' }] }]
</script>

<template>
  <Tree :items="items" item-key="path" item-label="name" aria-label="Files">
    <template #item-leading="{ item, expanded }">
      <Icon :name="item.children ? (expanded ? 'ph:folder-open' : 'ph:folder') : 'ph:file'" />
    </template>
  </Tree>
</template>
```

A worked file explorer, a `multiple` Tree and a Tree without selection are in
`pages/playground/tree.vue`.

### Controls in a row

A row can hold a button, a link or a rename field. Its keys then belong to the control, and the
Tree keeps only the ones that the control does not use:

| Focus is on | The control gets | The Tree gets |
| --- | --- | --- |
| A text field, a `select`, a radio button, a range slider or an editable element | Every key | Nothing |
| Any other control, such as a button or a checkbox | `Enter`, `Space` and the characters | The arrow keys, `Home` and `End` |

```vue
<script setup lang="ts">
import Tree from '~/components/base/tree/Tree.vue'

const items = [{ id: 'src', label: 'src' }, { id: 'readme', label: 'README.md' }]
const pinned = ref<Key[]>([])
</script>

<template>
  <Tree :items="items" item-key="id" aria-label="Files">
    <template #item-trailing="{ node, focused }">
      <button
        type="button"
        :tabindex="focused ? 0 : -1"
        :aria-label="`Pin ${node.label}`"
        @click.stop="pinned.push(node.key)"
      >
        <Icon name="ph:push-pin" />
      </button>
    </template>
  </Tree>
</template>
```

- **Stop the click** in your handler, or the row receives it too and selects the Node.
- **Set `:tabindex="focused ? 0 : -1"`.** Tab then goes from the row to its own controls, and next
  out of the Tree. Without it, every button of every row is a tab stop.
- **Name the control after its Node.** A list of ten buttons with the name "Pin" does not tell a
  screen reader user which is which.
- **The name of a control is also in the name of its row.** A screen reader reads the row as
  "README.md Pin README.md". A test that finds a row by its exact name must include it.
- **A control can use an arrow key itself.** Call `event.preventDefault()` in its `keydown`
  handler, and the Tree ignores the key.

## Exposed

A template ref gives these members. A generic component has no useful instance type, so give
`useTemplateRef` the type `TreeExposed`, which `Tree.vue` exports.

| Member | Type | What it does |
| --- | --- | --- |
| `matchCount` | `number` | The number of Matching Nodes. 0 without a search. |
| `focus` | `(key?: Key) => void` | Focuses the row of the Node, or of its nearest ancestor that is a Visible Node. Without a Key, focuses the row that Tab enters. |
| `reveal` | `(key: Key, options?: { focus?: boolean }) => Promise<boolean>` | Expands the ancestors of the Node, scrolls to it and focuses it. `{ focus: false }` leaves focus where it is. |
| `expandAll` | `() => void` | Expands every Parent Node, except the Unloaded Parent Nodes. |
| `collapseAll` | `() => void` | Collapses every Parent Node. |
| `moveNodes` | `(keys: Key[], target: { key: Key, position: 'before' \| 'after' \| 'on' }) => boolean` | Moves the Nodes as a drop does. Returns `false` when nothing moves. See [A Move without a drag](#a-move-without-a-drag). |

```vue
<script setup lang="ts">
import type { TreeExposed } from '~/components/base/tree/Tree.vue'
import Tree from '~/components/base/tree/Tree.vue'

const items = [{ id: 'src', label: 'src', children: [{ id: 'main', label: 'main.ts' }] }]
const tree = useTemplateRef<TreeExposed>('tree')
</script>

<template>
  <button type="button" @click="tree?.reveal('main')">
    Show main.ts
  </button>
  <button type="button" @click="tree?.expandAll()">
    Expand all
  </button>
  <Tree ref="tree" :items="items" item-key="id" aria-label="Files" />
</template>
```

- **`reveal` resolves to `false`** when the Tree cannot reveal the Node: it is not loaded, a search hides
  it, or the page does not accept the change of `expanded` by the next render. When the promise resolves to `true`, the row is in
  the document, in virtual mode too.
- **`reveal`, `expandAll` and `collapseAll` write `expanded`,** as a click does. During a search, they
  change only the expansion of the search.
- **In a disabled Tree,** `focus` and `moveNodes` do nothing, and `reveal` does not move focus.

## Keyboard

The keys act on the Focused Node and move over the Visible Nodes: the Nodes whose ancestors
are all Expanded.

| Key | Action |
| --- | --- |
| `ArrowDown` / `ArrowUp` | Moves to the next or previous Visible Node. Stops at the ends. |
| `ArrowRight` | On a collapsed Parent Node, expands it. On an Expanded one, moves to its first child. |
| `ArrowLeft` | On an Expanded Parent Node, collapses it. Otherwise moves to the parent. |
| `Home` / `End` | Moves to the first or last Visible Node. |
| `Enter` | Emits `activate`, then selects the Node. On a Node that cannot be selected, toggles a Parent Node. |
| `Space` | As `Enter`, without `activate`. |
| `*` | Expands the Focused Node and every Parent Node among its siblings, except the Unloaded Parent Nodes. |
| Printable characters | Typeahead: moves to the next Visible Node whose Label starts with the typed text, ignoring case, accents and the kana script. Inside a Typeahead buffer, Space is part of the typed text and does not select. |

In a right-to-left Tree (`direction: rtl`), `ArrowLeft` and `ArrowRight` swap, during a Move
too: the key that points to the end of the line expands, as the indentation does.

Disabled Nodes are not skipped. `PageUp` and `PageDown` are not Tree keys. The browser uses
them to scroll the nearest element that scrolls: the virtual Tree itself, or else the page. They
do not move focus.

In a multiple Tree, these keys also change the selection:

| Key | `toggle` (default) | `replace` |
| --- | --- | --- |
| `Shift+Space` | Every Node of the Range takes the new state of the Focused Node. | Replaces the selection with the Range. |
| `Ctrl+Space` / `Ctrl+Enter` | Toggles the Focused Node. | Toggles the Focused Node. |
| `Shift+ArrowDown` / `Shift+ArrowUp` | Moves focus and selects the new Focused Node. When the last gesture left the Anchor Node not selected, it clears the new Focused Node instead. A move back does not undo this. | Moves focus, and replaces the selection with the Range. |
| `Ctrl+ArrowDown` / `Ctrl+ArrowUp` | Moves focus only. | Moves focus only. |
| `Shift+Home` / `Shift+End` | As `Shift+ArrowUp` or `Shift+ArrowDown`, to the first or last Visible Node. | Replaces the selection with the Range to the first or last Visible Node. |

Under `replace`, Ctrl with Shift adds the Range to the selection instead of replacing it, as
`Ctrl+Shift+click` does. This holds for `Ctrl+Shift+Space`, the arrow keys, `Home` and `End`.
Under `toggle`, Ctrl with Shift is the same as Shift.

A held `Enter` or `Space` counts one time. With a modifier, Enter does what Space does. On macOS, ⌘ replaces Ctrl, and macOS
keeps `⌘+Space` for Spotlight, so the page never receives it. Use `⌘+Enter` to toggle one
Node there.

Under `replace`, every other key that moves focus also selects the Focused Node. A Node that
cannot be selected takes focus only, and the selection stays. There is no `Ctrl+A`.

With `draggable`, `Ctrl+X` (`⌘X` on macOS) starts a keyboard Move. The Move starts with the
Nodes at their own place, so `Enter` right away changes nothing. Focus stays on the Focused Node,
and the keys choose a Drop Target:

| Key | Action during a Move |
| --- | --- |
| `ArrowDown` / `ArrowUp` | The next or previous Drop Target: before, on and after each Visible Node, and after each ancestor below a last child. The keys skip a refused Drop Target, and one that leaves every Moved Node at its place. |
| `ArrowRight` / `ArrowLeft` | On an "on" target, expands or collapses that Parent Node. `ArrowLeft` does not collapse a Parent Node above a Moved Node. |
| `Enter` / `Ctrl+V` | Drops. |
| `Escape` | Cancels. |
| `Tab`, or focus on a control in a row or outside the Tree | Cancels, and Tab moves focus as usual. |

Every other key does nothing during a Move. A live region announces the start, each Drop Target
and the result. `Escape` does not reach a Popover or a dialog around the Tree during a Move.

## Accessibility

- The root is `role="tree"`, each row is `role="treeitem"`, and each child list is
  `role="group"`. A virtual Tree has no `group`. The row carries `aria-level`,
  `aria-posinset`, `aria-setsize`, `aria-expanded` on a Parent Node, `aria-disabled` on a
  disabled Node, and `aria-busy` while the children of the Node load. During a search,
  `aria-posinset` and `aria-setsize` count only the siblings that the search shows.
- `aria-selected` is on every Leaf Node, and on every Parent Node unless `selectParents` is
  `false`. A disabled Node has it too, as `false`. No Node of a Tree without `v-model` has it.
  `aria-multiselectable` is on the root under `multiple`.
- Under `cascade`, every row has `aria-checked` and none has `aria-selected`, because only
  `aria-checked` has `mixed` for a Partly Selected Node. Every Parent Node has it, whatever
  `selectParents` says. A screen reader then announces "checked" and not "selected".
- **Focus.** The Tree roves real DOM focus. It is one tab stop. Tab enters at the Selected Node.
  Without one, Tab enters at the Node that had focus last, and the first time at the first Visible
  Node. When the Node is hidden, its nearest ancestor that is a Visible Node takes its place. In
  `multiple`, the first Selected Node in tree order counts. A Selected Node without `aria-selected`
  does not count. Under `cascade`, a Partly Selected Node does not count.
- When the Focused Node stops being visible (its parent collapses, its Item leaves `items`, or
  a search hides it), focus moves to its nearest ancestor that is a Visible Node, else to the
  first Visible Node. With no Visible Node, focus moves to the root, which then has
  `tabindex="0"`. Focus does not go to `<body>`.
- **Virtual mode.** Only the rendered rows are in the document. `aria-level`, `aria-posinset`
  and `aria-setsize` still give the true place of each row, but the browse mode of a screen
  reader and the find in page of the browser see only the rendered rows.
- The Expander is `aria-hidden`. The keyboard and `aria-expanded` replace it.
- The checkbox is `aria-hidden` and takes no focus. `aria-selected` on the row carries its state,
  so a screen reader announces "selected" and not "checked".
- **Moves.** APG defines no keys for a Move in a tree. The Tree keeps one tab stop and uses
  `Ctrl+X`, then the arrow keys, as a file manager does. The live region announces each step.
- **Move hint.** While a Move can start, `aria-describedby` of the root names a hidden text with the
  key: "Press Ctrl+X to move an item". Your own `aria-describedby` stays, before it. A user who sees
  the page does not see the hint, so name the key beside the Tree too.
- **WCAG 2.5.7.** A drag needs an alternative with a single pointer, and the Tree cannot know where it
  belongs on the page. Offer one with `moveNodes`. See [A Move without a drag](#a-move-without-a-drag).
- **Live region.** A polite region after the root announces the steps of a keyboard Move, the result of
  `moveNodes`, the loads that still run after 500 ms, and the loads that failed. Its texts are in the language of the app.
  A row whose load failed also has a hidden text, because its warning icon is `aria-hidden`.

## Styling

The styles are in `assets/css/components/tree.css`. The expand animation and the turn of the
Expander stop under `prefers-reduced-motion: reduce`.

| Hook | Element |
| --- | --- |
| `data-slot="tree"` | The root. It has `[data-virtual]` in [Virtual mode](#virtual-mode). |
| `data-slot="tree-row"` | A row. Style its state with `[aria-selected="true"]` and `[aria-disabled="true"]`: unselected rows have `aria-selected="false"`, so `[aria-selected]` alone matches them too. Under `cascade`, use `[aria-checked="true"]` and `[aria-checked="mixed"]`. |
| `data-slot="tree-expander"` | The Expander, at the start of a row. |
| `data-slot="tree-checkbox"` | The checkbox column, with `checkboxes`. |
| `data-slot="tree-label"` | The label in the default row. Not present under a custom `item` slot. |
| `data-slot="tree-group"` | A child list with its guide line. |
| `[data-moving]` on a row | A Moved Node, during a Move. Its `li` dims, with the Nodes below it. In a virtual Tree, each `li` at or below a Moved Node has `[data-dimmed]`. |
| `[data-drop-position]` on a row | `before`, `after` or `on`, on the row of the Drop Target. The Tree draws the line for before and after, and an outline for on. |
| `[data-load-failed]` on a row | The last load of the Node failed. The next load of the Node clears it. `.tree-expander-failed` is its warning icon. |
| `[data-context-node]` on a row | The row of a Context Node: a search shows it only because a Matching Node is below it. Its label is muted. |
| `data-slot="tree-empty"` | The `empty` slot, inside the root. |
| `data-slot="tree-move-hint"` | The hidden text that names the key of a Move, after the root. |
| `data-slot="tree-status"` | The live region, after the root. |
| `.tree-drop-line` | The line of a before or after Drop Target in a virtual Tree. |
| `.tree-drag-chip` | The drag image of several Moved Nodes. |

`class` and other attributes go on the root.

## Gotchas

- **Omitting `itemValue` requires `itemKey`.** Without it the whole Item becomes the Key, Nodes
  cannot be matched by identity, and a Value restored from JSON does not resolve.
- **The Tree renders every Visible Node** unless `virtual` is set. A Tree with thousands of
  Expanded Nodes then renders thousands of rows. See [Virtual mode](#virtual-mode).
- **Keep the Items in a `ref`, and change them in place.** A change then re-renders only the rows
  that it touches: a new child re-renders its siblings, its parent and the ancestors above. A row whose
  slot reads `node.parent` re-renders after every change. For a large virtual Tree, a `shallowRef` is
  better: see [Virtual mode](#virtual-mode).
- **The Tree cannot see a change inside an Item that is not reactive,** such as one in a `shallowRef`. So
  a new `items` array of such Items re-renders every row, and so do new Items, such as
  `:items="buildTree()"` in the template. A key press or a selection still re-renders only the rows it
  changes.
- **Replace a `Date` or a `markRaw` object in an Item, and do not change it in place.** Vue does not track
  a change inside such an object, also in a `ref`, so a slot that reads it keeps the old value.
- **Define function accessors outside the template.** An inline `:item-label="(i) => i.name"`
  is a new function on each render of the parent. The Tree then reads every Item again, and
  re-renders every row when the Items are not reactive. Define the function in `<script setup>` and
  pass it by name.
- **A copy of a Node has no `parent`.** `{ ...node }` copies only own properties, and `parent` is not one.
- **The Tree does not change `items` on a drop.** Without a `move` handler, a drop changes
  nothing. Bind a reactive `items`, so that the change in the handler renders.
- **A Move stays inside one Tree.** A drag from another Tree, a `DragList` or the desktop is
  not a Move.
