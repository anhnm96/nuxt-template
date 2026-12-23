<script setup lang="ts">
import Select from '~/components/base/select/Select.vue'
import SelectAction from '~/components/base/select/SelectAction.vue'

interface Game { gameId: string, gameName: string, retired?: boolean }

const games: Game[] = [
  { gameId: 'g1', gameName: 'Alpha Strike' },
  { gameId: 'g2', gameName: 'Battle Chasm' },
  { gameId: 'g3', gameName: 'Cobalt Drift', retired: true },
  { gameId: 'g4', gameName: 'Dune Racer' },
  { gameId: 'g5', gameName: 'Echo Valley' },
  { gameId: 'g6', gameName: 'Frost Signal' },
  { gameId: 'g7', gameName: 'Gale Runner' },
  { gameId: 'g8', gameName: 'Harbor Lights' },
]

const many = Array.from({ length: 60 }, (_, i) => ({
  gameId: `m${i}`,
  gameName: `Item ${String(i).padStart(2, '0')}`,
}))

// primitive Value
const basic = ref<string | null>(null)
const searchable = ref<string | null>(null)
const searchableEvents = ref<string[]>([])
const clearable = ref<string | null>('g2')
const paged = ref<string | null>(null)
const multi = ref<string[]>([])
const selectAll = ref<string[]>([])
const withAction = ref<string | null>(null)
const lastAction = ref<string | null>(null)

// whole-Item Value — the case that needs itemKey
const objectValue = ref<Game | null>(null)

// An Unresolved Value: set before `items` exist, exactly like a restored saved search.
const unresolvedItems = ref<Game[]>([])
const unresolved = ref<string | null>('g4')
const isLoading = ref(true)
onMounted(() => {
  setTimeout(() => {
    unresolvedItems.value = games
    isLoading.value = false
  }, 2500)
})

// Groups: deliberately NOT clustered, to prove first-appearance ordering regroups them.
const grouped = [
  { id: 'a1', name: 'Alpha Strike', cat: 'Action' },
  { id: 'r1', name: 'Rune Keeper', cat: 'RPG' },
  { id: 'a2', name: 'Blast Radius', cat: 'Action' },
  { id: 'u1', name: 'Uncategorised Thing' },
  { id: 'r2', name: 'Spellbound', cat: 'RPG' },
  { id: 'p1', name: 'Grid Runner', cat: 'Puzzle' },
]
const groupValue = ref<string | null>(null)

// Nested source data, consumed directly — no flattening at the call site.
const nested = [
  { title: 'Consoles', games: [{ id: 'c1', name: 'Switch Party' }, { id: 'c2', name: 'Pad Master' }] },
  { title: 'Handhelds', games: [{ id: 'h1', name: 'Pocket Quest' }] },
]
const nestedValue = ref<string | null>(null)

// Blocked: loading with no items at all — the popup must refuse to open.
const blockedItems = ref<Game[]>([])
const blockedLoading = ref(true)
const blockedValue = ref<string | null>(null)

// A dangling Value — loading finished and nothing matched.
const dangling = ref<string | null>('does-not-exist')
// a Virtual List: 10,000 Options, flat and in 100 Groups
const huge = Array.from({ length: 10_000 }, (_, i) => ({
  gameId: `h${i}`,
  gameName: `Game ${String(i).padStart(5, '0')}`,
  shelf: `Shelf ${String(Math.floor(i / 100)).padStart(2, '0')}`,
}))
const virtualValue = ref<string | null>('h5000')
const virtualGrouped = ref<string[]>([])

/**
 * Server-side search with the `search` event. The popup clears its Search Query when it closes and fires
 * `search` with an empty text, so the first Options come back. A search replaces `items`, so the `#value`
 * slot takes the Label from the Value, which is the whole Item.
 */
const remoteValue = shallowRef<typeof huge[number] | null>(null)
const remoteResults = shallowRef(huge.slice(0, 20))
const remoteLoading = ref(false)
let remoteTerm = ''
const requestRemote = useDebounceFn(async () => {
  const term = remoteTerm
  await sleep(600)
  if (term !== remoteTerm) return
  remoteResults.value = huge.filter(game => game.gameName.toLowerCase().includes(term.toLowerCase())).slice(0, 20)
  remoteLoading.value = false
}, 300)
function onRemoteSearch(text: string) {
  remoteTerm = text
  remoteLoading.value = true
  requestRemote()
}

// `loadMore`: 200 Options from a fake server, 25 at a time
const pagedValue = ref<string | null>(null)
const pagedItems = ref(huge.slice(0, 25))
const pageRequests = ref(0)
async function loadMorePaged() {
  pageRequests.value++
  if (pagedItems.value.length >= 200) return
  await new Promise(resolve => setTimeout(resolve, 600))
  pagedItems.value = huge.slice(0, pagedItems.value.length + 25)
}
</script>

<template>
  <div class="grid max-w-5xl gap-6 p-8 md:grid-cols-2">
    <div class="flex flex-col gap-1">
      <Label for="t-basic">Basic (primitive value, typeahead)</Label>
      <Select id="t-basic" v-model="basic" :items="games" item-label="gameName" item-value="gameId" item-disabled="retired" />
      <code data-testid="out-basic" class="text-xs text-muted">{{ basic ?? 'null' }}</code>
    </div>

    <div class="flex flex-col gap-1">
      <Label for="t-search">Searchable</Label>
      <Select
        id="t-search" v-model="searchable" searchable clearable
        :items="games" item-label="gameName" item-value="gameId"
        @focus="searchableEvents.push('focus')" @blur="searchableEvents.push('blur')"
        @search="searchableEvents.push(`search:${$event}`)"
      />
      <code data-testid="out-search" class="text-xs text-muted">{{ searchable ?? 'null' }}</code>
      <code data-testid="out-search-events" class="text-xs text-muted">{{ searchableEvents.join(' ') || 'no events' }}</code>
    </div>

    <div class="flex flex-col gap-1">
      <Label for="t-clear">Clearable</Label>
      <Select id="t-clear" v-model="clearable" clearable :items="games" item-label="gameName" item-value="gameId" />
      <code data-testid="out-clear" class="text-xs text-muted">{{ clearable ?? 'null' }}</code>
    </div>

    <div class="flex flex-col gap-1">
      <Label for="t-object">Whole-Item value (itemKey required)</Label>
      <Select id="t-object" v-model="objectValue" :items="games" item-label="gameName" item-key="gameId" />
      <code data-testid="out-object" class="text-xs text-muted">{{ objectValue?.gameId ?? 'null' }}</code>
      <!-- A different object with identical contents — what a restored saved search looks like.
           Reference equality would fail here; Key matching must not. -->
      <button
        type="button" data-testid="restore-object" class="btn btn-text self-start text-xs"
        @click="objectValue = JSON.parse(JSON.stringify(games[4]))"
      >
        restore Echo Valley from JSON
      </button>
    </div>

    <div class="flex flex-col gap-1">
      <Label for="t-paged">60 items (Home/End/PageUp/PageDown)</Label>
      <Select id="t-paged" v-model="paged" searchable :items="many" item-label="gameName" item-value="gameId" />
      <code data-testid="out-paged" class="text-xs text-muted">{{ paged ?? 'null' }}</code>
    </div>

    <div class="flex flex-col gap-1">
      <Label for="t-multi">Multiple</Label>
      <Select id="t-multi" v-model="multi" multiple searchable clearable :items="games" item-label="gameName" item-value="gameId" />
      <code data-testid="out-multi" class="text-xs text-muted">{{ multi.length ? multi.join(',') : '[]' }}</code>
    </div>

    <div class="flex flex-col gap-1">
      <Label for="t-select-all">`selectAll` and `maxLabels`</Label>
      <Select
        id="t-select-all" v-model="selectAll" multiple searchable clearable select-all :max-labels="2"
        :items="games" item-label="gameName" item-value="gameId" item-disabled="retired"
      />
      <code data-testid="out-select-all" class="text-xs text-muted">{{ selectAll.length ? selectAll.join(',') : '[]' }}</code>
    </div>

    <div class="flex flex-col gap-1">
      <Label for="t-action">`#action` with `SelectAction`</Label>
      <Select id="t-action" v-model="withAction" searchable :items="many" item-label="gameName" item-value="gameId">
        <template #action="{ query }">
          <SelectAction @select="lastAction = query">
            <span class="grid w-4 shrink-0 place-items-center">
              <Icon size="14" name="ph:plus-bold" class="text-primary" aria-hidden="true" />
            </span>
            <span class="truncate">{{ query ? `Create game "${query}"` : 'Create game' }}</span>
          </SelectAction>
        </template>
      </Select>
      <code data-testid="out-action" class="text-xs text-muted">{{ lastAction === null ? 'no action' : `action: "${lastAction}"` }}</code>
    </div>

    <div class="flex flex-col gap-1">
      <Label for="t-unresolved">Unresolved while loading (resolves after 2.5s)</Label>
      <Select id="t-unresolved" v-model="unresolved" :loading="isLoading" :items="unresolvedItems" item-label="gameName" item-value="gameId" />
      <code data-testid="out-unresolved" class="text-xs text-muted">{{ unresolved ?? 'null' }}</code>
    </div>

    <div class="flex flex-col gap-1">
      <Label for="t-dangling">Dangling value (not loading, no match)</Label>
      <Select id="t-dangling" v-model="dangling" :items="games" item-label="gameName" item-value="gameId">
        <template #value="{ option, modelValue }">
          <span v-if="option" class="truncate">{{ option.label }}</span>
          <span v-else class="truncate text-error">unknown: {{ modelValue }}</span>
        </template>
      </Select>
    </div>

    <div class="flex flex-col gap-1">
      <Label for="t-group">Groups (unsorted input, first-appearance order)</Label>
      <Select
        id="t-group" v-model="groupValue" searchable
        :items="grouped" item-label="name" item-value="id" item-group="cat"
      />
      <code data-testid="out-group" class="text-xs text-muted">{{ groupValue ?? 'null' }}</code>
    </div>

    <div class="flex flex-col gap-1">
      <Label for="t-nested">Nested items (itemChildren)</Label>
      <Select
        id="t-nested" v-model="nestedValue"
        :items="nested" item-children="games" item-group="title" item-label="name" item-value="id"
      />
      <code data-testid="out-nested" class="text-xs text-muted">{{ nestedValue ?? 'null' }}</code>
    </div>

    <div class="flex flex-col gap-1">
      <Label for="t-blocked">Loading + no items (must not open)</Label>
      <Select
        id="t-blocked" v-model="blockedValue"
        :items="blockedItems" :loading="blockedLoading" item-label="gameName" item-value="gameId"
      />
      <button
        type="button" data-testid="finish-loading" class="btn btn-text self-start text-xs"
        @click="blockedItems = games; blockedLoading = false"
      >
        finish loading
      </button>
    </div>

    <div class="flex flex-col gap-1">
      <Label id="t-attrs-label" for="t-attrs">$attrs split probe</Label>
      <Select
        id="t-attrs"
        class="max-w-60"
        aria-describedby="t-attrs-hint"
        data-probe="on-trigger"
        :items="games"
        item-label="gameName"
        item-value="gameId"
      />
      <p id="t-attrs-hint" class="text-xs text-muted">
        class belongs on the box, aria on the combobox
      </p>
    </div>

    <div class="flex flex-col gap-1">
      <Label for="t-virtual">`virtual` — 10,000 Options, opens at the selected one</Label>
      <Select id="t-virtual" v-model="virtualValue" virtual searchable :items="huge" item-label="gameName" item-value="gameId" />
      <code data-testid="out-virtual" class="text-xs text-muted">{{ virtualValue ?? 'null' }}</code>
    </div>

    <div class="flex flex-col gap-1">
      <Label for="t-virtual-groups">`virtual` with Groups and `multiple`</Label>
      <Select
        id="t-virtual-groups" v-model="virtualGrouped" virtual multiple searchable
        :items="huge" item-label="gameName" item-value="gameId" item-group="shelf"
      />
      <code data-testid="out-virtual-groups" class="text-xs text-muted">{{ virtualGrouped.length ? virtualGrouped.join(',') : '[]' }}</code>
    </div>

    <div class="flex flex-col gap-1">
      <Label for="t-load-more">`loadMore` — 200 Options, 25 for each page</Label>
      <Select
        id="t-load-more" v-model="pagedValue" virtual searchable
        :items="pagedItems" :load-more="loadMorePaged" item-label="gameName" item-value="gameId"
      />
      <code data-testid="out-load-more" class="text-xs text-muted">{{ pagedItems.length }} loaded, {{ pageRequests }} requests</code>
    </div>

    <div class="flex flex-col gap-1">
      <Label for="t-remote">Server search (`external-filter` and `search`)</Label>
      <Select
        id="t-remote" v-model="remoteValue" searchable external-filter :loading="remoteLoading"
        :items="remoteResults" item-label="gameName" item-key="gameId" @search="onRemoteSearch"
      >
        <template v-if="remoteValue" #value>
          <span class="truncate">{{ remoteValue.gameName }}</span>
        </template>
      </Select>
      <code data-testid="out-remote" class="text-xs text-muted">{{ remoteValue?.gameId ?? 'null' }}</code>
    </div>

    <div class="flex flex-col gap-1">
      <Label for="t-disabled">Disabled / invalid</Label>
      <Select id="t-disabled" :items="games" item-label="gameName" item-value="gameId" disabled />
      <Select aria-label="Invalid" :items="games" item-label="gameName" item-value="gameId" invalid class="mt-2" />
    </div>
  </div>
</template>
