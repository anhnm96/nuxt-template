<script setup lang="ts" generic="I, K extends Key = Key">
import type { ListboxIndicator } from '../listbox/ListboxView.vue'
import type { ListStatusSource } from '../listbox/ListStatus.vue'
import type { TransferEmptySlotProps, TransferFieldProps, TransferFilterSlotProps, TransferItemSlotProps, TransferListFilter, TransferListMode, TransferListSide, TransferOption, TransferPaneVirtual } from './types'
import type { ListOption } from '~/composables/useOptionList'
import Button from '~/components/base/button/Button.vue'
import Checkbox from '~/components/base/Checkbox.vue'
import { provideListbox } from '../listbox/context'
import ListboxReorder from '../listbox/ListboxReorder.vue'
import ListboxReorderHandle from '../listbox/ListboxReorderHandle.vue'
import ListboxView from '../listbox/ListboxView.vue'
import ListStatus from '../listbox/ListStatus.vue'
import { useInlineListbox } from '../listbox/useInlineListbox'
import { useListboxReorder } from '../listbox/useListboxReorder'
import { TRANSFER_ALL_ICONS, TRANSFER_ICONS } from './types'

const props = defineProps<{
  /** Which of the two lists this pane shows. The slots get it as `list`. */
  side: TransferListSide
  options: TransferOption<I, K>[]
  label: string
  /** The label of the other list, which a row Transfer moves the Item into. */
  targetLabel: string
  /** Shows the search area. The `#filter` slot of the consumer can replace the field in it. */
  searchable?: boolean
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
  /** Announces a Reorder in the live region that the two lists share. */
  announce: (text: string) => void
}>()

const emit = defineEmits<{
  transfer: [list: TransferListSide, options: TransferOption<I, K>[]]
  /** `keys` is the new order of every Key of `options`. */
  reorder: [keys: K[]]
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
const ACCESSORS = { itemValue: 'key', itemLabel: 'label', itemKeywords: 'keywords', itemDisabled: 'locked' } as const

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
  // The keyboard reaches a Locked Item. See DESIGN.md, "A Locked Item is reachable".
  skipDisabled: false,
  componentName: 'TransferList',
})
const { groups, visibleOptions } = optionList

// A search over a list with no Items can only hide Items that arrive later.
watch(() => props.options.length === 0, (empty) => {
  if (empty) setQuery('')
})

const checkable = computed(() => props.indicator !== 'none')
/** A click checks a row only on its check area. A click on the rest of the row Transfers it. */
const hasCheckArea = computed(() => props.mode === 'click' && checkable.value)

// Over the Visible Items, so Select all checks only what the list shows.
const { isAllSelected, isSomeSelected, canSelectAllItems, selectableItems, toggleSelectAll, selectItem } = useCheckbox({
  items: visibleOptions,
  valueAdapter: (option: PaneOption) => option.key as K,
  canSelectItemFn: option => !option.disabled,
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
 * A cache of the label of the Transfer button for each row. A row formats its label when it first
 * renders, not on each check. A Transfer keeps the cache, and a Virtual List formats only the rows
 * it renders. A change of the locale or of `targetLabel` makes a new cache.
 */
const rowTransferLabel = computed(() => {
  const lang = locale.value
  const list = props.targetLabel
  const cache = new WeakMap<TransferOption<I, K>, string>()
  return (option: TransferOption<I, K>) => {
    let label = cache.get(option)
    if (label === undefined) {
      label = t('transfer_list.move_item_to', { list, item: option.label }, { locale: lang })
      cache.set(option, label)
    }
    return label
  }
})

const pane = useTemplateRef<HTMLElement>('pane')
const listbox = useTemplateRef<{ el: HTMLElement | null }>('listbox')

const { hasFocus, activate, hoverIndex, check, toggleAll, onFocus, onListMousedown, onListKeydown: onListboxKeydown, fieldProps: listFieldProps, onOptionClick } = useInlineListbox({
  list: optionList,
  query,
  root: pane,
  listEl: () => listbox.value?.el,
  multiple: () => checkable.value,
  isCheckable: option => !option.disabled,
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

/** The text of a list with no rows. In a list that has Items, the search or the List Filter hides them. */
const noRowsText = computed(() => props.options.length ? props.noMatchText : props.emptyText)

const statusSource: ListStatusSource = {
  // Each list has its own status, and only the list that the user is in announces it.
  isInUse: () => hasFocus.value,
  query: () => query.value,
  count: () => visibleOptions.value.length,
  loading: () => false,
  emptyText: () => noRowsText.value,
}

/** Transfers one row. A Locked Item stays. */
function transferOne(option: PaneOption) {
  if (!option.disabled) emit('transfer', props.side, [option.item])
}

const reorder = useListboxReorder({
  list: optionList,
  enabled: () => !!props.reorderable,
  // The List Filter runs before the list gets the Items.
  suspended: () => filteredOptions.value.length !== props.options.length,
  activate,
  move(from, to) {
    const keys = props.options.map(o => o.key)
    moveItem(keys, from, to)
    emit('reorder', keys)
  },
})
const { canReorder, reorderTo, openMenu } = reorder

function onListKeydown(event: KeyboardEvent) {
  // The key belongs to a control in a row. The list itself keeps the focus while the user moves in it.
  if (event.target !== event.currentTarget) return
  if (!reorder.handleKeydown(event)) onListboxKeydown(event)
}

// The built-in search field and a field in the `#filter` slot both use this object, so their keys
// and ARIA are the same.
const fieldProps = computed<TransferFieldProps>(() => ({
  ...listFieldProps,
  'aria-controls': listId,
  'aria-describedby': describedBy.value,
}))

provideListbox({
  ...optionList,
  setActiveIndex: hoverIndex,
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
    <div v-if="searchable" class="border-t border-elevated px-3 py-2" data-slot="transfer-list-filter">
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
      :aria-labelledby="labelId"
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
        <ListboxReorderHandle
          v-if="reorderable"
          :label="option.label"
          :disabled="!canReorder"
          slot-name="transfer-list-reorder-handle"
          @click.stop="openMenu(option, $event)"
        />
      </template>
      <template #empty>
        <span data-slot="transfer-list-empty">
          <slot name="empty" :list="side" :query="query.trim()" :filtered="options.length > 0">
            {{ noRowsText }}
          </slot>
        </span>
      </template>
    </ListboxView>
    <!-- status -->
    <ListStatus :source="statusSource" />
    <span v-if="mode === 'click'" :id="hintId" class="sr-only">{{ t(checkable ? 'transfer_list.click_check_hint' : 'transfer_list.click_hint', { list: targetLabel }) }}</span>
    <ListboxReorder
      v-if="reorderable"
      :hint-id="reorderHintId"
      :reorder="reorder"
      :announce="announce"
      menu-slot-name="transfer-list-reorder-menu"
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
