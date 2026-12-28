# Select

An accessible select. One component covers both single and multiple selection — `multiple`
narrows `v-model` to `V[]` or `V | null`.

This file is how to **use** it. For why it is built this way — the invariants, the traps, the
reasoning — see [DESIGN.md](./DESIGN.md). Shared vocabulary (Item, Option, Key, Value, Visible
Options, Blocked) lives in the repo's [CONTEXT.md](../../../../CONTEXT.md).

```vue
<Select
  v-model="teamId"
  :items="teams"
  item-label="teamName"
  item-value="teamId"
  class="w-70"
/>
```

> **The component needs vue-i18n.** It reads its default texts from the `listbox` keys of the `common`
> locale files. Without an i18n instance, `useI18n` throws.

## v-model

The model type follows `multiple` and `itemValue`:

```vue
<!-- string | null -->
<Select v-model="id" :items="games" item-label="name" item-value="id" />

<!-- string[] -->
<Select v-model="ids" multiple :items="games" item-label="name" item-value="id" />

<!-- Game | null — itemKey required, since the Value is the whole object -->
<Select v-model="game" :items="games" item-label="name" item-key="id" />
```

There is no `default`, so an uncontrolled Select starts genuinely empty.

`itemValue` and `itemChildren` need their function form typed — `:item-value="(g: Game) => g.id"`.
An implicit `g` is a compile error there, since those two props are where the type is inferred.
Every other accessor takes a bare arrow. Key accessors (`item-value="id"`) infer fine
everywhere.

## Several values

Under `multiple`, the trigger joins every selected Label with `separator`. Give `maxLabels` to
name only the first ones. A count such as `+3` then stands for the rest, and the count stays
in view when the Labels are truncated:

```vue
<Select v-model="ids" multiple :max-labels="2" :items="games" item-label="name" item-value="id" />
```

`selectAll` adds a "Select all" Row before the Options:

```vue
<Select v-model="ids" multiple select-all searchable :items="games" item-label="name" item-value="id" />
```

- **It covers what the search matches.** The Row selects the Options that the Search Query
  matches and that are enabled. Values outside the search stay as they are.
- **It works as a checkbox.** It is checked when all of those Options are selected, mixed when
  some are, and unselects them all when you use it while checked.
- **The keyboard reaches it with `Home`** or an arrow. An open and a new search put the Active
  Option on the first Option, not on the Row, so `Enter` never selects everything by accident.
- **No Row when the search matches nothing**, so the empty state shows. It is disabled when
  every matched Option is disabled.
- **The `#option` slot does not draw it.** It has no Item. Change its text with
  `selectAllLabel`.

## Action Row

The `#action` slot adds a Row after the Options, such as "Create new". The Row stays pinned at
the bottom of the list while the Options scroll. Put a `SelectAction` in the slot. It draws the
content and gives the handler:

```vue
<script setup lang="ts">
import SelectAction from '~/components/base/select/SelectAction.vue'

const id = ref<string | null>(null)

function createGame(query: string) {
  openCreateDialog(query)
}
</script>

<template>
  <Select v-model="id" searchable :items="games" item-label="name" item-value="id">
    <template #action="{ query }">
      <SelectAction @select="createGame(query)">
        <span class="grid w-4 shrink-0 place-items-center">
          <Icon name="ph:plus-bold" aria-hidden="true" />
        </span>
        <span>Create game</span>
      </SelectAction>
    </template>
  </Select>
</template>
```

- **The keyboard reaches it.** It is an Option in the listbox, so `ArrowDown` from the last
  Option goes to it. `End` goes to the last Option, so it still loads the next page with
  `loadMore`. An open and a new search do not land on the Row, so `Enter` never uses it by
  accident.
- **Using it emits `select` on the `SelectAction` and closes the popup.** There is no payload.
  Read the Search Query from the `#action` slot props, as the example does. `v-model` does not
  change.
- **`disabled` on the `SelectAction`** keeps the Row in the list, but the user cannot use it.
- **It has no tick column.** The content starts where the ticks of the Options start. To put
  the label in line with the Option labels, put a leading icon in a box of `w-4`, as the
  example does.
- **It shows also when the search matches nothing**, below the empty state. That is when a
  "Create" action is most useful.
- **Without a `SelectAction`, the Row does nothing.** In development, the popup logs a warning.
- **`SelectAction` works only in `#action`.** Anywhere else, such as in `#option`, it draws its
  content and does nothing else, and in development it logs a warning. Put one `SelectAction`
  in the slot. With two, the last one handles the Row, and in development a warning shows.
- **The slot can come and go.** With `<template v-if="canCreate" #action>`, the Row shows only
  while `canCreate` is true.
- **The `#option` slot does not draw it.** It has no Item.

## Grouping

Two input shapes produce identical output. Flat rows with a group key:

```vue
<Select :items="rows" item-label="name" item-value="id" item-group="category" />
```

Or nested groups, consumed directly — no flattening at the call site:

```vue
<Select
  :items="categories"
  item-children="games"
  item-group="title"
  item-label="name"
  item-value="id"
/>
```

With `itemChildren`, every other `item*` accessor keys off the **children**, not the Group.
Groups appear in first-appearance order, so already-clustered data is never reordered. A Group
whose Options all filter out disappears entirely.

## Virtual list

`virtual` renders only the Options in view and a few on each side. The document then holds
some tens of Options, whatever the length of the list. Use it for a list of some thousand
Options.

```vue
<template>
  <Select v-model="value" virtual :items="items" item-label="name" item-value="id" />
</template>
```

The keyboard, Groups and selection do not change. Four things do:

- **Every Option has one height**, and every Group label has one height: 32px and 28px by
  default. 32px is the height of a one-line Option without `virtual`. Content that is higher
  is cut.
  For a higher Option, pass the height: `:virtual="{ optionHeight: 48 }"`. `groupHeight` does
  the same for the label. A height must be a number more than 0; leave the key out for the
  default. Options of different heights cannot be in one virtual list.
- **The list does not follow the width of its Labels.** It has the width of the trigger, and
  at least 180px. The default content of an Option cuts a long Label with an ellipsis; content
  from the `#option` slot is cut without one. For a wider list, set a width on
  `[data-slot="listbox"]`.
- **Only the rendering changes.** The component still reads every Item, and the default filter
  still compares every Label on each keystroke. The design target is about 10,000 Options.
  For more, filter on the server with `externalFilter`.
- **Each Option carries `aria-posinset` and `aria-setsize`**, counted within its Group, because
  a screen reader cannot count Options that are not in the document.

Four Options render outside the view on each side. If a fast drag of the scrollbar shows a gap,
pass more: `:virtual="{ overscan: 10 }"`. Each one adds two Rows to the document.

## Loading and async

`loading` means "the list isn't authoritative yet" — it never disables the control.

- **No Items yet** → the Select is *Blocked*: it won't open, and the popup would be empty anyway.
- **Stale Items present** → it opens normally and keeps the list live rather than flickering it
  away. The trigger's chevron becomes a spinner; when `searchable`, a second one sits in the
  search field.
- **A Value that matches no Item** → while loading, the trigger dims (*resolving*); once loading
  ends it falls back to the placeholder, and `#value` lets you render the raw value if you know
  better. In `multiple`, resolved labels are joined and any unresolved ones are counted as `+N`
  so the trigger never under-reports the selection.

**Server-side search.** `externalFilter` tells the Select not to narrow `items` itself. The `search`
event gives you the Search Query without the spaces around it. Debounce the request yourself:

```vue
<script setup lang="ts">
const game = shallowRef<Game | null>(null)
const results = ref<Game[]>([])
const pending = ref(false)
let term = ''

const request = useDebounceFn(async () => {
  const asked = term
  try {
    const found = await searchGames(asked)
    if (asked === term) results.value = found
  } finally {
    if (asked === term) pending.value = false
  }
}, 300)

function onSearch(text: string) {
  term = text
  pending.value = true
  request()
}

// The first Options, before any search.
onMounted(() => onSearch(''))
</script>

<template>
  <Select
    v-model="game" searchable external-filter
    :items="results" :loading="pending"
    item-label="name" item-key="id"
    @search="onSearch"
  >
    <template v-if="game" #value>
      <span class="truncate">{{ game.name }}</span>
    </template>
  </Select>
</template>
```

- **A close after a search fires `search` with an empty text.** The popup resets the Search Query when
  it closes, so this is when the first Options come back. Without it, the next open would show an empty
  field above the results of the old search.
- **The trigger needs its Label from somewhere else.** It reads the Label from `items`, and a search
  replaces them. `item-key` without `item-value` makes `v-model` hold the whole Item, so the `#value`
  slot can show its name. Do not add the Item to `items` for this: it is then the first Option of each
  search, and `Enter` selects it again.

## Loading more

For a list that the server sends in pages, give `loadMore`. The component calls it when the
user reaches the end of the list: a scroll that comes within about five Options of the end,
the keyboard or the pointer on the last enabled Option, or a list too short to scroll. Write
the next page into `items` and return a promise:

```vue
<script setup lang="ts">
const items = ref<Game[]>([])
let next: string | null = null

async function loadMore() {
  if (next === null && items.value.length) return
  const page = await fetchGames(next)
  items.value = [...items.value, ...page.games]
  next = page.next
}
</script>

<template>
  <Select v-model="id" :items="items" :load-more="loadMore" item-label="name" item-value="id" />
</template>
```

- **One request at a time.** Until the promise settles, a spinner row shows at the end of the
  list, the listbox has `aria-busy="true"`, and the component does not call `loadMore`
  again.
- **One request for each end.** The component asks one time for each end of the list, which is the count of
  Visible Options with the last one. A new Search Query can ask again. A page that adds nothing therefore ends the requests, and a function with no
  more pages can return at once.
- **A failed page asks again** the next time the user reaches the end, not at once: a scroll or
  the wheel down, or `ArrowDown` on the last Option. Report the error from `loadMore`.
- **Not while `loading`.** `loading` means that you already load, so `loadMore` waits. When
  `loading` becomes false with the end in view, the next page loads.
- **A page that still leaves the end in view** loads the next page at once, with no scroll.

## API

| Prop | Type | Default | What it does |
| --- | --- | --- | --- |
| `items` | `I[]` | `[]` | Options when flat; Groups when `itemChildren` is set. Declared required, but an omitted `items` draws an empty list rather than failing. |
| `itemLabel` | `keyof I \| (item) => string` | the Item itself | What's rendered, and what Search and Typeahead match against. |
| `itemValue` | `keyof I \| (item) => V` | the whole Item | What `v-model` emits. Omit it and the Item itself is the Value — then `itemKey` is required. |
| `itemKey` | `keyof I \| (item) => Key` | `itemValue` | Stable identity. The common primitive case needs no Key at all. |
| `itemDisabled` | `keyof I \| (item) => boolean` | — | Which Options can't be picked. |
| `itemKeywords` | `keyof I \| (item) => string[]` | — | Other words that Search matches, such as `['US', 'USA']` for "United States". Never rendered. |
| `itemGroup` | `keyof I \| (item) => string` | — | Group heading. Read from the Option when flat, from the Group when nested. |
| `itemChildren` | `keyof I \| (item) => O[]` | — | Reads a Group's Options. Passing it switches `items` from Options to Groups. |
| `multiple` | `boolean` | `false` | Several Options selectable; narrows `v-model` to an array. |
| `id` | `string` | `useId()` | Pair with `<Label :for>`. |
| `placeholder` | `string` | `listbox.placeholder`: "Select an option"; with `multiple`, `listbox.placeholder_multiple`: "Select options" | Shown when nothing resolves. |
| `searchable` | `boolean` | `false` | Renders the search field. Independent of who filters. |
| `searchPlaceholder` | `string` | `listbox.search`: "Search…" | |
| `filterFn` | `(item, query) => boolean \| number` | substring of the Label or a keyword, ignoring case, accents and the kana script, in `items` order | How an Option is matched. Return `true`/`false`, or a score: above 0 keeps the Option and ranks it, best first. |
| `externalFilter` | `boolean` | `false` | The parent narrows `items` itself (server-side search); render them untouched. |
| `emptyText` | `string` | `listbox.empty`: "No results" | Shown and announced when there is no Option to show. Give it also with an `#empty` slot: a screen reader hears this text. |
| `clearable` | `boolean` | `false` | Shows the clear button; enables `Delete`/`Backspace`. |
| `clearLabel` | `string` | `listbox.clear`: "Clear selection" | Accessible name for the clear button. |
| `loading` | `boolean` | `false` | The list isn't authoritative yet. Does **not** disable the control. |
| `loadMore` | `() => unknown` | — | Loads the next page into `items` at the end of the list. See "Loading more". |
| `disabled` | `boolean` | `false` | The user cannot focus or open the Select. It closes an open popup. |
| `invalid` | `boolean` | `false` | Error styling + `aria-invalid`. Pass your own validation state. |
| `required` | `boolean` | `false` | Presentational — sets `aria-required`. |
| `separator` | `string` | `', '` | Joins the labels the trigger shows under `multiple`. |
| `maxLabels` | `number` | — | The most Labels the trigger names under `multiple`; a count stands for the rest. See "Several values". |
| `selectAll` | `boolean` | `false` | Adds a "Select all" Row under `multiple`. See "Several values". |
| `selectAllLabel` | `string` | `listbox.select_all`: "Select all" | The text of that Row. |
| `virtual` | `boolean \| { optionHeight?: number, groupHeight?: number, overscan?: number }` | `false` | Renders only the Options in view. See [Virtual list](#virtual-list). |
| `pt` | `{ trigger?: ButtonHTMLAttributes \| ClassValue }` | — | Attributes for the trigger button. A string or an array is a class. See [Styling](#styling). |

| Event | Payload | When |
| --- | --- | --- |
| `update:modelValue` | `V[]` or `V \| null` | An Option is selected or deselected, or the selection is cleared. |
| `search` | `string` | The Search Query changed, also when a close resets it after a search. The text has no spaces around it. See [Loading and async](#loading-and-async). |
| `focus`, `blur` | — | The focus entered or left the control. A move between the trigger and the popup fires neither, and a switch to another window fires neither. |

A `keydown` listener gets the native event of the trigger. The trigger also gets the `Tab` that the user
presses in the search field, so a focus trap around the Select sees it. No other key of the search field
comes there.

`SelectAction` has the prop `disabled` and the event `select`. See [Action Row](#action-row).

A default in `code` that starts with `listbox.` is an i18n key in the `common` locale files, with its
English text beside it.

| Slot | Props | Replaces |
| --- | --- | --- |
| `value` | `modelValue`, `option`, `options`, `unresolvedCount` | The trigger's label. `option` is `options[0] ?? null`. |
| `option` | `option`, `selected`, `active` | One row's content. |
| `group` | `group` | A group heading. |
| `search` | `query`, `listboxId`, `activeDescendantId` | The search field. `query` is the ref; bind `query.value` yourself. |
| `empty` | `query` | The no-results message. |
| `loading` | — | The spinner shown while blocked. |
| `action` | `active`, `query` | Adds a Row after the Options, pinned at the bottom. Put a `SelectAction` in it. See [Action Row](#action-row). |

Use the `#search` slot for a field that looks different, and not to read the Search Query: that is the
`search` event. The slot has no `onKeydown` prop on purpose — the container already handles keydown,
and binding it to your field too would handle every key twice. Another control in the slot, such as a button,
keeps its own keys, and `Tab` goes to it before it leaves the popup.

```vue
<template>
  <Select v-model="id" :items="games" item-label="name" item-value="id">
    <template #value="{ option, modelValue }">
      <span v-if="option" class="truncate">{{ option.label }}</span>
      <span v-else class="text-error">unknown: {{ modelValue }}</span>
    </template>
  </Select>
</template>
```

| Exposed | Signature | What it does |
| --- | --- | --- |
| `toggleShow` | `(value?: boolean) => void` | Opens or closes the popup. Omit the argument to toggle. |

`class` and `style` land on the control box; every other attribute (`aria-*`, `data-*`,
listeners) lands on the focusable trigger. To put a class or a style on the trigger, use
`pt.trigger`.

## Keyboard

**Closed**

| Key | Does |
| --- | --- |
| `ArrowDown` / `ArrowUp` | Open, highlighting the selection (or the first / last Option, never the action Row). With ⌘ on an Apple platform, the same |
| `Alt`+`ArrowDown` | Open without highlighting anything |
| `Enter` / `Space` | Open |
| `Delete` / `Backspace` | Clear, when `clearable` and something is selected |
| any printable char | Open and jump to it (or seed the search when `searchable`) |

**Open**

| Key | Does |
| --- | --- |
| `ArrowDown` / `ArrowUp` | Move one row. Clamps at the ends — deliberately does not wrap |
| `Home` / `End` | First / last enabled Row. `Home` reaches the select-all Row; `End` stops at the last Option, before the action Row. With `Shift` in the search field, they select its text |
| `PageUp` / `PageDown` | Move 10 |
| ⌘+`ArrowUp` / ⌘+`ArrowDown` | The same as `Home` / `End`, on an Apple platform |
| Ctrl+`P` / Ctrl+`N` | Move one row, on an Apple platform |
| `Enter` | Select the active Option. On the action Row, emit `select` on its `SelectAction` and close, with no change to `v-model` |
| `Space` | Select — unless `searchable`, where it types a space, or inside a Typeahead buffer, where it is part of the typed text |
| `Tab` / `Shift`+`Tab` | Close **without** committing, and go to the control after or before the trigger |
| `Escape` | Close |
| `Alt`+`ArrowUp` | Select the active Option and close. With `multiple`, on the action Row or with no active Option, only close |
| any printable char | Typeahead, ignoring case, accents and the kana script — unless `searchable`, where it types. Buffer clears after 500ms and wraps |

Disabled Options are skipped, never landed on.

A held `Enter` or `Space` counts one time. The `Enter` that opens the popup does not also select an Option.

## Accessibility

Focus never leaves the trigger while the list is open — the highlight moves via
`aria-activedescendant`, not DOM focus.

- **The trigger is always a `combobox`**, so a screen reader reads its name and its value.
- **Not searchable**: the trigger names the Active Option.
- **Searchable**: focus moves into the search field on open. The field is a second `combobox`,
  and it names the Active Option instead of the trigger.
- **The search field and the list take the name of the trigger** when the popup opens.
- **The active Option has a tint.** In forced colors, such as a Windows contrast theme, the browser removes
  the tint, and an outline shows the active Option.
- **Status**: a `role="status"` region says that the list loads, that it is empty, or how many
  Options the search matches. It waits until the user stops typing for half a second.
- **Name the trigger yourself.** In development, a Select with no name logs a warning. A
  `placeholder` and a `title` do not count as a name.
- **Groups** are `role="group"` labelled by an `aria-hidden` header, so the name is announced
  once rather than twice.
- **Clear button** is out of the Tab order (`tabindex="-1"`) so a form with nine filled
  Selects doesn't gain nine extra tab stops. It stays in the accessibility tree, and
  `Delete`/`Backspace` on the closed trigger is the keyboard path — advertised via
  `aria-keyshortcuts`.
- **Blocked** (loading with no Items yet): announced with `aria-disabled` + `aria-busy` and
  refuses to open, but stays focusable so a keyboard user can land on it and hear why.

Supply a label through `id` and a `<Label :for>`:

```html
<Label for="team">Team</Label>
<Select id="team" v-model="teamId" :items="teams" item-label="name" item-value="id" />
```

## Styling

Colour, border, focus ring, invalid and disabled states come from the shared field surface in
`assets/css/components/input.css` — a Select matches `.inputtext` in both themes without
redeclaring a token. Layout lives in `assets/css/components/select.css`.

The trigger holds the padding of the control, so a class on the Select cannot change its
height. Put the class on the trigger with `pt`:

```html
<Select v-model="permission" :items="permissions" class="w-32" :pt="{ trigger: 'py-1 text-sm' }" />
```

A `pt.trigger` class adds to `select-trigger`. Other `pt.trigger` attributes lose to the
attributes on the Select, and both lose to the attributes the Select sets itself, such as
`role` and `aria-expanded`.

Stable hooks for overrides: `data-slot="select-control"`, `select-trigger`, `select-popup`,
`select-search`, `listbox`, `option-group`, `group-label`, `option`, `listbox-loading-more`,
`listbox-trailing`, `select-more`, `clear`, `list-status`. The select-all Row is an `option`
with `aria-checked`. The action Row is the `option` in `listbox-trailing`.

## Gotchas

- **Omitting `itemValue` requires `itemKey`.** Without it the whole Item becomes the Key, so a
  Value restored from JSON never matches. A development build warns once per `items` rebuild.
- **`multiple` must stay `M & boolean` in the source.** A bare `M` compiles to `type: null`,
  Vue skips Boolean casting, and `<Select multiple>` silently becomes single-select. Guarded by
  `pages/playground/select-types.vue` and `SelectModes.spec.ts` — don't delete either.
- **The list gets lower on a short viewport.** The popup never goes past the edge of the screen,
  so the list scrolls sooner. The search field stays in view.
- **Keep the right padding of the trigger.** `select-trigger` uses `pr-8`, and `pr-15` with
  the clear button, so the text stays clear of the chevron. A `px-*` or `pr-*` class in
  `pt.trigger` replaces it, and the text then runs under the chevron. Change the vertical
  padding and the text size freely.
- **A Button size class does not size the trigger.** `.select-trigger` comes after `.btn-sm`
  in the same CSS layer, so its padding wins. Use utility classes such as `py-1`.
- **`Tab` closes without committing.** Moving focus is not choosing.
- **Text in an IME composition does not search until the user confirms it.** On Android the built-in
  field searches at once, because some keyboards there compose all text. A field with `v-model` in the
  `#search` slot waits on Android too.
- **Keep an accessor function outside the template.** An inline `:item-label="g => g.name"` is a new
  function for each render of the parent, so every Option is built again. A key has no such cost.
- **An Item is an object, and its Value is never `null`.** `items` cannot be strings. `null` means that
  nothing is selected.
- **You cannot set the Search Query.** The `search` event reports it. Only the `#search` slot gets the
  ref.
