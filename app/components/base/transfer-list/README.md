# TransferList

Two lists side by side, the Available List and the Chosen List. The user checks Items and
Transfers them from one list to the other. In [click mode](#click-mode), a click on a row
Transfers it at once. `v-model` holds the Keys of the Chosen Items, in the
order the Chosen List shows them. Use it to pick and keep a subset of a known set, such as the
columns a table shows. To pick values in a form field, use [Select](../select/README.md) with
`multiple`.

This file is how to **use** it. For why it is built this way (a listbox with a checkbox as a
picture, what Select all and a Transfer do under a search, why the buttons stay focusable) see
[DESIGN.md](./DESIGN.md). Terms in Title Case are defined in
[CONTEXT.md](../../../../CONTEXT.md).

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
  <TransferList
    v-model="shown"
    :items="columns"
    item-value="id"
    item-label="label"
    item-disabled="required"
    available-label="Hidden columns"
    chosen-label="Shown columns"
  />
</template>
```

> **The component needs vue-i18n.** It reads its default text from the `transfer_list` keys and
> from `select_all_in` in the `common` locale files. With `reorderable` it also reads the `reorder`
> keys. Without an i18n instance, `useI18n` throws.

## Model

`v-model` is an array of Keys. `itemValue` reads the Key of an Item. Omit `itemValue` when the
Items are Keys themselves, for example an array of strings.

- The Chosen List shows the Items in model order.
- The Available List shows every other Item, in `items` order.
- A Transfer to the Chosen List adds the Keys at the end of the model, in `items` order among
  themselves.
- A Transfer to the Available List removes the Keys from the model. The Items go back to their
  `items` position.
- A Key with no Item in `items` stays in the model. The component does not show or count it,
  and no Transfer removes it. Saved settings that name a column which no longer exists stay
  valid.
- A Key that is in the model two times shows one row.

The component writes a new array on each Transfer. It never changes the array you give it.

## Locked Items

`itemDisabled` makes an Item a Locked Item. Its checkbox is disabled, and the keyboard reaches
it, but no key and no click checks it. Select all skips it, and no Transfer moves it. It stays
in the list that the model puts it in, and the count includes it. To keep a column always shown, put its Key in the model and lock it.

## Click mode

`mode="click"` makes a click on a row Transfer it at once. Use it when the user Transfers one
Item at a time, for example from a short list.

```html
<TransferList v-model="shown" mode="click" :items="columns" item-value="id" item-label="label" />
```

In click mode:

- A click on a row Transfers it. `Shift` + click Transfers only that row.
- `Space` and `Enter` on the list, and `Enter` in the search field, Transfer the Active Option.
- The lists have no checks. A row shows no checkbox and no check mark, and `indicator` has no
  effect. The `checked` prop of the item slots is always `false`.
- The header of each list shows its label and a button that Transfers all the Visible Items
  that are not locked. The buttons between the lists do not show.
- The chevron at the end of a row is a picture, not a button. The row itself is the action.
- The count in the header shows the number of Items only.
- `Ctrl` + `A` does nothing, so one key cannot Transfer every Item. `Shift` with an arrow only
  moves the Active Option.
- The component does not read or write `v-model:checked`. See [Gotchas](#gotchas).

### Checks in the Chosen List

`chosen-checkable` gives each row of the Chosen List a checkbox, for example to edit the Chosen
Items in bulk. Read the checks from `v-model:checked`:

```html
<TransferList v-model="shared" v-model:checked="checks" mode="click" chosen-checkable :items="users" item-value="id" item-label="name" />
```

In the Chosen List, then:

- A click on the checkbox checks the row. A click on the rest of the row still Transfers it.
- `Space` checks the Active Option, and `Enter` Transfers it. `Shift` + `Space`, `Shift` with an
  arrow, and `Shift` + click on the checkbox check a range. `Ctrl` + `A` checks every Visible
  Item that is not locked, or unchecks them all.
- The header shows Select all, then the button that Transfers all the Visible Items. The count
  shows the Checked Items (`2 / 11`).
- A row always shows a checkbox. `indicator` has no effect.
- No button between the lists Transfers the Checked Items. The checks are for your own actions.
- An Item arrives unchecked, and a Transfer out of the list drops its check.

The Available List does not change. `chosenCheckable` has no effect in `check` mode.

## Reorder

`reorderable` lets the user change the order of the Chosen List. The Available List keeps
`items` order.

```vue
<script setup lang="ts">
const columns = [
  { id: 'name', label: 'Name' },
  { id: 'email', label: 'Email' },
  { id: 'plan', label: 'Plan' },
]
const shownColumns = ref(['name', 'email'])
</script>

<template>
  <TransferList v-model="shownColumns" :items="columns" item-value="id" item-label="label" reorderable />
</template>
```

- Each row of the Chosen List has a handle at its end. A drag on the handle moves the row. A
  click on the handle opens a menu: Move to top, Move up, Move down and Move to bottom.
- `Alt` + `ArrowUp` and `Alt` + `ArrowDown` move the Active Option one row.
- The Active Option goes with the moved row, and the live region says the new position.
- A drag moves one row, also when other rows are checked. A drop outside the list changes
  nothing.
- A Locked Item has a handle too. The lock keeps it in the Chosen List, not at its position.
- While the search or the List Filter hides an Item of the Chosen List, the handles show as
  disabled and nothing reorders.
- A Key with no Item keeps its place in the model.
- The component needs Pinia, as `DragList` does.

## Search and filter

`searchable` shows a search field above each list. The search matches the Label and
`itemKeywords`, as a substring, and ignores case, accents and the kana script. It does not match
`itemDescription`.

`filter` is a List Filter: a function of an Item and its list (`'available'` or `'chosen'`)
that returns `false` to hide the Item. Keep its state, such as a selected group, in your own
refs. The lists run it again when those refs change. A row shows only when it matches the
search **and** `filter` accepts it. These rows are the Visible Items of the list.

- Select all checks only the Visible Items.
- Checks on Items that the search or `filter` hides stay. A Transfer moves them too. The count
  in the header (`2 / 11`) includes them, so the user can see that they exist.
- When a list has no Items, its search clears. The component does not change your `filter`
  state.

The `#filter` slot replaces the search field of each list with your own controls. It shows
whether or not `searchable` is set. Call `setQuery` from it to keep the built-in search.
Bind `fieldProps` to your text field with `v-bind`, so the field controls the list as the
built-in search field does:

- The arrows, `PageUp` and `PageDown` move the Active Option, and `Enter` acts on it.
- `Escape` clears the search. It does not close a dialog around the list.
- A screen reader announces the Active Option.
- On Android, text in an IME composition searches at once, because some keyboards there compose all text.

The field can be a component of your own. Its `focus` event must then pass the native event, because
the list takes the field from that event and writes `aria-activedescendant` on it.

`fieldProps` holds no value, label or placeholder. Give them yourself:

```vue
<script setup lang="ts">
import type { TransferListSide } from '~/components/base/transfer-list/types'

interface User { id: number, name: string, groupId: string }

const groups = [{ id: 'eng', name: 'Engineering' }, { id: 'sales', name: 'Sales' }]
const users: User[] = [{ id: 1, name: 'Aiko', groupId: 'eng' }, { id: 2, name: 'Ben', groupId: 'sales' }]
const members = ref<number[]>([])
const group = reactive<Record<TransferListSide, string | null>>({ available: null, chosen: null })
</script>

<template>
  <TransferList
    v-model="members"
    :items="users"
    item-value="id"
    item-label="name"
    :filter="(u: User, list: TransferListSide) => !group[list] || u.groupId === group[list]"
  >
    <template #filter="{ list, query, setQuery, fieldProps }">
      <Select v-model="group[list]" :items="groups" item-label="name" item-value="id" clearable aria-label="Group" />
      <input
        v-bind="fieldProps"
        type="search"
        aria-label="Search"
        :value="query"
        @input="setQuery(($event.target as HTMLInputElement).value)"
      >
    </template>
  </TransferList>
</template>
```

## Virtual List

`virtual` makes both lists Virtual Lists. Each list renders only its Rendered Rows: the rows in
view and a few on each side. The document then holds some tens of rows, whatever the number of
Items. Use it for more than a few hundred Items.

```vue
<template>
  <TransferList v-model="chosen" virtual :items="products" item-value="id" item-label="name" />
</template>
```

The keyboard, the checks and the Transfers do not change. Three things do:

- **Every row of a list has one height**, 32px by default. That is the height of a row with only
  a Label. Content that is higher is cut. A row with a description is 46px high, so pass
  `:virtual="{ optionHeight: 46 }"`. Measure the height of a row from an item slot, and pass
  it the same way. When `#available-item` and `#chosen-item` give rows of different heights,
  give a height for each list: `:virtual="{ optionHeight: { available: 46, chosen: 32 } }"`. A
  list with no height uses 32px. In development, a warning shows when `itemDescription` is set
  and a list has no `optionHeight`.
- **Each row carries `aria-posinset` and `aria-setsize`**, because a screen reader cannot count
  rows that are not in the document.
- **Only the rendering changes.** Each Transfer and each keystroke of the search still reads
  every Item. The design target is about 10,000 Items in each list.

Four rows render outside the view on each side. If a fast drag of the scrollbar shows a gap,
pass more: `:virtual="{ overscan: 10 }"`.

## Props

| Prop | Type | Default | What it does |
| --- | --- | --- | --- |
| `items` | `I[]` | — *(required)* | Every Item. Its order is the order of the Available List. |
| `itemValue` | `OptionAccessor<I, K>` | the Item | The Key of an Item, which `v-model` holds. A key of the Item or a function. |
| `itemLabel` | `OptionAccessor<I, string>` | the Item | The text of a row, and what the search matches. |
| `itemDescription` | `OptionAccessor<I, string \| undefined>` | — | A second line under the Label. Not searched. |
| `itemDisabled` | `OptionAccessor<I, boolean>` | — | Makes the Item a Locked Item. |
| `itemKeywords` | `OptionAccessor<I, string[]>` | — | Other words that the search matches. Never shown. |
| `availableLabel` | `string` | `transfer_list.available` | The heading and the accessible name of the Available List. |
| `chosenLabel` | `string` | `transfer_list.chosen` | The heading and the accessible name of the Chosen List. |
| `searchable` | `boolean` | `false` | Shows a search field above each list. |
| `filter` | `(item: I, list: TransferListSide) => boolean` | — | A List Filter. Return `false` to hide the Item from that list. |
| `searchPlaceholder` | `string` | `transfer_list.search` | The placeholder of both search fields. |
| `emptyText` | `string` | `transfer_list.empty` | Shown and announced in a list that has no Items. Give it also with an `#empty` slot: a screen reader hears this text. |
| `noMatchText` | `string` | `transfer_list.no_match` | Shown and announced in a list whose search or `filter` hides every Item. As `emptyText`, give it also with an `#empty` slot. |
| `indicator` | `'checkbox' \| 'tick'` | `'checkbox'` | How a row shows that it is checked: a checkbox or a check mark. Both lists use it. A screen reader hears the same in both. No effect in click mode. |
| `mode` | `'check' \| 'click'` | `'check'` | What a click on a row does. `check` checks the row. `click` Transfers it at once. See [Click mode](#click-mode). |
| `chosenCheckable` | `boolean` | `false` | In click mode, gives each row of the Chosen List a checkbox. See [Checks in the Chosen List](#checks-in-the-chosen-list). No effect in `check` mode. |
| `reorderable` | `boolean` | `false` | Lets the user Reorder the Chosen List. See [Reorder](#reorder). |
| `virtual` | `boolean \| { optionHeight?: number \| { available?: number, chosen?: number }, overscan?: number }` | `false` | Makes both lists Virtual Lists. `optionHeight` is one height for both lists, or one for each list. See [Virtual List](#virtual-list). |
| `modelValue` | `K[]` | `[]` | The Keys of the Chosen Items, in the order the Chosen List shows them. |
| `checked` | `Record<TransferListSide, K[]>` | `{ available: [], chosen: [] }` | The Keys of the Checked Items of each list. Optional. Use `v-model:checked` to read the checks, for example to edit all Checked Items at one time. |

A default in `code` is an i18n key in the `common` locale files.

## Events

| Event | Payload | When |
| --- | --- | --- |
| `update:modelValue` | `K[]` | After each Transfer and each Reorder. Checking an Item does not emit. |
| `update:checked` | `Record<TransferListSide, K[]>` | After each check or uncheck, and after a Transfer drops the checks of the Items it moved. In click mode, only for the Chosen List with `chosenCheckable`. |

## Slots

| Slot | Props | Content |
| --- | --- | --- |
| `filter` | `{ list, query, setQuery, fieldProps }` | The area above the rows of each list, in place of the search field. `setQuery(text)` sets the Search Query. Bind `fieldProps` to your text field with `v-bind`, so its keys move the Active Option as in the built-in search field. |
| `item` | `{ item, list, label, description, checked, locked }` | The content of a row in both lists, in place of the Label and the description. The checkbox and the row button stay, and the slot content is the accessible name of the row. `label` and `description` come from `itemLabel` and `itemDescription`. `checked` is `true` when this row is checked, and always `false` in a list with no checks. For the checks of all rows, use `v-model:checked`. |
| `available-item` | same as `item`, with `list: 'available'` | The content of a row in the Available List only. Without it, the Available List uses `item`. |
| `chosen-item` | same as `item`, with `list: 'chosen'` | The content of a row in the Chosen List only. Without it, the Chosen List uses `item`. |
| `empty` | `{ list, query, filtered }` | The content of a list with no rows. `query` is the trimmed Search Query, or `''` when the list has no Items. `filtered` is `true` when the list has Items, but the search or `filter` hides all of them. |

`TransferListSide`, `TransferListMode`, `TransferListFilter` and the slot prop types are exported from
`~/components/base/transfer-list/types`.

## Keyboard

This table is for `check` mode. For the keys that change in click mode, see
[Click mode](#click-mode) and [Checks in the Chosen List](#checks-in-the-chosen-list).

| Key | Where | Action |
| --- | --- | --- |
| `Tab` | Anywhere | Moves through Select all, the search field (or the `#filter` slot) and the list, then the two buttons, then the other list. Each list is one stop, and each Select in its rows is one more. |
| `ArrowDown`, `ArrowUp` | The list or the search field | Moves the Active Option one row. A move does not check a row. |
| `PageDown`, `PageUp` | The list or the search field | Moves the Active Option 10 rows. |
| `Home`, `End` | The list | Moves the Active Option to the first or the last row. In the search field they move the caret. |
| A printable character | The list | Moves the Active Option to the next row whose Label starts with the typed text. |
| `Space`, `Enter` | The list | Checks or unchecks the Active Option. |
| `Enter` | The search field | Checks or unchecks the Active Option. `Space` types a space. The `Enter` that ends an IME composition does nothing to the list. |
| `Shift` + `ArrowDown`, `Shift` + `ArrowUp` | The list | Moves the Active Option and checks the row it reaches. |
| `Shift` + `Space` | The list | Checks the rows from the anchor to the Active Option, and unchecks none. The anchor is the last row you toggled, or reached with `Shift` and an arrow. |
| `Ctrl` + `A` (`⌘` + `A` on Apple) | The list | Checks every Visible Item that is not locked, or unchecks them all when all are checked. |
| `Escape` | The search field | Clears the search. With an empty search it does nothing. |
| `Space` | Select all | Checks or unchecks all Visible Items. |
| `Enter`, `Space` | A button | Transfers the Checked Items. |
| `Alt` + `ArrowDown`, `Alt` + `ArrowUp` | The Chosen List, with `reorderable` | Moves the Active Option one row. See [Reorder](#reorder). |

A list has no Active Option until it gets the focus. The focus then puts it on the first row.
Hover does not move it while the list has no focus. It stays when the focus leaves, so a return
continues from the same row. A new search puts it on the first match. When a Transfer takes its
row away, the row now at its position takes it.

A pointer click anywhere on a row checks it, and `Shift` + click checks the rows from the anchor,
as `Shift` + `Space` does.

A held `Enter`, `Space` or `Ctrl` + `A` acts on the list one time. In click mode, a held `Enter`
therefore Transfers one row, and not each row that takes its place.

Each row that is not locked has a button at its end, with a chevron that points at the other
list. A click on it Transfers that one Item at once. It does not change the check of the row
or of any other row, and the Item arrives unchecked. It shows when the pointer is over the row
or the row is the Active Option. On a device with no hover it always shows. `Tab` does not stop
on it.

## Accessibility

- Each list is a `role="listbox"` with `aria-multiselectable`, named by its heading through
  `aria-labelledby`. The focus stays on the list, and `aria-activedescendant` names the Active
  Option (ADR-0001). Each row is a `role="option"` whose `aria-selected` says whether it is
  checked. A screen reader therefore announces a Checked Item as "selected".
- The checkbox in a row is a picture of `aria-selected`. It is `aria-hidden` and takes no focus.
- A Locked Item has `aria-disabled="true"`. The keyboard reaches it, so a screen reader user
  hears it.
- The search field is a `role="combobox"` with `aria-expanded="true"`. It controls the list
  through `aria-controls` and names the Active Option through `aria-activedescendant`.
- A list with no rows stays in the Tab order and shows its empty text inside the listbox.
- The Select all checkbox shows the list label, and its accessible name is "Select all in"
  the label. It is indeterminate when some, but not all, of the Visible Items are checked.
- The buttons between the lists are named "Move checked items to" the target label. When a list has no
  Checked Item that can move, its button has `aria-disabled="true"` and ignores clicks. It is
  never `disabled`, so the focus stays on it after a Transfer.
- The row button is a pointer shortcut. It has `tabindex="-1"` and `aria-hidden="true"`,
  because an option has no interactive children. Its `title` is "Move" the Label "to" the
  target label, for example "Move Email to Chosen". The keyboard and a screen reader reach the
  same action through `Space` and the Transfer buttons.
- A polite live region announces each Transfer, for example "3 items moved to Chosen".
- While the focus is in a list, its header or its search field, a second region announces how many rows
  the search matches, for example "3 results", or the empty text when the list has no rows. It waits
  until the user stops typing.
- In click mode, a list has no `aria-multiselectable`, and its rows have no `aria-selected`. The
  list and the search field have an `aria-describedby` hint, "Press Enter to move an item to"
  the target label. With `chosenCheckable`, the Chosen List has `aria-multiselectable` and
  `aria-selected` again, and its hint adds "or Space to check it". The header button is named "Move all to" the target label. When the list
  has no Visible Item that it can Transfer, it has `aria-disabled="true"` and ignores clicks.

## Styling

The lists sit in a row from the `md` breakpoint and in a column below it. In a column the
buttons turn their chevrons to point down and up. Each list is `h-64` and scrolls. Give the
TransferList a height, for example `class="h-[32rem]"`, and the lists grow to fill it.

| Hook | Element |
| --- | --- |
| `data-slot="transfer-list"` | The root. |
| `data-slot="transfer-list-pane"` | Each list, with its header and search field. |
| `data-slot="transfer-list-count"` | The count in a list header. |
| `data-slot="transfer-list-filter"` | The area that holds the search field or the `#filter` slot. |
| `data-slot="option"` | A row, the `role="option"` element. |
| `data-slot="transfer-list-option"` | The content of a row: the Label and the description, or an item slot. |
| `data-slot="transfer-list-row-transfer"` | The button at the end of a row. |
| `data-slot="transfer-list-row-hint"` | The chevron at the end of a row, in click mode. |
| `data-slot="transfer-list-reorder-handle"` | The handle at the end of a row of the Chosen List, with `reorderable`. Has `data-disabled` while the list cannot Reorder. |
| `data-slot="transfer-list-reorder-menu"` | The Popover of the menu that the handle opens. |
| `data-slot="transfer-list-transfer-all"` | The button in a list header, in click mode. |
| `data-slot="transfer-list-empty"` | The content of a list with no rows. |
| `data-slot="transfer-list-to-chosen"` | The button that Transfers to the Chosen List. |
| `data-slot="transfer-list-to-available"` | The button that Transfers to the Available List. |
| `data-slot="transfer-list-announcement"` | The live region of a Transfer and a Reorder. |
| `data-slot="list-status"` | The live region of the search, one in each list. |

## Gotchas

- **Without `reorderable`, the user cannot reorder the Chosen List.** Change the order in the
  model yourself, or turn on `reorderable`.
- **Without `virtual`, every row is in the document.** Plan for a few hundred Items, or turn on
  `virtual`.
- **A Virtual List cuts a row that is higher than `optionHeight`.** When the two lists have rows
  of different heights, give `optionHeight` for each list. See [Virtual List](#virtual-list).
- **A row can hold a Select, in a wrapper that stops a press.** Each row is a `role="option"`,
  so the list reads a press on any of its children. Put the Select in an element with
  `@mousedown.stop @click.stop`. Without the wrapper, a press on the Select checks the row and moves
  the focus to the list. Also:
  - The list ignores the keys of the Select. Do not stop them: `Escape` on a closed Select must reach
    a dialog around the list.
  - `Tab` stops at the Select of each row, after the list. With `virtual`, only rows in the
    document have a stop.
  - Give each Select an `aria-label` that names its row. An option hides the role of its
    children, so a screen reader may not show the Select while the user moves through the list.
    The user reaches it with `Tab`.
  - The value of the Select is part of the row text, so a screen reader reads it with the Label.
  - The list does not cut the popup of the Select, because the popup opens at the end of the
    document.
  - Other interactive content, such as a button or a link, is not supported in a row.

  A worked example is in `pages/playground/transfer-list.vue`.
- **The component does not clear the checks you give it.** A list shows and moves only the
  Keys of its own Items that are not Locked. Other Keys stay in `v-model:checked`: the Key of an
  Item that is no longer in `items`, of an Item in the other list, or of a Locked Item. A Key in
  the wrong list shows again when its Item moves into that list. Filter the Keys yourself if that
  matters.
- **Use `v-model:checked`, not `:checked`.** With `:checked` and no `update:checked` listener,
  the component keeps the checks itself and does not write them back to your value. Your value
  then no longer shows the checks.
- **Click mode ignores `checked.available`, and `checked.chosen` unless `chosenCheckable` is
  set.** The component does not show, Transfer or change the Keys you pass there. They show
  again as checks when `mode` changes back to `check`.
- **There are no Groups.** `items` is a flat array.
