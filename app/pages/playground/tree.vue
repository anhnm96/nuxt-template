<script setup lang="ts">
import type { TreeDropTarget, TreeExposed, TreeMoveEvent } from '~/components/base/tree/Tree.vue'
import type { TreeNode } from '~/components/base/tree/useTree'
import Tree, { moveTreeItems, parentOf } from '~/components/base/tree/Tree.vue'

// --- File explorer -------------------------------------------------------------
// A picker of files only: `select-parents="false"` makes a click on a Parent Node only expand
// or collapse it.

interface FileEntry {
  name: string
  path: string
  children?: FileEntry[]
}

/** Folders first, then by name. A real explorer sorts like this. */
function sortEntries(entries: FileEntry[]): FileEntry[] {
  return entries
    .map(entry => entry.children ? { ...entry, children: sortEntries(entry.children) } : entry)
    .toSorted((a, b) => Number(!!b.children) - Number(!!a.children) || a.name.localeCompare(b.name))
}

const files = sortEntries([
  { name: 'app.vue', path: 'app.vue' },
  { name: 'package.json', path: 'package.json' },
  { name: 'nuxt.config.ts', path: 'nuxt.config.ts' },
  {
    name: 'pages',
    path: 'pages',
    children: [
      { name: 'index.vue', path: 'pages/index.vue' },
      { name: 'about.vue', path: 'pages/about.vue' },
      { name: 'blog', path: 'pages/blog', children: [{ name: '[slug].vue', path: 'pages/blog/[slug].vue' }] },
    ],
  },
  {
    name: 'composables',
    path: 'composables',
    children: [{ name: 'useCounter.ts', path: 'composables/useCounter.ts' }],
  },
  { name: 'public', path: 'public', children: [] },
  { name: 'helpers.mjs', path: 'helpers.mjs' },
])

const FILE_ICONS: { match: RegExp, icon: string }[] = [
  { match: /\.vue$/, icon: 'catppuccin:vue' },
  { match: /nuxt\.config\.\w+$/, icon: 'catppuccin:nuxt' },
  { match: /package\.json$/, icon: 'catppuccin:npm' },
  { match: /\.[mc]?tsx?$/, icon: 'catppuccin:typescript' },
  { match: /\.[mc]?jsx?$/, icon: 'catppuccin:javascript' },
]

function fileIcon(entry: FileEntry, expanded: boolean) {
  if (entry.children) return expanded ? 'catppuccin:folder-open' : 'catppuccin:folder'
  return FILE_ICONS.find(({ match }) => match.test(entry.name))?.icon ?? 'catppuccin:file'
}

const selectedPath = ref<string | null>('pages/blog/[slug].vue')
const filesExpanded = ref<Key[]>(['pages'])

// --- Multiple selection ----------------------------------------------------------
// Two Parent Nodes have the Label `2000s`; the Keys keep them apart. `Comedy` is disabled, and its
// child is not.

interface Category {
  id: string
  label: string
  children?: Category[]
  disabled?: boolean
}

const library: Category[] = [
  {
    id: 'movies',
    label: 'Movies',
    children: [
      {
        id: 'action',
        label: 'Action',
        children: [
          {
            id: 'action-2000s',
            label: '2000s',
            children: [
              { id: 'gladiator', label: 'Gladiator.mp4', disabled: true },
              { id: 'dark-knight', label: 'The-Dark-Knight.mp4' },
            ],
          },
          { id: 'action-2010s', label: '2010s', children: [] },
        ],
      },
      {
        id: 'comedy',
        label: 'Comedy',
        disabled: true,
        children: [{ id: 'comedy-2000s', label: '2000s', children: [{ id: 'superbad', label: 'Superbad.mp4' }] }],
      },
    ],
  },
  { id: 'music', label: 'Music', children: [{ id: 'rock', label: 'Rock', children: [] }] },
  { id: 'pictures', label: 'Pictures', children: [] },
  { id: 'passwords', label: 'passwords.txt' },
]

const selectedIds = ref<string[]>(['dark-knight'])

// --- Checkboxes and replace -------------------------------------------------------
// The same Items. Checkboxes need `toggle`; `replace` selects like a file explorer.

const checkedIds = ref<string[]>([])
const explorerIds = ref<string[]>([])
const lastActivated = ref('')

// --- Cascade ---------------------------------------------------------------------
// `action-2000s` in the model selects every enabled leaf below it. `Gladiator.mp4` is disabled
// and keeps its state, so `2000s` is still selected.

const cascadeIds = ref<string[]>(['action-2000s'])
const cascadeParents = ref(true)
const cascadeExpanded = ref<Key[]>(['movies', 'action', 'action-2000s'])

// --- Children on demand -----------------------------------------------------------
// Each Parent Node loads after a delay. `Offline` fails, and the next expansion loads again.
// `Empty` has no children.

interface RemoteFolder {
  id: string
  label: string
  hasChildren?: boolean
  children?: RemoteFolder[]
}

const remote = ref<RemoteFolder[]>([
  { id: 'docs', label: 'Documents', hasChildren: true },
  { id: 'offline', label: 'Offline share', hasChildren: true },
  { id: 'empty', label: 'Empty', hasChildren: true },
  { id: 'readme', label: 'README.md' },
])
const remoteSelected = ref<string[]>([])
const remoteError = ref('')

async function loadRemote(node: TreeNode<RemoteFolder>) {
  remoteError.value = ''
  await new Promise(resolve => setTimeout(resolve, 1000))
  if (node.key === 'offline') {
    remoteError.value = 'Offline share is not reachable.'
    throw new Error(remoteError.value)
  }
  node.item.children = node.key === 'empty'
    ? []
    : [
        { id: `${String(node.key)}/reports`, label: 'Reports', hasChildren: true },
        { id: `${String(node.key)}/notes.txt`, label: 'notes.txt' },
      ]
}

// --- Move -----------------------------------------------------------------------
// `draggable` with `moveTreeItems`. `LICENSE` cannot move, `Read-only` takes no Node, and
// `Archive` loads its children, so that a hover expands it and loads them.

interface ProjectEntry {
  id: string
  label: string
  children?: ProjectEntry[]
  hasChildren?: boolean
  locked?: boolean
}

const project = ref<ProjectEntry[]>([
  {
    id: 'src',
    label: 'src',
    children: [
      { id: 'src/components', label: 'components', children: [{ id: 'src/components/Button.vue', label: 'Button.vue' }] },
      { id: 'src/app.vue', label: 'app.vue' },
      { id: 'src/main.ts', label: 'main.ts' },
    ],
  },
  { id: 'docs', label: 'docs', children: [{ id: 'docs/guide.md', label: 'guide.md' }] },
  { id: 'readonly', label: 'Read-only', children: [{ id: 'readonly/brand.svg', label: 'brand.svg' }] },
  { id: 'archive', label: 'Archive', hasChildren: true },
  { id: 'LICENSE', label: 'LICENSE', locked: true },
  { id: 'README.md', label: 'README.md' },
])
const projectSelected = ref<string[]>([])
const projectExpanded = ref<Key[]>(['src'])
const lastMove = ref('')

function canMoveEntry(entry: ProjectEntry) {
  return !entry.locked
}

function canDropEntry(_nodes: TreeNode<ProjectEntry>[], target: TreeDropTarget<ProjectEntry>) {
  return parentOf(target)?.key !== 'readonly'
}

function onProjectMove(event: TreeMoveEvent<ProjectEntry>) {
  lastMove.value = `${event.nodes.map(node => node.label).join(', ')} → ${event.parent?.label ?? 'root'}, index ${event.index}`
  moveTreeItems(project.value, event)
}

const projectTree = useTemplateRef<TreeExposed>('projectTree')

/** The menu of a row does what a drag does, for a user who has no keyboard and cannot drag. */
function moveEntry(node: TreeNode<ProjectEntry>, step: 1 | -1) {
  const siblings = node.parent?.item.children ?? project.value
  const sibling = siblings[node.position - 1 + step]
  if (sibling) projectTree.value?.moveNodes([node.key], { key: sibling.id, position: step === 1 ? 'after' : 'before' })
}

async function loadArchive(node: TreeNode<ProjectEntry>) {
  await new Promise(resolve => setTimeout(resolve, 1000))
  node.item.children = [{ id: 'archive/old.txt', label: 'old.txt' }]
}

// --- Virtual mode ----------------------------------------------------------------
// 100 roots × 10 folders × 100 files: about 101,000 Nodes. A `shallowRef`, so that Vue does not
// make 101,000 proxies; a Move replaces the root array, so that the Tree builds its Nodes again.

interface BigEntry {
  id: string
  label: string
  children?: BigEntry[]
}

function buildBigTree(): BigEntry[] {
  return Array.from({ length: 100 }, (_, r) => ({
    id: `r${r}`,
    label: `Folder ${r}`,
    children: Array.from({ length: 10 }, (_, f) => ({
      id: `r${r}/f${f}`,
      label: `Folder ${r}.${f}`,
      children: Array.from({ length: 100 }, (_, n) => ({ id: `r${r}/f${f}/n${n}`, label: `File ${r}.${f}.${n}.txt` })),
    })),
  }))
}

const bigItems = shallowRef<BigEntry[]>([])
const bigExpanded = ref<Key[]>([])
const bigSelected = ref<string[]>([])
const bigTimings = ref<string[]>([])
const bigQuery = ref('')
const bigTree = useTemplateRef<TreeExposed>('bigTree')

/**
 * The Label in parts, so that the template marks each part that matches the query. The Tree
 * cannot mark it: a `filterFn` can match on something other than the Label.
 */
function highlight(label: string, matched: boolean) {
  const query = foldText(bigQuery.value.trim())
  if (!matched || !query) return [{ text: label, match: false }]
  const parts: { text: string, match: boolean }[] = []
  // `foldText` can change the length, so `places` maps an index into `folded` to one into `label`.
  let folded = ''
  const places: number[] = []
  let place = 0
  for (const char of label) {
    folded += foldText(char)
    while (places.length < folded.length) places.push(place)
    place += char.length
  }
  places.push(label.length)

  let start = 0
  let end = 0
  for (let at = folded.indexOf(query); at !== -1; at = folded.indexOf(query, end)) {
    end = at + query.length
    if (places[at]! > start) parts.push({ text: label.slice(start, places[at]), match: false })
    parts.push({ text: label.slice(places[at], places[end]), match: true })
    start = places[end]!
  }
  if (start < label.length) parts.push({ text: label.slice(start), match: false })
  return parts
}

/** The time from `run` to the next frame after the render, in milliseconds. */
async function measure(label: string, run: () => unknown) {
  const start = performance.now()
  await run()
  await nextTick()
  await new Promise(resolve => requestAnimationFrame(resolve))
  bigTimings.value = [...bigTimings.value, `${label}: ${Math.round(performance.now() - start)} ms`]
}

function onBigMove(event: TreeMoveEvent<BigEntry>) {
  moveTreeItems(bigItems.value, event)
  bigItems.value = [...bigItems.value]
}

onMounted(() => measure('build 101,000 Nodes', () => {
  bigItems.value = buildBigTree()
}))

// --- Navigation only, with derived totals -----------------------------------------
// No `v-model`: the Tree has no Selected Node and no `aria-selected`. Only a team without
// sub-teams has a `headcount`; a department shows the sum of its teams, so a Move updates
// the totals of both the old and the new parent.

interface Department {
  code: string
  name: string
  headcount?: number
  teams?: Department[]
}

const org = ref<Department[]>([
  {
    code: 'eng',
    name: 'Engineering',
    teams: [
      { code: 'eng-web', name: 'Web', headcount: 12 },
      { code: 'eng-platform', name: 'Platform', teams: [{ code: 'eng-sre', name: 'SRE', headcount: 6 }, { code: 'eng-infra', name: 'Infra', headcount: 12 }] },
      { code: 'eng-mobile', name: 'Mobile', headcount: 12 },
    ],
  },
  { code: 'design', name: 'Design', teams: [{ code: 'design-brand', name: 'Brand', headcount: 3 }, { code: 'design-product', name: 'Product', headcount: 5 }] },
  { code: 'support', name: 'Support', teams: [] },
  { code: 'sales', name: 'Sales', headcount: 15 },
])
const lastOrgMove = ref('')

function headcountOf(department: Department): number {
  return department.teams
    ? department.teams.reduce((sum, team) => sum + headcountOf(team), 0)
    : department.headcount ?? 0
}

const totalHeadcount = computed(() => org.value.reduce((sum, department) => sum + headcountOf(department), 0))

function onOrgMove(event: TreeMoveEvent<Department>) {
  lastOrgMove.value = `${event.nodes.map(node => node.label).join(', ')} → ${event.parent?.label ?? 'root'}, index ${event.index}`
  moveTreeItems(org.value, event, department => department.teams)
}
</script>

<template>
  <div class="grid gap-8 p-8 lg:grid-cols-3">
    <section class="flex flex-col gap-2">
      <h2 class="font-medium">
        File explorer — files only
      </h2>
      <Tree
        v-model="selectedPath"
        v-model:expanded="filesExpanded"
        :items="files"
        item-label="name"
        item-value="path"
        :select-parents="false"
        aria-label="Project files"
        class="w-64 rounded-md border border-elevated p-1"
      >
        <template #item-leading="{ item, expanded }">
          <Icon :name="fileIcon(item, expanded)" class="size-4 shrink-0" />
        </template>
      </Tree>
      <code class="text-xs">v-model: {{ selectedPath }}</code>
      <code class="text-xs">expanded: {{ filesExpanded }}</code>
    </section>

    <section class="flex flex-col gap-2">
      <h2 class="font-medium">
        Multiple, with disabled Nodes
      </h2>
      <Tree
        v-model="selectedIds"
        :items="library"
        item-value="id"
        item-disabled="disabled"
        multiple
        aria-label="Library"
        class="w-64 rounded-md border border-elevated p-1"
      />
      <code class="text-xs">v-model: {{ selectedIds }}</code>
    </section>

    <section class="flex flex-col gap-2">
      <h2 class="font-medium">
        Checkboxes
      </h2>
      <Tree
        v-model="checkedIds"
        :items="library"
        item-value="id"
        item-disabled="disabled"
        multiple
        checkboxes
        aria-label="Library with checkboxes"
        class="w-64 rounded-md border border-elevated p-1"
      />
      <code class="text-xs">v-model: {{ checkedIds }}</code>
    </section>

    <section class="flex flex-col gap-2">
      <h2 class="font-medium">
        Cascade
      </h2>
      <label class="flex items-center gap-2 text-sm">
        <input v-model="cascadeParents" type="checkbox">
        Parent Nodes in the model
      </label>
      <Tree
        v-model="cascadeIds"
        v-model:expanded="cascadeExpanded"
        :items="library"
        item-value="id"
        item-disabled="disabled"
        :select-parents="cascadeParents"
        multiple
        checkboxes
        cascade
        aria-label="Library with cascade"
        class="w-64 rounded-md border border-elevated p-1"
      />
      <code class="text-xs">v-model: {{ cascadeIds }}</code>
    </section>

    <section class="flex flex-col gap-2">
      <h2 class="font-medium">
        Replace, without expand on click
      </h2>
      <Tree
        v-model="explorerIds"
        :items="library"
        item-value="id"
        item-disabled="disabled"
        multiple
        selection-behavior="replace"
        :expand-on-click="false"
        aria-label="Library, replace"
        class="w-64 rounded-md border border-elevated p-1"
        @activate="({ node }) => lastActivated = node.label"
      />
      <code class="text-xs">v-model: {{ explorerIds }}</code>
      <code class="text-xs">last activated: {{ lastActivated }}</code>
    </section>

    <section class="flex flex-col gap-2">
      <h2 class="font-medium">
        Children on demand, with Cascade
      </h2>
      <Tree
        v-model="remoteSelected"
        :items="remote"
        item-value="id"
        item-has-children="hasChildren"
        :load-children="loadRemote"
        multiple
        checkboxes
        cascade
        aria-label="Remote files"
        class="w-64 rounded-md border border-elevated p-1"
      />
      <code class="text-xs">v-model: {{ remoteSelected }}</code>
      <p v-if="remoteError" class="text-xs text-error" role="status">
        {{ remoteError }}
      </p>
    </section>

    <section class="flex flex-col gap-2">
      <h2 class="font-medium">
        Move
      </h2>
      <p class="text-xs text-muted">
        Drag a row, or use the menu of a row. On the keyboard, press Ctrl+X on a row, choose a place
        with the arrow keys, and press Enter.
      </p>
      <Tree
        ref="projectTree"
        v-model="projectSelected"
        v-model:expanded="projectExpanded"
        :items="project"
        item-value="id"
        item-has-children="hasChildren"
        :load-children="loadArchive"
        :item-draggable="canMoveEntry"
        :can-drop="canDropEntry"
        draggable
        multiple
        checkboxes
        aria-label="Movable files"
        class="w-64 rounded-md border border-elevated p-1"
        @move="onProjectMove"
      >
        <template #item-leading="{ item, expanded }">
          <Icon :name="item.children || item.hasChildren ? (expanded ? 'catppuccin:folder-open' : 'catppuccin:folder') : 'catppuccin:file'" class="shrink-0" />
        </template>
        <template #item-trailing="{ item, node, focused }">
          <Icon v-if="item.locked" name="ph:lock-simple" class="text-muted" />
          <Dropdown v-else placement="bottom-end">
            <button
              type="button"
              :tabindex="focused ? 0 : -1"
              :aria-label="`Move ${node.label}`"
              @click.stop
            >
              <Icon name="ph:dots-three" />
            </button>
            <template #popover>
              <Menu :label="`Move ${node.label}`">
                <MenuItem label="Move up" :disabled="node.position === 1" @select="moveEntry(node, -1)" />
                <MenuItem label="Move down" :disabled="node.position === node.setSize" @select="moveEntry(node, 1)" />
              </Menu>
            </template>
          </Dropdown>
        </template>
      </Tree>
      <code class="text-xs">last move: {{ lastMove }}</code>
    </section>

    <section class="flex flex-col gap-2">
      <h2 class="font-medium">
        Virtual mode, 101,000 Nodes
      </h2>
      <input
        v-model="bigQuery"
        type="search"
        class="inputtext w-72"
        placeholder="Search"
        aria-label="Search the large tree"
        aria-controls="big-tree"
      >
      <div class="flex gap-2">
        <Button class="btn-outline btn-sm" label="Expand all" @click="measure('expand all', () => bigTree?.expandAll())" />
        <Button class="btn-outline btn-sm" label="Collapse all" @click="measure('collapse all', () => bigTree?.collapseAll())" />
        <Button class="btn-outline btn-sm" label="Reveal the last file" @click="measure('reveal', () => bigTree?.reveal('r99/f9/n99'))" />
      </div>
      <Tree
        id="big-tree"
        ref="bigTree"
        v-model="bigSelected"
        v-model:expanded="bigExpanded"
        :items="bigItems"
        :search-query="bigQuery"
        item-value="id"
        virtual
        draggable
        multiple
        aria-label="Large tree"
        class="h-96 w-72 overscroll-contain rounded-md border border-elevated"
        @move="onBigMove"
      >
        <template #item-label="{ node, matched }">
          <template v-for="(part, index) in highlight(node.label, matched)" :key="index">
            <mark v-if="part.match" class="rounded-xs bg-primary/20 text-inherit">{{ part.text }}</mark>
            <span v-else>{{ part.text }}</span>
          </template>
        </template>
        <template #empty="{ query }">
          No file or folder matches “{{ query }}”.
        </template>
      </Tree>
      <!-- match count -->
      <p role="status" class="sr-only">
        {{ bigQuery.trim() ? `${bigTree?.matchCount ?? 0} matching nodes` : '' }}
      </p>
      <code class="text-xs">{{ bigTimings.join(' · ') }}</code>
    </section>

    <section class="flex flex-col gap-2">
      <h2 class="font-medium">
        Navigation only, with a dynamic trailing slot
      </h2>
      <p class="text-xs text-muted">
        Drag a team into another department. Each department shows the sum of its teams.
      </p>
      <Tree
        :items="org"
        item-key="code"
        item-label="name"
        item-children="teams"
        draggable
        aria-label="Departments"
        class="w-64 rounded-md border border-elevated p-1"
        @move="onOrgMove"
      >
        <template #item-trailing="{ item }">
          <span class="text-xs text-muted tabular-nums">{{ headcountOf(item) }}</span>
        </template>
      </Tree>
      <code class="text-xs">total: {{ totalHeadcount }}</code>
      <code class="text-xs">last move: {{ lastOrgMove }}</code>
    </section>
  </div>
</template>
