<script setup lang="ts" generic="I, K extends Key = Key">
import type { ListboxClickPart } from '../listbox/context'
import type { ListboxIndicator } from '../listbox/Listbox.vue'
import type { TransferEmptySlotProps, TransferFilterSlotProps, TransferItemSlotProps, TransferListFilter, TransferListMode, TransferListSide, TransferOption, TransferVirtualProp } from './types'
import type { ListOption } from '~/composables/useOptionList'
import Button from '~/components/base/button/Button.vue'
import Checkbox from '~/components/Checkbox.vue'
import { provideListbox } from '../listbox/context'
import Listbox from '../listbox/Listbox.vue'
import TransferListReorderMenu from './TransferListReorderMenu.vue'
import { TRANSFER_ALL_ICONS, TRANSFER_ICONS } from './types'

const props = defineProps<{
  /** Which of the two lists this pane shows. The slots get it as `list`. */
  side: TransferListSide
  options: TransferOption<I, K>[]
  label: string
  /** The label of the other list, which a row Transfer moves the Item into. */
  targetLabel: string
  searchable?: boolean
  /**
   * The consumer gave the `#filter` slot. The parent always passes the slot, so the slot itself
   * cannot tell.
   */
  customFilter?: boolean
  filter?: TransferListFilter<I>
  searchPlaceholder: string
  emptyText: string
  noMatchText: string
  virtual?: TransferVirtualProp
  /**
   * `none` gives the list no checks. In `click` mode a row of a list with checks has two actions.
   * A click on the check area, or `Space`, checks the row. A click on the rest of the row, or
   * `Enter`, Transfers it.
   */
  indicator: ListboxIndicator
  /** In `click` mode, a click or `Enter` on a row Transfers it. */
  mode: TransferListMode
  /** Each row gets a handle that drags the row and opens the Reorder menu. `Alt` and an arrow move the Active Option. */
  reorderable?: boolean
}>()

const emit = defineEmits<{
  transfer: [list: TransferListSide, options: TransferOption<I, K>[]]
  /** `keys` is the new order of every Key of `options`. `moved` is the Key of the row that moved. */
  reorder: [keys: K[], moved: K]
}>()

defineSlots<{
  filter?: (props: TransferFilterSlotProps) => any
  item?: (props: TransferItemSlotProps<I>) => any
  empty?: (props: TransferEmptySlotProps) => any
}>()

/**
 * The Keys of the Checked Items. It can hold Keys of Items that the search or the List Filter
 * hides, and a Transfer moves those too.
 */
const checked = defineModel<K[]>('checked', { required: true })

type PaneOption = ListOption<TransferOption<I, K>>

// Each Option holds a TransferOption, and its Value is the Key, so `checked` is the selection.
const ACCESSORS = { itemValue: 'key', itemLabel: 'label', itemKeywords: 'keywords' } as const

const { t, locale } = useI18n()
const id = useId()
const listId = `${id}-listbox`
const labelId = `${id}-label`
const hintId = `${id}-hint`
// Made one time, so the header Checkbox gets the same object on each render and does not render again.
const LABEL_TEXT_PROPS = { class: 'font-medium', id: labelId }

const query = ref('')

function setQuery(value: string) {
  query.value = value
}

// `filter` reads the consumer's own state, and this computed tracks it.
const filteredOptions = computed(() => {
  const { filter, side } = props
  return filter ? props.options.filter(o => filter(o.item, side)) : props.options
})

const optionList = useOptionList<TransferOption<I, K>>({
  items: filteredOptions,
  accessors: ACCESSORS,
  id,
  query,
  selectedValues: checked,
  typeahead: true,
  componentName: 'TransferList',
})
const { groups, visibleOptions, activeKey, activeIndex, activeDescendantId, nav, navigate, firstEnabledIndex } = optionList

// A search over a list with no Items can only hide Items that arrive later.
watch(() => props.options.length === 0, (empty) => {
  if (empty) setQuery('')
})

const isLocked = (option: PaneOption) => option.item.locked

const checkable = computed(() => props.indicator !== 'none')
/** A click checks a row only on its check area. A click on the rest of the row Transfers it. */
const hasCheckArea = computed(() => props.mode === 'click' && checkable.value)

// Over the Visible Items, so Select all checks only what the list shows.
const { isAllSelected, isSomeSelected, canSelectAllItems, selectableItems, toggleSelectAll, isItemChecked, selectItem } = useCheckbox({
  items: visibleOptions,
  valueAdapter: (option: PaneOption) => option.key as K,
  canSelectItemFn: option => !isLocked(option),
  selectedItems: checked,
})

/** Transfers the Visible Items, with no Locked Item. `canSelectAllItems` says whether there are any. */
function transferAll() {
  if (canSelectAllItems.value) emit('transfer', props.side, selectableItems.value.map(o => o.item))
}

const transferAllLabel = computed(() => t('transfer_list.move_all_to', { list: props.targetLabel }))
const reorderHintId = `${id}-reorder-hint`
const describedBy = computed(() => [
  props.mode === 'click' && hintId,
  props.reorderable && reorderHintId,
].filter(Boolean).join(' ') || undefined)

const checkedCount = computed(() => {
  const set = new Set(checked.value)
  return props.options.filter(o => set.has(o.key)).length
})

/**
 * A cache of the label `key` for each row, with the Label of the row as `item`. A row formats
 * its label when it first renders, not on each check. A Transfer keeps the cache, and a Virtual
 * List formats only the rows it renders. A change of the locale or of `params` makes a new cache.
 */
function rowLabels(key: string, params: () => Record<string, string> = () => ({})) {
  return computed(() => {
    const lang = locale.value
    const shared = params()
    const cache = new WeakMap<TransferOption<I, K>, string>()
    return (option: TransferOption<I, K>) => {
      let label = cache.get(option)
      if (label === undefined) {
        label = t(key, { ...shared, item: option.label }, { locale: lang })
        cache.set(option, label)
      }
      return label
    }
  })
}

const rowTransferLabel = rowLabels('transfer_list.move_item_to', () => ({ list: props.targetLabel }))
const rowReorderLabel = rowLabels('transfer_list.reorder_item')

const pane = useTemplateRef<HTMLElement>('pane')
const listbox = useTemplateRef<{ $el: HTMLElement }>('listbox')
const { focused: hasFocus } = useFocusWithin(pane)

/**
 * The Active Option follows the first match of the search until the user moves it. A parent
 * that filters `items` late then cannot leave it on a stale Option. See DESIGN.md.
 */
let followsFirst = false

function moveToFirst() {
  const index = firstEnabledIndex()
  if (visibleOptions.value[index]?.key !== activeKey.value) navigate(index)
}

function onUserMove() {
  followsFirst = false
}

// A new search gives new Visible Options, and the watcher below moves the Active Option.
watch(query, (value) => {
  followsFirst = !!value.trim()
})

// A Transfer, or a change of the List Filter, can take the Active Option away. The Option that is
// now at its position takes its place, so a keyboard user can continue from there.
watch(visibleOptions, (now, before) => {
  if (followsFirst && query.value.trim()) {
    // Without the focus there is no Active Option to follow, and a search must not make one.
    if (activeKey.value !== null || hasFocus.value) moveToFirst()
    return
  }
  if (activeKey.value === null || activeIndex.value !== -1) return
  const position = before.findIndex(option => option.key === activeKey.value)
  navigate(Math.min(position, now.length - 1))
})

/** The list starts with no Active Option. Focus gives it one, and a return keeps it. */
function onFocus() {
  if (activeIndex.value === -1) navigate(firstEnabledIndex())
}

/** Without a scroll: a scroll under the pointer would move another row under it. */
function activate(index: number) {
  optionList.setActiveIndex(index)
  onUserMove()
}

// Only the focus gives the list an Active Option. Without it, the `:hover` style shows the row.
function hoverIndex(index: number) {
  if (hasFocus.value && index !== activeIndex.value) activate(index)
}

/** The Key of the Option that the user last toggled, or reached with `Shift` and an arrow. A range starts here. */
let anchor: Key | null = null

// `selectItem` never checks a Locked Item, so no caller needs to test for one.
function toggle(option: PaneOption) {
  selectItem(option)
  if (!isLocked(option)) anchor = option.key
}

/** Checks every Option from the anchor to `option`, and unchecks none. The anchor stays. */
function checkRange(option: PaneOption) {
  const options = visibleOptions.value
  const to = options.indexOf(option)
  const at = anchor === null ? -1 : options.findIndex(o => o.key === anchor)
  const from = at === -1 ? to : at
  const range = options.slice(Math.min(from, to), Math.max(from, to) + 1)
    .filter(o => !isLocked(o) && !isItemChecked(o))
  if (range.length) checked.value = [...checked.value, ...range.map(o => o.key as K)]
  if (at === -1 && !isLocked(option)) anchor = option.key
}

function toggleAll() {
  toggleSelectAll()
  anchor = null
}

/** Transfers one row. A Locked Item stays. */
function transferOne(option: PaneOption) {
  if (!isLocked(option)) emit('transfer', props.side, [option.item])
}

/** Checks or unchecks the row. With `range`, checks the rows from the anchor to it and unchecks none. */
function check(option: PaneOption, range = false) {
  if (range) checkRange(option)
  else toggle(option)
}

/**
 * What the main action on a row does: a Transfer in `click` mode, otherwise a check. The main
 * action is a click on a row, `Enter` in the list or the search field, or `Space` in a list with
 * no checks. A click on the check area of a row in `click` mode only checks the row.
 */
function actOn(option: PaneOption, range = false) {
  if (props.mode === 'click') transferOne(option)
  else check(option, range)
}

function activeOption(): PaneOption | undefined {
  return visibleOptions.value[activeIndex.value]
}

function actOnActive() {
  const option = activeOption()
  if (option) actOn(option)
}

/**
 * A move needs the whole list on screen. With a search or a List Filter, a row could pass
 * hidden rows, and the user could not see where it lands.
 */
const canReorder = computed(() => !!props.reorderable && visibleOptions.value.length === props.options.length)

/**
 * Reorders the row with `key` to the index `to` in `options`, for a drag, the menu and the keys.
 * After the parent writes the new order, the Active Option goes to the row and the list scrolls
 * to it.
 */
function reorderTo(key: Key, to: number) {
  const keys = props.options.map(o => o.key)
  if (!canReorder.value || !moveItem(keys, keys.indexOf(key as K), clamp(to, 0, keys.length - 1))) return
  emit('reorder', keys, key as K)
  nextTick(() => {
    const index = visibleOptions.value.findIndex(o => o.key === key)
    if (index !== -1) navigate(index)
  })
}

const reorderMenuOpen = ref(false)
/**
 * The row that opened the Reorder menu, its index in `options`, and its handle. `null` until the
 * first open, and the menu mounts then. It stays after a close, so the closing menu keeps its label.
 */
const reorderMenu = shallowRef<{ option: PaneOption, index: number, anchor: HTMLElement } | null>(null)

/**
 * A press on the handle makes its row the Active Option. The press does not reach the row: the
 * row cancels `mousedown`, and a cancelled `mousedown` starts no drag.
 */
function onHandlePress(option: PaneOption) {
  activate(visibleOptions.value.indexOf(option))
}

/**
 * The menu acts on the row that opened it. The row is kept here, so a move of the Active Option
 * does not render the closed menu again. `canReorder` makes the Visible Items all the Items, so
 * the index in the Visible Items is also the index in `options`. A click with no press, such as
 * one from assistive technology, also makes the row the Active Option.
 */
function openReorderMenu(option: PaneOption, event: MouseEvent) {
  if (!canReorder.value) return
  const index = visibleOptions.value.indexOf(option)
  activate(index)
  reorderMenu.value = { option, index, anchor: event.currentTarget as HTMLElement }
  reorderMenuOpen.value = true
}

function onMenuReorder(to: number) {
  if (reorderMenu.value) reorderTo(reorderMenu.value.option.key, to)
}

function onListKeydown(event: KeyboardEvent) {
  if (props.reorderable && event.altKey && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
    event.preventDefault()
    const option = activeOption()
    if (option) reorderTo(option.key, activeIndex.value + (event.key === 'ArrowDown' ? 1 : -1))
    return
  }
  const mod = event.ctrlKey || event.metaKey
  if (event.key === ' ' || event.key === 'Enter') {
    // Typeahead keeps Space inside a buffer, for a Label of two words.
    if (event.key === ' ' && nav.isTyping()) return nav.handleKeydown(event)
    event.preventDefault()
    // A list with checks checks on `Space`. In `click` mode, `Enter` still Transfers.
    if (event.key !== ' ' || !checkable.value) return actOnActive()
    const option = activeOption()
    if (option) check(option, event.shiftKey)
    return
  }
  if (mod && !event.altKey && event.key.toLowerCase() === 'a') {
    event.preventDefault()
    // Without checks, one key must not Transfer every Item. The key does nothing there.
    if (checkable.value) toggleAll()
    return
  }
  // Without checks, the list has no range. `Shift` and an arrow only move the Active Option.
  if (checkable.value && event.shiftKey && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
    event.preventDefault()
    nav.move(event.key === 'ArrowDown' ? 1 : -1, false)
    onUserMove()
    const option = activeOption()
    if (!option || isLocked(option)) return
    if (!isItemChecked(option)) selectItem(option)
    anchor = option.key
    return
  }
  if (nav.handleKeydown(event)) onUserMove()
}

/** The keys that the field gives to the list. The field keeps the others for its text. */
const FIELD_LIST_KEYS = new Set(['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp'])

function onFieldKeydown(event: KeyboardEvent) {
  if (event.key === 'Enter') {
    event.preventDefault()
    return actOnActive()
  }
  if (event.key === 'Escape' && query.value) {
    // The search has text, so `Escape` clears it and does not close a dialog around the list.
    event.preventDefault()
    event.stopPropagation()
    return setQuery('')
  }
  if (FIELD_LIST_KEYS.has(event.key) && !event.shiftKey && nav.handleKeydown(event)) onUserMove()
}

function onOptionClick(option: PaneOption, event?: MouseEvent, part?: ListboxClickPart) {
  // The press moved the Active Option already. A click with no press, such as one from
  // assistive technology, must move it too.
  activate(visibleOptions.value.indexOf(option))
  if (part === 'check') check(option, event?.shiftKey)
  else actOn(option, event?.shiftKey)
}

// The row's own press comes first, so `onFocus` finds its Active Option. See DESIGN.md, "The focus
// stays on the list" and "Where the Active Option goes".
function onListMousedown() {
  if (!hasFocus.value) listbox.value?.$el.focus({ preventScroll: true, focusVisible: false })
}

provideListbox({
  ...optionList,
  setActiveIndex: hoverIndex,
  isUnselectable: isLocked,
  onOptionPress: activate,
}, onOptionClick, () => props.virtual)
</script>

<template>
  <section
    ref="pane"
    class="flex min-h-0 flex-1 flex-col rounded-lg border border-elevated"
    data-slot="transfer-list-pane"
  >
    <!-- header -->
    <div class="flex items-center justify-between gap-2 px-3 py-2.5">
      <div class="flex min-w-0 items-center gap-1">
        <Checkbox
          v-if="checkable"
          :label="label"
          :aria-label="t('select_all_in', { name: label })"
          :indeterminate="isSomeSelected"
          :model-value="isAllSelected"
          :disabled="!canSelectAllItems"
          :label-text-props="LABEL_TEXT_PROPS"
          @change="toggleAll"
        />
        <span v-else v-bind="LABEL_TEXT_PROPS" class="truncate">{{ label }}</span>
        <!--
          aria-disabled, not disabled: a Transfer of all the Visible Items leaves none to Transfer,
          and a disabled button would drop the focus to the page.
        -->
        <Button
          v-if="mode === 'click'"
          class="btn-text btn-icon -my-1 rounded-full"
          :icon="TRANSFER_ALL_ICONS[side]"
          :aria-label="transferAllLabel"
          :title="transferAllLabel"
          :aria-disabled="canSelectAllItems ? 'false' : 'true'"
          data-slot="transfer-list-transfer-all"
          @click="transferAll"
        />
      </div>
      <span class="rounded-full border border-elevated px-2 py-0.5 text-xs font-medium tabular-nums" data-slot="transfer-list-count">
        {{ checkedCount ? `${checkedCount} / ${options.length}` : options.length }}
      </span>
    </div>
    <!-- search -->
    <div v-if="customFilter || searchable" class="border-t border-elevated px-3 py-2" data-slot="transfer-list-filter">
      <!-- One object: Vue does not camelize slot props, so `:set-query` would arrive as `set-query`. -->
      <slot name="filter" v-bind="{ list: side, query, setQuery }">
        <!-- A combobox that is always expanded, so the arrows and `Enter` reach the list. See DESIGN.md. -->
        <input
          v-model="query"
          type="search"
          role="combobox"
          aria-expanded="true"
          aria-autocomplete="list"
          class="inputtext w-full"
          :aria-controls="listId"
          :aria-activedescendant="activeDescendantId"
          :aria-describedby="describedBy"
          :placeholder="searchPlaceholder"
          :aria-label="t('transfer_list.search_in', { list: label })"
          @focus="onFocus"
          @keydown="onFieldKeydown"
        >
      </slot>
    </div>
    <!-- options -->
    <Listbox
      :id="listId"
      ref="listbox"
      class="h-64 max-h-none max-w-none min-w-0 flex-auto rounded-b-lg border-t border-elevated outline-none focus-visible:ring-2 focus-visible:ring-primary"
      tabindex="0"
      :labelled-by="labelId"
      :aria-activedescendant="activeDescendantId"
      :aria-describedby="describedBy"
      :state="visibleOptions.length ? 'options' : 'empty'"
      :groups="groups"
      :indicator="indicator"
      :check-area="hasCheckArea"
      :multiselectable="checkable"
      :reorderable="canReorder"
      @focus="onFocus"
      @keydown="onListKeydown"
      @mousedown="onListMousedown"
      @reorder="reorderTo"
    >
      <template #option="{ option, selected }">
        <span class="min-w-0 flex-1" data-slot="transfer-list-option">
          <slot name="item" :item="option.item.item" :list="side" :label="option.label" :description="option.item.description" :checked="selected" :locked="option.item.locked">
            <span class="flex flex-col">
              <span class="leading-tight font-medium">{{ option.label }}</span>
              <span v-if="option.item.description" class="text-xs text-muted">{{ option.item.description }}</span>
            </span>
          </slot>
        </span>
        <template v-if="!option.item.locked">
          <!-- In `click` mode the row itself is the action, so the chevron is only a picture. -->
          <span v-if="mode === 'click'" aria-hidden="true" class="transfer-row-icon -my-1 flex shrink-0 p-1" data-slot="transfer-list-row-hint">
            <Icon v-bind="TRANSFER_ICONS[side]" />
          </span>
          <!--
            A pointer shortcut. An Option has no interactive children, so the button is hidden from a
            screen reader. See DESIGN.md, "The row button is a pointer shortcut".
          -->
          <button
            v-else
            type="button"
            tabindex="-1"
            aria-hidden="true"
            class="transfer-row-icon btn btn-text -my-1 shrink-0 rounded-full p-1"
            :title="rowTransferLabel(option.item)"
            data-slot="transfer-list-row-transfer"
            @click.stop="transferOne(option)"
          >
            <Icon v-bind="TRANSFER_ICONS[side]" />
          </button>
        </template>
        <!--
          A pointer control, as the row button is: the keyboard Reorders a row with `Alt` and an
          arrow. A drag starts here, and a click opens the Reorder menu. See DESIGN.md, "Reordering".
          The hit area also covers `py-1.5` and `pe-2` of `.select-option`. A Locked Item can
          Reorder, so the handle takes pointer events in its row, which takes none.
          `.stop` keeps the press from the row and does not stop the drag: `DragItem` listens for
          `mousedown` on the handle itself, and a stop does not cancel other listeners of the
          same element. A listener that `DragItem` put on an ancestor would lose the press.
        -->
        <span
          v-if="reorderable"
          aria-hidden="true"
          class="hit-area-e-2 hit-area-y-1.5 pointer-events-auto flex shrink-0 cursor-grab items-center self-stretch px-1 text-muted select-none hover:text-bold data-disabled:cursor-not-allowed data-disabled:opacity-40 data-disabled:hover:text-muted"
          :title="rowReorderLabel(option.item)"
          :data-disabled="canReorder ? undefined : ''"
          data-reorder-handle
          data-slot="transfer-list-reorder-handle"
          @mousedown.stop="onHandlePress(option)"
          @click.stop="openReorderMenu(option, $event)"
        >
          <Icon name="mdi:drag-vertical" />
        </span>
      </template>
      <template #empty>
        <span data-slot="transfer-list-empty">
          <slot name="empty" :list="side" :query="query.trim()" :filtered="options.length > 0">
            {{ options.length ? noMatchText : emptyText }}
          </slot>
        </span>
      </template>
    </Listbox>
    <span v-if="mode === 'click'" :id="hintId" class="sr-only">{{ t(checkable ? 'transfer_list.click_check_hint' : 'transfer_list.click_hint', { list: targetLabel }) }}</span>
    <span v-if="reorderable" :id="reorderHintId" class="sr-only">{{ t('transfer_list.reorder_hint') }}</span>
    <TransferListReorderMenu
      v-if="reorderable && reorderMenu"
      v-model:open="reorderMenuOpen"
      :anchor="reorderMenu.anchor"
      :label="rowReorderLabel(reorderMenu.option.item)"
      :index="reorderMenu.index"
      :count="options.length"
      @reorder="onMenuReorder"
    />
  </section>
</template>

<style scoped>
/*
 * The Active Option shows only while the pane has the focus. It stays when the focus leaves, so a
 * return continues from it. Without the focus, hover does not move it, so `:hover` shows the row.
 */
[data-slot='transfer-list-pane']:not(:focus-within) :deep(.select-option[data-active]) {
  background-color: transparent;
}

[data-slot='transfer-list-pane']:not(:focus-within) :deep(.select-option:not([data-disabled]):hover) {
  background-color: var(--color-list-item-bg);
}

/* Devices with no hover always show the row button. */
@media (hover: hover) {
  :deep(.transfer-row-icon) {
    opacity: 0;
  }

  :deep(.select-option:hover .transfer-row-icon),
  [data-slot='transfer-list-pane']:focus-within :deep(.select-option[data-active] .transfer-row-icon) {
    opacity: 1;
  }
}
</style>
