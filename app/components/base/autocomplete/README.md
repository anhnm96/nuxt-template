# Autocomplete

A text input that offers Options as you type. The input is the control: it holds focus, carries
`role="combobox"`, and shows either the Label of the chosen Option or whatever you typed.

```vue
<script setup lang="ts">
import Autocomplete from '~/components/base/autocomplete/Autocomplete.vue'

const countries = [{ code: 'jp', name: 'Japan' }, { code: 'fr', name: 'France' }]
const country = ref<string | null>(null)
</script>

<template>
  <Autocomplete
    v-model="country"
    :items="countries"
    item-label="name"
    item-value="code"
  />
</template>
```

> **The component needs vue-i18n.** It reads its default texts from the `listbox` keys of the `common`
> locale files. Without an i18n instance, `useI18n` throws.

Terms in Title Case are defined in [CONTEXT.md](../../../../CONTEXT.md). For why the component
is built this way, see [DESIGN.md](./DESIGN.md).

## Two models

An Autocomplete carries a Value **and** a Query, and they never narrow each other's type.

| model | type | holds |
| --- | --- | --- |
| `v-model` | `Value \| null` | the chosen Option's Value |
| `v-model:query` | `string` | the input's visible text |

They are kept consistent by one invariant: **`modelValue` is non-null only while `query` is
exactly the Label of the selected Option.** Editing the text after choosing clears the Value, so
the two can never disagree about what the field holds.

That makes reading the field unambiguous:

```vue
<script setup lang="ts">
import Autocomplete from '~/components/base/autocomplete/Autocomplete.vue'

const cities = [{ id: 'tyo', name: 'Tokyo' }]
const city = ref<string | null>(null)
const cityQuery = ref('')

// Constrained: read `modelValue`, and ignore the Query entirely.
// Freeform: never both are set, so this is always the value.
const resolved = computed(() => city.value ?? cityQuery.value)
</script>

<template>
  <Autocomplete
    v-model="city"
    v-model:query="cityQuery"
    freeform
    :items="cities"
    item-label="name"
    item-value="id"
  />
  <p>{{ resolved }}</p>
</template>
```

Binding `query` is optional. Bind it when you run a server search, or when `freeform` means the
typed text is the value.

## Freeform

Without `freeform`, the field only ever holds an Option. Leaving it with text that matches
nothing restores whatever was last chosen.

With `freeform`, text that matches nothing survives, and the consumer reads
`modelValue ?? query`. Nothing is added to `items`, and no Option is created — `freeform` only
decides whether unmatched text is kept. The example above is a Freeform field.

## Leaving the field

Blur, `Tab` and a second `Escape` all run the same rule, on a Query that no longer matches the
model:

| state when you leave | constrained | `freeform` |
| --- | --- | --- |
| the text matches the chosen Option | nothing happens | nothing happens |
| the text matches nothing, and is not empty | the last chosen Option is restored | the text is kept |
| the text is empty | the field is cleared | the field is cleared |

An empty field is always treated as a deliberate clear, which is what makes select-all plus
`Delete` a working keyboard path to emptying the field.

A Value whose Item has not arrived yet is restored too, without a Label — the field goes back
to looking empty, and picks up its Label as soon as `items` can supply one.

**Setting `v-model` to `null` yourself empties the field.** The Query goes with it, and nothing
is left for the component to restore — so a form reset stays reset, and a dependent field that
swaps `items` and clears its value together cannot resurrect a choice from the old list.

Losing focus also closes the popup, and focus is left wherever you moved it — the field never
takes it back.

## Filtering

The list narrows only while `modelValue` is `null`. A non-null Value means the text is the
Label of what you chose, not a search — so clicking into a filled field shows **every** Option
and the field stays browsable. Opening a filled field also selects its text, so typing replaces
the Label instead of appending to it.

- `filterFn` — how an Option is matched. Defaults to a substring match on the Label or a keyword that ignores case and accents, in `items` order. Return `true`/`false`, or a score: above 0 keeps the Option and ranks it, best first.
- `externalFilter` — you narrow `items` yourself; render them untouched.

There is no `minQueryLength`. A minimum Query is the consumer's, together with the debounce —
see "Async" below.

## Async

The popup always opens, even with nothing loaded — the keystroke that starts a request is the
one that should show the popup. While `loading` and no Items have arrived, the popup shows a
spinner; after that the list stays live and the chevron shows the spinner instead.

**Debouncing is yours, not the component's** — and so is the minimum Query. `query` is a model
rather than an event, so delaying it would make the visible text and the value disagree on a
timer. The same watcher that debounces is where you decide which Queries earn a request, so the
component has no `minQueryLength` to restate that number.

Your search writes two things the component renders — `items` and `loading` — and gating it is
one rule about them: **an undebounced watcher owns both, and the debounced request may only ever
say "the results arrived".**

Put that rule in one place and the three ways to get this wrong all close together:

- **Stale Options stay committable.** Until `items` is emptied, the previous search's Options
  are listed, highlighted and selectable under a Query that no longer earns them. Clearing
  inside the debounced watcher leaves that open for the debounce.
- **A reply outlives its Query.** The request that is in flight when the user types on will
  still return. It has to be told it no longer speaks for the field — and the version it is
  checked against must change when the *input* changes, not when the next request is issued,
  or the whole debounce is a blind spot.
- **The field lies while it waits.** Between crossing the gate and the request starting,
  `items` is empty and nothing is loading, so `emptyText` reads "No results" before anything
  has been asked for. Setting `loading` in the undebounced watcher is what makes that honest.

A chosen Option is exempt: its Label may be shorter than the gate, and a filled field still has
to browse. Its Query is an echo rather than a search, so it starts none.

```vue
<script setup lang="ts">
const query = ref('')
const city = ref<string | null>(null)
const items = ref<City[]>([])
const loading = ref(false)

/** The Query with surrounding whitespace dropped. The gate and the search both read it. */
const term = computed(() => query.value.trim())
/** The gate, stated once. Everything below reads it rather than repeating the number. */
const canSearch = computed(() => term.value.length >= 2)

/**
 * The input's version. It increments the moment the input changes, which is the point: a token
 * minted when the request is issued invalidates nothing during the debounce that follows a
 * keystroke, because no newer request exists there yet.
 */
let request = 0

// Undebounced. Invalidates what is in flight and owns both refs for every state but "arrived".
watch([query, city], ([, chosen]) => {
  request++
  if (canSearch.value && !chosen) {
    loading.value = true // a search is pending, so the list is not authoritative
    return
  }
  loading.value = false
  if (!chosen) items.value = [] // a chosen Option keeps its list
})

watchDebounced(query, async () => {
  if (!canSearch.value || city.value) return
  // Read the version rather than mint one: bound to the input that scheduled this request,
  // and so is the term it searches for.
  const token = request
  const value = term.value
  try {
    const results = await searchCities(value)
    if (token !== request) return
    items.value = results
  } finally {
    // A superseded request leaves the flag to the one that replaced it.
    if (token === request) loading.value = false
  }
}, { debounce: 300 })

const emptyText = computed(() =>
  canSearch.value ? 'No results' : 'Type at least 2 characters')
</script>

<template>
  <Autocomplete
    v-model="city"
    v-model:query="query"
    external-filter
    :loading="loading"
    :items="items"
    :empty-text="emptyText"
    item-label="name"
    item-value="id"
  />
</template>
```

Nothing stops you gating a *local* list the same way, and there the clear is a binding rather
than a watcher, so it is undebounced for free:

```html
:items="city || query.trim().length >= 3 ? cities : []"
```

Weigh it first, though: a list small enough to hold in memory is usually fast enough to filter
on every keystroke. And keep the `city ||` — without it a chosen Option whose Label is shorter
than the gate, a two-letter Label under this three-character minimum, leaves the field unable to
show its own list.

## Grouping

Pass `itemGroup` to cluster a flat list, or `itemChildren` when `items` already holds Groups —
in which case every other `item*` accessor keys off the children.

```html
<Autocomplete
  v-model="value"
  :items="categories"
  :item-children="(c: Category) => c.games"
  item-label="name"
  :item-value="(g: Game) => g.id"
  item-group="title"
/>
```

Groups appear in first-appearance order, so clustered input is never reordered. A Group whose
Options are all filtered out disappears. Navigation never sees Groups.

## Virtual list

`virtual` renders only the Options in view and a few on each side. The document then holds
some tens of Options, whatever the length of the list. Use it for a list of some thousand
Options.

```vue
<template>
  <Autocomplete v-model="value" virtual :items="items" item-label="name" item-value="id" />
</template>
```

The keyboard, Groups and selection do not change. Four things do:

- **Every Option has one height**, and every Group label has one height: 32px and 28px by
  default. 32px is the height of a one-line Option without `virtual`. Content that is higher
  is cut.
  For a higher Option, pass the height: `:virtual="{ optionHeight: 48 }"`. `groupHeight` does
  the same for the label. A height must be a number more than 0; leave the key out for the
  default. Options of different heights cannot be in one virtual list.
- **The list does not follow the width of its Labels.** It has the width of the field, and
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
  <Autocomplete v-model="id" :items="items" :load-more="loadMore" item-label="name" item-value="id" />
</template>
```

- **One request at a time.** Until the promise settles, a spinner row shows at the end of the
  list, the listbox has `aria-busy="true"`, and the component does not call `loadMore`
  again.
- **One request for each end.** The component asks one time for each count of Visible Options
  and each Query. A page that adds nothing therefore ends the requests, and a function with no
  more pages can return at once.
- **A failed page asks again** the next time the user reaches the end, not at once: a scroll or
  the wheel down, or `ArrowDown` on the last Option. Report the error from `loadMore`.
- **Not while `loading`.** `loading` means that you already load, so `loadMore` waits. When
  `loading` becomes false with the end in view, the next page loads.
- **A page that still leaves the end in view** loads the next page at once, with no scroll.

## API

### Props

| Prop | Type | Default | What it does |
| --- | --- | --- | --- |
| `items` | `I[]` | `[]` | Options when flat; Groups when `itemChildren` is set |
| `itemChildren` | `keyof I \| ((item: I) => Child[])` | — | Reads a Group's Options. Passing it switches `items` from Options to Groups |
| `itemLabel` | `keyof T \| ((item: T) => string)` | the Item itself | Rendered, matched against, and echoed into the input |
| `itemValue` | `keyof T \| ((item: T) => V)` | the whole Item | What `v-model` emits |
| `itemKey` | `keyof T \| ((item: T) => Key)` | `itemValue` | Identity. Required when `itemValue` is omitted |
| `itemDisabled` | `keyof T \| ((item: T) => boolean)` | `false` | Marks an Option unselectable |
| `itemKeywords` | `keyof T \| ((item: T) => string[])` | — | Other words that the Query matches. Never rendered |
| `itemGroup` | `keyof I \| ((item: I) => string)` | — | The Group label |
| `id` | `string` | generated | Set on the input |
| `placeholder` | `string` | `listbox.search`: "Search…" | |
| `freeform` | `boolean` | `false` | A Query that matches nothing survives and stands as the value |
| `autoHighlight` | `boolean` | `!freeform` | Typing highlights the first Option whose Label *starts with* the Query, so `Enter` commits it |
| `filterFn` | `(item: T, query: string) => boolean \| number` | substring | How an Option is matched. A score above 0 ranks it, best first |
| `externalFilter` | `boolean` | `false` | You narrow `items`; render them untouched |
| `emptyText` | `string` | `listbox.empty`: "No results" | Shown and announced when there is nothing to list. Bind it when you gate your search — see "Async". Give it also with an `#empty` slot: a screen reader hears this text |
| `clearable` | `boolean` | `false` | Renders the clear button |
| `clearLabel` | `string` | `listbox.clear`: "Clear selection" | Accessible name for the clear button |
| `toggleLabel` | `string` | `listbox.show_options`: "Show options" | Accessible name for the chevron |
| `loading` | `boolean` | `false` | The list is not yet authoritative. Does not disable the control |
| `loadMore` | `() => unknown` | — | Loads the next page into `items` at the end of the list. See "Loading more" |
| `disabled` | `boolean` | `false` | |
| `invalid` | `boolean` | `false` | |
| `required` | `boolean` | `false` | |
| `virtual` | `boolean \| { optionHeight?: number, groupHeight?: number, overscan?: number }` | `false` | Renders only the Options in view. See [Virtual list](#virtual-list) |
| `pt` | `{ input?: InputHTMLAttributes \| ClassValue }` | — | Attributes for the input. A string or an array is a class. See [Styling](#styling) |

A default in `code` that starts with `listbox.` is an i18n key in the `common` locale files, with its
English text beside it.

### Models

| Model | Type | Default |
| --- | --- | --- |
| `v-model` | `Value \| null` | `undefined` |
| `v-model:query` | `string` | `''` |

### Slots

| Slot | Props | Content |
| --- | --- | --- |
| `option` | `{ option, selected, active }` | One row of the list |
| `group` | `{ group }` | A Group heading |
| `empty` | `{ query }` | Shown when there is nothing to list |
| `loading` | — | Shown while loading with nothing to list |

### Exposed

| Member | Type | What it does |
| --- | --- | --- |
| `focus` | `() => void` | Focuses the input |
| `lastCommit` | `Option \| null` | What leaving the field would restore |

## Keyboard

The input is a text field first, so the text-editing keys keep their usual meaning.

**Closed**

| key | behaviour |
| --- | --- |
| printable | open, narrow the list, and highlight the first prefix match |
| `ArrowDown` | open; Active = Selected, else first |
| `ArrowUp` | open; Active = Selected, else last |
| ⌘+`ArrowDown` / ⌘+`ArrowUp` | as `ArrowDown` / `ArrowUp`. ⌘ jumps the list only while it is open |
| `Alt`+`ArrowDown` | open, nothing Active |
| `Escape` | restore the last chosen Option, if the text was edited |
| `Home` `End` `Delete` `Backspace` | edit the text |

**Open**

| key | behaviour |
| --- | --- |
| `ArrowDown` / `ArrowUp` | ±1, clamped at the ends |
| `PageDown` / `PageUp` | ±10, clamped. With ⌘+arrow, the only keys that jump the list |
| ⌘+`ArrowUp` / ⌘+`ArrowDown` | First / last enabled Option, on an Apple platform |
| Ctrl+`P` / Ctrl+`N` | Move one row, on an Apple platform |
| `Enter` | commit the Active Option and close. With nothing Active the key passes through, so a form still submits |
| `Escape` | close the popup, leaving the text alone |
| `Tab` | close without committing |
| `Alt`+`ArrowUp` | close |
| `Home` `End` `Space` `Delete` `Backspace` | edit the text |

Three differences from [`Select`](../select/README.md) are deliberate:

- **`Home` and `End` move the caret.** An editable combobox cannot take them for the list.
- **`Delete` and `Backspace` do not clear the selection.** They edit text. Emptying the field
  clears it instead.
- **`Alt`+`ArrowUp` only closes.** The Active Option here can be a suggestion that the user ignores.

## Accessibility

- The input is the only combobox: `role="combobox"`, `aria-autocomplete="list"`,
  `aria-haspopup="listbox"`, `aria-expanded`. The role never moves elsewhere.
- The list is `role="listbox"`; rows are `role="option"` with `aria-selected`. Groups are
  `role="group"` labelled by their heading.
- Focus never leaves the input. The Active Option is reported with `aria-activedescendant`, so
  the list is navigable while typing continues.
- `aria-controls` and `aria-activedescendant` are set only while a listbox is actually
  rendered — not during the first load, when the popup holds a spinner instead.
- **Name the input yourself.** A `<Label for="…">` paired with `id`, or `aria-label`; nothing
  is inferred. In development, an input with no name logs a warning. The list takes the name of the
  input when it opens.
- A `role="status"` region says that the list loads, that it is empty, or how many Options the Query
  matches. It waits until the user stops typing for half a second.
- The clear button and the chevron are out of the Tab order, so a long form does not gain two
  stops per field. Both keep accessible names and stay reachable by a virtual cursor.

## Styling

The field reuses `.select-control` for its surface and the whole `.select-list` /
`.select-option` / `.select-group-label` stack for the popup, so it matches `.inputtext` and
`Select` in both themes. Only the Trigger has rules of its own, in
[`assets/css/components/autocomplete.css`](../../../assets/css/components/autocomplete.css).

`class` and `style` land on the control box, and every other attribute lands on the input. The
input holds the padding of the control, so a class on the Autocomplete cannot change its
height. Put the class on the input with `pt`:

```html
<Autocomplete v-model="country" :items="countries" class="w-48" :pt="{ input: 'py-1 text-sm' }" />
```

A `pt.input` class adds to `autocomplete-input`. Other `pt.input` attributes lose to the
attributes on the Autocomplete, and both lose to the attributes the Autocomplete sets itself,
such as `id`, `role` and `aria-expanded`.

`data-slot` hooks: `autocomplete-control`, `autocomplete-input`, `autocomplete-toggle`,
`clear`, `autocomplete-popup`, `listbox`, `option`, `option-group`, `group-label`,
`list-status`.
Rows also carry `data-active` and `data-disabled`.

## Gotchas

- **Keep the right padding of the input.** `autocomplete-input` uses `pr-8`, and `pr-15` with
  the clear button, so the text stays clear of the chevron. A `px-*` or `pr-*` class in
  `pt.input` replaces it, and the text then runs under the chevron. Change the vertical padding
  and the text size freely.
- **Typing after choosing emits `null` before it emits anything else.** A `watch(modelValue)`
  that starts a request sees that `null` on every edit, including edits the user abandons. Guard
  on the value rather than on the change.
- **`freeform` with a label-only value loses the Key.** The typed text has no Item, so there is
  nothing to resolve it to. That is the trade `modelValue ?? query` makes.
- **A Value you set must be resolvable from `items`, or the field renders empty.** The Label
  comes from the Item and nowhere else, so a Value with no matching Item shows the placeholder
  and looks unset. When you restore a saved value, seed `items` with its Item — you need the
  Item to display it anyway. The Value itself is safe either way: leaving the field restores it
  rather than discarding it.
- **`itemKey` is required when `itemValue` is omitted.** Without it the whole Item becomes the
  Key, so a Value restored from JSON never resolves. The component warns once in dev.
- **No `minQueryLength`.** The watcher that debounces your search already decides which Queries
  are worth one, so the component would hold a second copy of that number. Gate `items` yourself
  and bind `emptyText` with it — see "Async". Both halves matter: the second is what stops the
  field announcing "No results" before the user has reached your threshold.
- **No multiple selection.** One Option, or none.
- **No inline completion.** The input never fills in the rest of a match for you.
- **No "create new option" row.** In `freeform` the typed text is already the value, so there
  is nothing to create.
- **A long list renders in full unless `virtual` is set.** See [Virtual list](#virtual-list).
- A worked example of every mode is in `pages/playground/autocomplete.vue`.
