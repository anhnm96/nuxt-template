# Autocomplete

A text input that offers Options as you type. The input is the control: it holds focus, carries
`role="combobox"`, and shows either the Label of the Selected Option or whatever you typed.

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
| `v-model` | `Value \| null` | the Selected Option's Value |
| `v-model:query` | `string` | the input's visible text |

**Without `freeform`, `v-model` changes only when the user chooses an Option or empties the text.** While
the user edits a part of the text, the Value stays. If they leave without a choice, the Label comes back and `v-model`
emits nothing, so a field that depends on the Value keeps its own.

| the user | without `freeform` | with `freeform` |
| --- | --- | --- |
| edits a part of the text | the Value stays | the Value becomes `null` |
| empties the text | the Value becomes `null` | the Value becomes `null` |
| chooses an Option | the new Value | the new Value |

In a Freeform field the text is the value, so an old Value must not stay beside it. That makes reading
the field simple in both modes:

```vue
<script setup lang="ts">
import Autocomplete from '~/components/base/autocomplete/Autocomplete.vue'

const cities = [{ id: 'tyo', name: 'Tokyo' }]
const city = ref<string | null>(null)
const cityQuery = ref('')

// Without `freeform`: read `modelValue` only.
// With `freeform`: a Value is set only while the text is its Label, so this is always the value.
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

Binding `query` is optional. Bind it when `freeform` means that the typed text is the value. For a
server search, use the `search` event. See [Async](#async).

## Freeform

Without `freeform`, the field only ever holds an Option. Leaving it with text that is not a choice
puts the Label of the last choice back.

With `freeform`, text that matches nothing survives, and the consumer reads
`modelValue ?? query`. Nothing is added to `items`, and no Option is created — `freeform` only
decides whether unmatched text is kept. The example above is a Freeform field.

## Leaving the field

Blur, `Tab` and a second `Escape` all run the same rule:

| state when you leave | without `freeform` | with `freeform` |
| --- | --- | --- |
| the text is the Label of the Value | nothing happens | nothing happens |
| the user edited the text and chose nothing | the Label comes back, with no event for `v-model` | the text stays |
| the text is empty | the field stays empty | the field stays empty |

An empty field is always a deliberate clear, so select-all plus `Delete` is the keyboard path to
emptying the field. If you refuse the `null` and keep the Value, the Label comes back when the user leaves.

A Value whose Item has not arrived yet has no Label. The field then goes back to empty, keeps the
Value, and shows the Label as soon as `items` can supply it.

**Setting `v-model` to `null` yourself empties the field.** The Query goes with it, and nothing
is left for the component to restore — so a form reset stays reset, and a dependent field that
swaps `items` and clears its value together cannot resurrect a choice from the old list. It works in
the handler of `update:modelValue` too, so a page can add each choice to a list and leave the field
empty for the next one. To set both models, write `v-model` and `v-model:query` in the same tick.

Losing focus also closes the popup, and focus is left wherever you moved it — the field never
takes it back.

A switch to another window is not a leave. The popup stays open and the text stays, so a user can copy
a name from another window and come back to a half-typed one.

## Filtering

The list narrows after the user edits the text, or while there is text and no Value. Any other text
is the Label of what you chose, not a search — so clicking into a filled field shows **every** Option
and the field stays browsable. Opening a filled field also selects its text, so typing replaces the Label instead of
appending to it.

- `filterFn` — how an Option is matched. Defaults to a substring match on the Label or a keyword that ignores case, accents and the kana script, in `items` order. Return `true`/`false`, or a score: above 0 keeps the Option and ranks it, best first.
- `externalFilter` — you narrow `items` yourself; render them untouched.

The match also ignores the width of kana: `とう` and `ﾄｳ` both find `トウキョウ`. Text in an IME
composition does not search until the user confirms it. On Android it searches at once, because some
keyboards there compose all text.

There is no `minQueryLength`. A minimum Query is the consumer's, together with the debounce —
see "Async" below.

## Async

The popup always opens, even with nothing loaded — the keystroke that starts a request is the
one that should show the popup. While `loading` and no Items have arrived, the popup shows a
spinner; after that the list stays live and the chevron shows the spinner instead.

The `search` event gives you the text to search for. It fires when the user changes the text, by an
edit or by the clear button, and it leaves out the spaces around the text. A choice and an abandoned
edit write a Label, which is not a search, so they fire nothing.

**Debouncing is yours, not the component's** — and so is the minimum length. Your handler already
decides which texts earn a request, so the component has no `minQueryLength` to restate that number.

The handler runs at once and owns `loading` and the clear. The debounced request only delivers the
results:

```vue
<script setup lang="ts">
const city = ref<string | null>(null)
const items = ref<City[]>([])
const loading = ref(false)
const term = ref('')
/** The minimum length, stated once. */
const canSearch = computed(() => term.value.length >= 2)

const request = useDebounceFn(async () => {
  if (!canSearch.value) return
  const asked = term.value
  try {
    const results = await searchCities(asked)
    if (asked === term.value) items.value = results
  } finally {
    if (asked === term.value) loading.value = false
  }
}, 300)

function onSearch(text: string) {
  term.value = text
  loading.value = canSearch.value
  if (!canSearch.value) items.value = []
  request()
}

const emptyText = computed(() =>
  canSearch.value ? 'No results' : 'Type at least 2 characters')
</script>

<template>
  <Autocomplete
    v-model="city"
    external-filter
    :loading="loading"
    :items="items"
    :empty-text="emptyText"
    item-label="name"
    item-value="id"
    @search="onSearch"
  />
</template>
```

Three lines in it are easy to lose:

- **`loading` is set in the handler, not in the request.** Otherwise the field says "No results" until
  the debounce ends, before you asked for anything.
- **`items` is emptied in the handler too.** Until then, the Options of the previous search stay in the
  list, and `Enter` can commit one under a text that no longer earns a search.
- **`asked === term.value` drops an old answer.** The user can type more while a request is in flight.

A change that you make yourself fires no `search`. When a form reset sets `v-model` to `null`, call
`onSearch('')` too. It drops an answer that is still to come, stops the spinner and empties the list.

A list small enough to hold in memory needs none of this: it is usually fast enough to filter on every
keystroke.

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
- **One request for each end.** The component asks one time for each end of the list, which is the count of
  Visible Options with the last one. A new Query can ask again. A page that adds nothing therefore ends the requests, and a function with no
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
| `disabled` | `boolean` | `false` | The user cannot focus the field. It closes an open popup |
| `readonly` | `boolean` | `false` | The user can focus the field and copy its text. Nothing opens or changes, and there is no clear button |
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

### Events

| Event | Payload | When |
| --- | --- | --- |
| `update:modelValue` | `Value \| null` | The user chose an Option or emptied the text. In `freeform`, also on the first edit of a chosen Label. |
| `update:query` | `string` | The text of the input changed, also when the component writes a Label. |
| `search` | `string` | The user changed the text, by an edit or by the clear button. The text has no spaces around it. |
| `focus`, `blur` | — | The focus entered or left the control. `blur` comes after an abandoned edit has its Label back. A switch to another window fires neither. |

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
| `lastCommit` | `Option \| null` | The Option of the Value, also when `items` no longer hold it |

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
| `Escape` | put the Label back, if the user edited the text. In `freeform` the key passes through |
| `Enter` | submit the form. Not while the user edits the text, except in `freeform` |
| `Home` `End` `Delete` `Backspace` | edit the text |

**Open**

| key | behaviour |
| --- | --- |
| `ArrowDown` / `ArrowUp` | ±1, clamped at the ends |
| `PageDown` / `PageUp` | ±10, clamped. With ⌘+arrow, the only keys that jump the list |
| ⌘+`ArrowUp` / ⌘+`ArrowDown` | First / last enabled Option, on an Apple platform |
| Ctrl+`P` / Ctrl+`N` | Move one row, on an Apple platform |
| `Enter` | commit the Active Option and close. With nothing Active, the same as when closed |
| `Escape` | close the popup, leaving the text alone |
| `Tab` | close without committing |
| `Alt`+`ArrowUp` | close |
| `Home` `End` `Space` `Delete` `Backspace` | edit the text |

A held `Enter` counts one time. The `Enter` that commits an Option does not also submit the form.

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
- `aria-controls` and `aria-activedescendant` are set only while the popup is open. During a first load
  the listbox has `aria-busy` and holds a spinner.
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
- **During an edit, `v-model` and the visible text differ.** The text can say `Jap` while `v-model`
  holds the code of Japan. It lasts only while the focus is in the field, and `Enter` does not submit
  a form until then.
- **`freeform` with a label-only value loses the Key.** The typed text has no Item, so there is
  nothing to resolve it to. That is the trade `modelValue ?? query` makes.
- **A Value you set must be resolvable from `items`, or the field renders empty.** The Label
  comes from the Item and nowhere else, so a Value with no matching Item shows the placeholder
  and looks unset. When you restore a saved value, seed `items` with its Item — you need the
  Item to show it anyway. The Value itself is safe either way: only an empty text clears it.
- **`itemKey` is required when `itemValue` is omitted.** Without it the whole Item becomes the
  Key, so a Value restored from JSON never resolves. The component warns once in dev.
- **Keep an accessor function outside the template.** An inline `:item-label="g => g.name"` is a new
  function for each render of the parent, so every Option is built again. A key has no such cost.
- **An Item is an object, and its Value is never `null`.** `items` cannot be strings. `null` means that
  nothing is selected.
- **No `minQueryLength`.** Your `search` handler already decides which texts are worth a request, so
  the component would hold a second copy of that number. Empty `items` below it yourself and bind
  `emptyText` with it — see "Async". Both halves matter: the second is what stops the field
  announcing "No results" before the user has reached your minimum.
- **Under `externalFilter`, the list keeps the results of the last search.** That is also true after an
  abandoned edit, so an open can then show the results of a text that the field no longer has.
- **No multiple selection.** One Option, or none.
- **No inline completion.** The input never fills in the rest of a match for you.
- **No "create new option" row.** In `freeform` the typed text is already the value, so there
  is nothing to create.
- **A long list renders in full unless `virtual` is set.** See [Virtual list](#virtual-list).
- A worked example of every mode is in `pages/playground/autocomplete.vue`.
