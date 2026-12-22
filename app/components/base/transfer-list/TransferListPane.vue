<script setup lang="ts" generic="I, K extends Key = Key">
import type { ListboxIndicator } from '../listbox/ListboxView.vue'
import type { TransferEmptySlotProps, TransferFieldProps, TransferFilterSlotProps, TransferItemSlotProps, TransferListFilter, TransferListMode, TransferListSide, TransferOption, TransferPaneVirtual } from './types'
import type { ListOption } from '~/composables/useOptionList'
import Button from '~/components/base/button/Button.vue'
import Checkbox from '~/components/Checkbox.vue'
import { provideListbox } from '../listbox/context'
import ListboxView from '../listbox/ListboxView.vue'
import { useInlineListbox } from '../listbox/useInlineListbox'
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
  virtual?: TransferPaneVirtual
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
const { groups, visibleOptions, activeIndex, activeOption, activeDescendantId, navigate } = optionList

// A search over a list with no Items can only hide Items that arrive later.
watch(() => props.options.length === 0, (empty) => {
  if (empty) setQuery('')
})

const isLocked = (option: PaneOption) => option.item.locked

const checkable = computed(() => props.indicator !== 'none')
/** A click checks a row only on its check area. A click on the rest of the row Transfers it. */
const hasCheckArea = computed(() => props.mode === 'click' && checkable.value)

// Over the Visible Items, so Select all checks only what the list shows.
const { isAllSelected, isSomeSelected, canSelectAllItems, selectableItems, toggleSelectAll, selectItem } = useCheckbox({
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

const { activate, hoverIndex, check, toggleAll, onFocus, onListMousedown, onListKeydown: onListboxKeydown, fieldProps: listFieldProps, onOptionClick } = useInlineListbox({
  list: optionList,
  query,
  root: pane,
  listEl: () => listbox.value?.$el,
  multiple: () => checkable.value,
  isCheckable: option => !isLocked(option),
  // In `click` mode the main action on a row is a Transfer. The check area only checks the row, and
  // so does `Space` in a list with checks.
  act(option, part, range) {
    if (props.mode === 'click' && part === 'row') transferOne(option)
    else check(option, range)
  },
  // `selectItem` never checks a Locked Item.
  toggle: option => selectItem(option),
  add: (options) => {
    checked.value = [...checked.value, ...options.map(o => o.key as K)]
  },
  toggleAll: toggleSelectAll,
})

/** Transfers one row. A Locked Item stays. */
function transferOne(option: PaneOption) {
  if (!isLocked(option)) emit('transfer', props.side, [option.item])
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
    if (activeOption.value) reorderTo(activeOption.value.key, activeIndex.value + (event.key === 'ArrowDown' ? 1 : -1))
    return
  }
  onListboxKeydown(event)
}

// The built-in search field and a field in the `#filter` slot both use this object, so their keys
// and ARIA are the same.
const fieldProps = computed<TransferFieldProps>(() => ({
  ...listFieldProps.value,
  'aria-controls': listId,
  'aria-describedby': describedBy.value,
}))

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
    class="inline-listbox flex min-h-0 flex-1 flex-col rounded-lg border border-elevated"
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
      <slot name="filter" v-bind="{ list: side, query, setQuery, fieldProps }">
        <input
          v-model="query"
          v-bind="fieldProps"
          type="search"
          class="inputtext w-full"
          :placeholder="searchPlaceholder"
          :aria-label="t('transfer_list.search_in', { list: label })"
        >
      </slot>
    </div>
    <!-- options -->
    <ListboxView
      :id="listId"
      ref="listbox"
      class="h-64 max-h-none max-w-none min-w-0 flex-auto overscroll-auto rounded-b-lg border-t border-elevated outline-none focus-visible:ring-2 focus-visible:ring-primary"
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
        -->
        <span
          v-if="reorderable"
          aria-hidden="true"
          class="hit-area-e-2 hit-area-y-1.5 pointer-events-auto flex shrink-0 cursor-grab items-center self-stretch px-1 text-muted select-none hover:text-bold data-disabled:cursor-not-allowed data-disabled:opacity-40 data-disabled:hover:text-muted"
          :title="rowReorderLabel(option.item)"
          :data-disabled="canReorder ? undefined : ''"
          data-reorder-handle
          data-slot="transfer-list-reorder-handle"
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
    </ListboxView>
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
