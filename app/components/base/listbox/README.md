# Listbox

A list of Options that is always in view and holds which of them are selected: one value, or
several with `multiple`. Use it where the choices must stay on screen, or as the content of a
Popover that you open yourself. To save space with a list that opens from a field, use
[Select](../select/README.md). To move Items between two lists, use
[TransferList](../transfer-list/README.md). For commands, use [Menu](../menu/README.md).

This file is how to **use** it. For why it is built this way, and for the internal `ListboxView`
that `Select`, `Autocomplete` and `TransferList` also draw their lists with, see
[DESIGN.md](./DESIGN.md). Terms in Title Case are defined in [CONTEXT.md](../../../../CONTEXT.md).

```vue
<script setup lang="ts">
const plans = [
  { id: 'free', name: 'Free' },
  { id: 'team', name: 'Team' },
  { id: 'business', name: 'Business' },
]
const plan = ref<string | null>(null)
</script>

<template>
  <Listbox v-model="plan" :items="plans" item-value="id" item-label="name" aria-label="Plan" />
</template>
```

> **Give the list a name** with `aria-label` or `aria-labelledby`. The component draws no title.

A worked example of each section below is in `pages/playground/listbox.vue`.

> **The component needs vue-i18n.** It reads its default texts from the `listbox` keys of the `common`
> locale files. Without an i18n instance, `useI18n` throws.

## v-model

| Mode | Type | Empty |
| --- | --- | --- |
| Single | `V \| null` | `null` |
| `multiple` | `V[]` | `[]` |

`V` is what `itemValue` reads. Without `itemValue`, `V` is the whole Item, and `itemKey` is then
required. The component writes a new array on each change and never changes the array you give it.
A Value with no Item in `items` stays in a `multiple` model.

A click on the Selected Option of a single Listbox keeps it. To let the user clear the value, add your
own control that sets the model to `null`.

## Several values

```vue
<script setup lang="ts">
const columns = [
  { id: 'name', label: 'Name', required: true },
  { id: 'email', label: 'Email' },
  { id: 'plan', label: 'Plan' },
]
const shown = ref(['name'])
</script>

<template>
  <Listbox
    v-model="shown"
    multiple
    select-all
    searchable
    :items="columns"
    item-value="id"
    item-label="label"
    item-disabled="required"
    aria-label="Shown columns"
  />
</template>
```

- A click or `Space` changes one Option. `Shift` selects a range and unselects none.
- `selectAll` adds a first Row that selects every enabled Option, or unselects them when all are
  selected. With a search it acts only on the matches. `selectAll` does nothing without `multiple`.
- A disabled Option keeps its state. The user can reach it with the keyboard, so a value that must
  stay selected is not hidden from a screen reader.

## Search

`searchable` shows a field above the list. It matches the Label and `itemKeywords`, and ignores case,
accents and the kana script: `とう` and `ﾄｳ` both find `トウキョウ`. `v-model` keeps the Values that the
search hides.

Text in an IME composition does not search until the user confirms it. On Android it searches at once,
because some keyboards there compose all text.

`filterFn` replaces that match. It gets the Item and the trimmed search. Return `true` or `false`, or a
score to rank: a score above 0 keeps the Option, and a higher score puts it nearer the top. It has no
effect without `searchable`.

```vue
<script setup lang="ts">
interface Country { code: string, name: string }
const countries: Country[] = [{ code: 'BR', name: 'Brazil' }, { code: 'IT', name: 'Italy' }]
const country = ref<string | null>(null)

/** A name that starts with the search comes first. */
function rank(item: Country, query: string) {
  const name = item.name.toLowerCase()
  const text = query.toLowerCase()
  if (name.startsWith(text)) return 2
  return name.includes(text) ? 1 : 0
}
</script>

<template>
  <Listbox v-model="country" searchable :filter-fn="rank" :items="countries" item-value="code" item-label="name" aria-label="Country" />
</template>
```

## Groups

`itemChildren` reads the Options of a Group and `itemGroup` reads its label. For a flat `items`, give
only `itemGroup`.

```vue
<script setup lang="ts">
const regions = [
  { name: 'Asia', countries: [{ code: 'JP', name: 'Japan' }] },
  { name: 'Europe', countries: [{ code: 'FR', name: 'France' }] },
]
const country = ref<string | null>(null)
</script>

<template>
  <Listbox
    v-model="country"
    :items="regions"
    item-children="countries"
    item-group="name"
    item-value="code"
    item-label="name"
    aria-label="Country"
  />
</template>
```

## Reorder

`reorderable` lets the user change the order of `items`. Bind `v-model:items`.

```vue
<script setup lang="ts">
const columns = ref([
  { id: 'name', label: 'Name' },
  { id: 'email', label: 'Email' },
  { id: 'plan', label: 'Plan' },
])
const shown = ref(['email', 'name'])
/** The shown columns in the order of the list. */
const shownColumns = computed(() => columns.value.filter(column => shown.value.includes(column.id)))
</script>

<template>
  <Listbox v-model="shown" v-model:items="columns" reorderable multiple item-value="id" item-label="label" aria-label="Shown columns" />
  <p>{{ shownColumns.map(column => column.label).join(', ') }}</p>
</template>
```

- Each Option has a handle at its end. A drag on the handle moves the Option. A click on the handle
  opens a menu: Move to top, Move up, Move down and Move to bottom.
- `Alt` + `ArrowUp` and `Alt` + `ArrowDown` move the Active Option one row.
- The Active Option goes with the moved row, and a live region says the new position. It waits until
  `items` has the new order, so you can save the order first.
- `v-model:items` gets a new array, and the array you gave does not change. If you do not take the new
  order, the Option goes back to its place.
- **A Reorder does not change `v-model`.** The Values of a `multiple` model stay in the order in which
  the user selected them. For the order of the list, filter `items`, as above.
- A disabled Option can move, because `itemDisabled` fixes only its selection. In a `disabled` Listbox
  nothing moves.
- The select-all Row stays at the top.
- While the search hides an Option, or `filterFn` shows the Options in another order, the handles show
  as disabled and nothing moves.
- It does not work with `itemChildren` or `itemGroup`. The list then has no handles, and logs a warning
  in development.
- It needs Pinia, as `DragList` does, and also the `reorder` keys of the `common` locale files.

## In a Popover

A Popover does not move the focus into its content, so set `autofocus`. A Listbox that is the direct
content of a Popover gets lower on a short viewport, so it never goes past the edge of the screen. `Dropdown` announces a menu;
`aria-haspopup="listbox"` on your button corrects it.

```vue
<script setup lang="ts">
const columns = [{ id: 'email', label: 'Email' }, { id: 'plan', label: 'Plan' }]
const shown = ref(['email'])
</script>

<template>
  <Dropdown>
    <button type="button" class="btn" aria-haspopup="listbox">
      Columns
    </button>
    <template #popover>
      <Listbox v-model="shown" multiple autofocus :items="columns" item-value="id" item-label="label" class="border-0" aria-label="Columns" />
    </template>
  </Dropdown>
</template>
```

## Virtual list

`virtual` renders only the Options in view, for a list of some thousand Options. Every Option then
has one height, 32px by default, and content that is higher is cut. For other heights, give
`{ optionHeight, groupHeight, overscan }`, as in [Select](../select/README.md#virtual-list).

## API

### Props

| Prop | Type | Default | What it does |
| --- | --- | --- | --- |
| `items` | `I[]` | `[]` | The Items, or the Groups when `itemChildren` is given. |
| `itemLabel` | key or `(item) => string` | the Item | The text of an Option, also for the search and Typeahead. |
| `itemValue` | key or `(item) => V` | the Item | What `v-model` holds. |
| `itemKey` | key or `(item) => Key` | `itemValue` | The identity of an Item. Required without `itemValue`. |
| `itemDisabled` | key or `(item) => boolean` | — | The user can reach the Option but cannot change it. |
| `itemKeywords` | key or `(item) => string[]` | — | Other words that the search matches. Never shown. |
| `itemChildren` | key or `(group) => Item[]` | — | Reads the Options of a Group. The other accessors, except `itemGroup`, then read the children. |
| `itemGroup` | key or `(item) => string` | — | The Group label, read from an element of `items`. |
| `multiple` | `boolean` | `false` | The user can select several Options. |
| `selectAll` | `boolean` | `false` | Adds the select-all Row. Needs `multiple`. |
| `selectAllLabel` | `string` | `listbox.select_all`: "Select all" | The text of that Row. |
| `indicator` | `'tick' \| 'checkbox'` | `'checkbox'` with `multiple`, else `'tick'` | How a Row shows that it is selected. A screen reader hears the same in both. |
| `searchable` | `boolean` | `false` | Shows the search field. |
| `searchPlaceholder` | `string` | `listbox.search`: "Search…" | The placeholder of the field. |
| `filterFn` | `(item, query) => boolean \| number` | — | Replaces the match. A score above 0 keeps the Option, best first. See [Search](#search). |
| `reorderable` | `boolean` | `false` | The user can change the order of `items`. See [Reorder](#reorder). |
| `emptyText` | `string` | `listbox.empty`: "No results" | Shown and announced when there is no Option to show. Give it also with an `#empty` slot: a screen reader hears this text. |
| `loading` | `boolean` | `false` | Shows a spinner while `items` is empty. It sets `aria-busy`, and a screen reader hears that the list loads while the user is in it. |
| `virtual` | `boolean \| { optionHeight?, groupHeight?, overscan? }` | `false` | See [Virtual list](#virtual-list). |
| `disabled` | `boolean` | `false` | The user cannot change the selection, and the list is not a `Tab` stop. A browser can still let `Tab` reach a list that scrolls, so that the user can read it. |
| `invalid` | `boolean` | `false` | Shows the error border and sets `aria-invalid`. |
| `required` | `boolean` | `false` | Sets `aria-required`. It does not validate. |
| `autofocus` | `boolean` | `false` | Takes the focus on mount: the search field if there is one, otherwise the list. It does so during a first load too. |
| `id` | `string` | generated | The id of the `role="listbox"` element. |

A default in `code` that starts with `listbox.` is an i18n key in the `common` locale files, with its
English text beside it.

### Events

| Event | Payload | When |
| --- | --- | --- |
| `update:modelValue` | `V \| null` or `V[]` | The user changed the selection. |
| `update:items` | `I[]` | The user moved an Option, with `reorderable`. A new array with the same Items. |
| `search` | `string` | The search changed, also when `Escape` or a change of `searchable` clears it. The text has no spaces around it. |

### Slots

| Slot | Props | Content |
| --- | --- | --- |
| `option` | `option`, `selected`, `active` | The content of an Option, beside the indicator. `option.item` is your Item. The select-all Row does not use it. |
| `group` | `group` | The content of a Group label. |
| `empty` | `query` | Replaces `emptyText`. `query` is the search, and `''` without one. |

## Keyboard

| Key | Where | Action |
| --- | --- | --- |
| `Tab` | Anywhere | The search field is one stop and the list is one stop. |
| `ArrowDown`, `ArrowUp` | The list or the search field | Moves the Active Option one row. It does not select, and it stops at the ends. |
| `PageDown`, `PageUp` | The list or the search field | Moves the Active Option 10 rows. |
| `Home`, `End` | The list | Moves to the first or the last row. In the search field they move the caret. |
| A printable character | The list | Moves to the next row whose Label starts with the typed text. |
| `Enter` | The list or the search field | Selects the Active Option, or toggles it with `multiple`. |
| `Space` | The list | The same as `Enter`. |
| `Shift` + `Space` | The list, with `multiple` | Selects the rows from the last row you toggled to the Active Option. |
| `Shift` + `ArrowDown`, `Shift` + `ArrowUp` | The list, with `multiple` | Moves the Active Option and selects the row it reaches. |
| `Ctrl` + `A` (`⌘` + `A` on Apple) | The list, with `multiple` | Selects every enabled Visible Option, or unselects them when all are selected. |
| `Alt` + `ArrowDown`, `Alt` + `ArrowUp` | The list, with `reorderable` | Moves the Active Option's row one place. See [Reorder](#reorder). |
| `Escape` | The search field | Clears the search. With an empty search it does nothing, so a Popover around the list closes. |

The list has no Active Option until it gets the focus. The focus then puts it on the Selected Option
of a single Listbox, otherwise on the first Option. That is the row after the select-all Row, so
`Enter` does not select everything by accident; `ArrowUp` reaches that Row. A press on an enabled row
puts the Active Option on that row. It stays when the focus leaves, so a return continues from the
same row.

`Shift` + click selects a range, as `Shift` + `Space` does.

A held `Enter`, `Space` or `Ctrl` + `A` acts on the list one time.

## Accessibility

- The list is `role="listbox"`, with `aria-multiselectable` when `multiple`. It keeps the focus and
  names the Active Option with `aria-activedescendant`.
- **Name the list yourself**, with `aria-label` or `aria-labelledby`. In development, a Listbox with no
  name logs a warning.
- The search field is a `combobox` that is always expanded. It has the name of the list, and it names
  the same Active Option.
- A `role="status"` region says that the list loads, that it is empty, or how many Options the search
  matches. It waits until the user stops typing for half a second, and it is silent while the focus is
  outside the Listbox.
- An Option has `aria-selected`, and `aria-disabled` when it is disabled. The tick and the checkbox
  are pictures of that state and take no focus. The select-all Row has `aria-checked`, which can be
  `mixed`.
- A Group with a label is `role="group"`, named by the label.
- With `reorderable`, `aria-describedby` names the keys that move an Option, after the ids that you
  give. The handle is `aria-hidden`, because an Option has no interactive children.
- Screen readers are not tested.

## Styling

`class` and `style` go to the box, and every other attribute goes to the `role="listbox"` element.

| Hook | Element |
| --- | --- |
| `data-slot="listbox-root"`, `.listbox` | The box. It is as wide as its parent and at most 20rem high. |
| `data-slot="listbox-search"` | The area of the search field. |
| `data-slot="listbox"` | The list, which scrolls. |
| `data-slot="option"` | An Option. Has `data-active` and `data-disabled`. |
| `data-slot="group-label"` | A Group label. It is sticky. |
| `data-slot="listbox-reorder-handle"` | The handle of an Option, with `reorderable`. Has `data-disabled` while nothing can move. |
| `data-slot="listbox-reorder-menu"` | The Popover of the menu that the handle opens. |
| `data-slot="listbox-announcement"` | The live region of a Reorder, with `reorderable`. |
| `data-slot="list-status"` | The live region of the search and of a load. |

To make the box higher than 20rem, raise `max-h-*` too: `class="h-96 max-h-none"`.

## Gotchas

- **The tint is Active and the tick or checkbox is Selected.** An Option can have both. In forced
  colors, such as a Windows contrast theme, an outline replaces the tint.
- **A focusable element in the `option` slot does not take the focus from a mouse press.** An Option
  has no interactive children.
- **There is no hidden input,** so a native form submit does not include the value.
- **An inline arrow for `itemValue` or `itemChildren` needs a typed parameter,** such as
  `(g: Game) => g.id`. A key needs nothing.
- **Keep an accessor function outside the template.** An inline `:item-label="g => g.name"` is a new
  function for each render of the parent, so every Option is built again. A key has no such cost.
- **An Item is an object, and its Value is never `null`.** `items` cannot be strings. `null` means that
  nothing is selected.
- **You cannot set the search text.** The `search` event reports it. A search on a server is not
  supported: the list always narrows `items` itself.
