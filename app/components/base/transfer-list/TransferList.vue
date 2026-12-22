<script lang="ts">
import type { OptionAccessor } from '~/composables/useOptionList'
</script>

<script setup lang="ts" generic="I, K extends Key = Key">
import type { ListboxIndicator } from '../listbox/ListboxView.vue'
import type { TransferEmptySlotProps, TransferFilterSlotProps, TransferItemSlotProps, TransferListFilter, TransferListMode, TransferListSide, TransferOption, TransferPaneVirtual, TransferVirtualProp } from './types'
import Button from '~/components/base/button/Button.vue'
import { readAccessor, readKey } from '~/composables/useOptionList'
import { DEFAULT_HEIGHTS } from '../listbox/useVirtualRows'
import TransferListPane from './TransferListPane.vue'
import { TRANSFER_ICONS } from './types'

export interface TransferListProps<I, K extends Key = Key> {
  /** Every Item, in the order the Available List shows them. */
  items: I[]
  /** The Key of an Item, which `v-model` holds. Omit it when the Items are Keys themselves. */
  itemValue?: OptionAccessor<I, K>
  /** Shown, and matched by the search. Omit it when the Items are strings. */
  itemLabel?: OptionAccessor<I, string>
  /** A second line under the Label. The search does not match it. */
  itemDescription?: OptionAccessor<I, string | undefined>
  /** Makes the Item a Locked Item: it stays in the list it is in. */
  itemDisabled?: OptionAccessor<I, boolean>
  /** Other words that the search matches as well as the Label. Never shown. */
  itemKeywords?: OptionAccessor<I, string[]>
  /** The heading and the accessible name of the Available List. */
  availableLabel?: string
  /** The heading and the accessible name of the Chosen List. */
  chosenLabel?: string
  /** Shows a search field above each list. The `#filter` slot shows that area too. */
  searchable?: boolean
  /**
   * A List Filter. It runs for each Item of each list, and a list shows only the Items that
   * match the search and that it accepts. Read your own refs in it; the lists update when they
   * change.
   */
  filter?: TransferListFilter<I>
  searchPlaceholder?: string
  /** Shown in a list that has no Items. */
  emptyText?: string
  /** Shown in a list whose search or List Filter hides every Item. */
  noMatchText?: string
  /**
   * Makes both lists Virtual Lists. All rows of a list must have the same height: `true` uses
   * 32px, the height of a row with no description. Give `optionHeight` for a higher row, or
   * `optionHeight: { available, chosen }` when the rows of the two lists differ.
   */
  virtual?: TransferVirtualProp
  /**
   * How a row shows that it is checked: a checkbox or a check mark. Both lists use it. In
   * `click` mode a list has no checks and shows neither. `chosenCheckable` always shows a
   * checkbox.
   * @defaultValue 'checkbox'
   */
  indicator?: Exclude<ListboxIndicator, 'none'>
  /**
   * What a click on a row does. `check` checks the Item, and the buttons between the lists
   * Transfer the Checked Items. `click` Transfers the Item at once, and a button in the header of
   * each list Transfers all its Visible Items that are not Locked Items. In `click` mode the lists
   * have no checks, unless `chosenCheckable` gives them to the Chosen List.
   * @defaultValue 'check'
   */
  mode?: TransferListMode
  /**
   * In `click` mode, gives each row of the Chosen List a checkbox, for example to edit the
   * Chosen Items in bulk. A click on the checkbox, or `Space`, checks the row. A click on the
   * rest of the row, or `Enter`, still Transfers it. No effect in `check` mode.
   */
  chosenCheckable?: boolean
  /**
   * Lets the user Reorder the Chosen List. Each row gets a handle: a drag on it moves the row,
   * and a click on it opens the Reorder menu. `Alt` and an arrow move the Active Option. A Reorder
   * writes `v-model`. The Chosen List cannot Reorder while its search or List Filter hides an
   * Item.
   */
  reorderable?: boolean
}

const props = withDefaults(defineProps<TransferListProps<I, K>>(), { indicator: 'checkbox', mode: 'check' })

defineSlots<{
  /** Replaces the search field of each list, for example with a group select and a search field. */
  'filter'?: (props: TransferFilterSlotProps) => any
  /**
   * Replaces the Label and the description of a row in both lists. The checkbox and the row
   * button stay.
   */
  'item'?: (props: TransferItemSlotProps<I>) => any
  /** Replaces `#item` in the Available List only. */
  'available-item'?: (props: TransferItemSlotProps<I, 'available'>) => any
  /** Replaces `#item` in the Chosen List only. */
  'chosen-item'?: (props: TransferItemSlotProps<I, 'chosen'>) => any
  'empty'?: (props: TransferEmptySlotProps) => any
}>()

/**
 * The Keys of the Chosen Items, in the order the Chosen List shows them. Keys with no Item stay
 * in it untouched. See ADR-0024.
 */
const model = defineModel<K[]>({ default: () => [] })

const SIDES = ['available', 'chosen'] as const satisfies readonly TransferListSide[]
const OTHER = { available: 'chosen', chosen: 'available' } as const satisfies Record<TransferListSide, TransferListSide>

/** The `optionHeight` that `virtual` gives the list `side`, or `undefined` when it gives none. */
function optionHeightOf({ optionHeight }: Exclude<TransferVirtualProp, boolean>, side: TransferListSide) {
  return typeof optionHeight === 'object' ? optionHeight[side] : optionHeight
}

/**
 * The `virtual` of one list, with its own `optionHeight`. Equal values keep the object, so a
 * render of this component with an inline `virtual` does not render the pane again. ListboxView
 * keeps its own heights by value, so this saves only the pane render.
 */
function listVirtual(side: TransferListSide) {
  return computed<TransferPaneVirtual | undefined>((previous) => {
    const { virtual } = props
    if (!virtual || virtual === true) return virtual
    const optionHeight = optionHeightOf(virtual, side)
    const { overscan } = virtual
    const isEqual = typeof previous === 'object' && previous.optionHeight === optionHeight && previous.overscan === overscan
    return isEqual ? previous : { optionHeight, overscan }
  })
}

const virtuals = { available: listVirtual('available'), chosen: listVirtual('chosen') }

if (import.meta.dev) {
  const LIST_NAMES = { available: 'the Available List', chosen: 'the Chosen List' } as const satisfies Record<TransferListSide, string>
  // The lists with no `optionHeight`, as the text of the warning, or `''`. A given height does not
  // warn: the consumer can mean 32px.
  const missingHeightText = () => {
    const { virtual } = props
    if (!virtual || !props.itemDescription) return ''
    const lists = virtual === true ? SIDES : SIDES.filter(side => optionHeightOf(virtual, side) === undefined)
    if (lists.length === SIDES.length) return 'both lists'
    return lists[0] ? LIST_NAMES[lists[0]] : ''
  }
  watch(missingHeightText, (which) => {
    if (which) console.warn(`[TransferList] \`itemDescription\` makes a row higher than ${DEFAULT_HEIGHTS.optionHeight}px, the default of \`virtual\`. Give \`optionHeight\` for ${which}, or a Virtual List cuts each row.`)
  }, { immediate: true })
}

/**
 * The indicator of each list. A list with no checks has none: every list in `check` mode has
 * checks, and with `chosenCheckable` the Chosen List. `chosenCheckable` always gives a checkbox,
 * because a check mark shows nothing to click on an unchecked row.
 */
const indicators = computed<Record<TransferListSide, ListboxIndicator>>(() => {
  if (props.mode === 'check') return { available: props.indicator, chosen: props.indicator }
  return { available: 'none', chosen: props.chosenCheckable ? 'checkbox' : 'none' }
})

function hasChecks(side: TransferListSide) {
  return indicators.value[side] !== 'none'
}

const { t } = useI18n()

const labels = computed<Record<TransferListSide, string>>(() => ({
  available: props.availableLabel ?? t('transfer_list.available'),
  chosen: props.chosenLabel ?? t('transfer_list.chosen'),
}))
const paneTexts = computed(() => ({
  searchPlaceholder: props.searchPlaceholder ?? t('transfer_list.search'),
  emptyText: props.emptyText ?? t('transfer_list.empty'),
  noMatchText: props.noMatchText ?? t('transfer_list.no_match'),
}))

const options = computed<TransferOption<I, K>[]>(() => props.items.map(item => ({
  item,
  key: readKey(item, { itemValue: props.itemValue }) as K,
  label: String(readAccessor<I, unknown>(item, props.itemLabel, item)),
  description: readAccessor<I, string | undefined>(item, props.itemDescription, undefined),
  keywords: readAccessor<I, string[] | undefined>(item, props.itemKeywords, undefined) ?? [],
  locked: !!readAccessor<I, boolean>(item, props.itemDisabled, false),
})))

const optionByKey = computed(() => new Map(options.value.map(o => [o.key, o])))

const listOptions = computed<Record<TransferListSide, TransferOption<I, K>[]>>(() => {
  const chosenKeys = new Set(model.value)
  return {
    available: options.value.filter(o => !chosenKeys.has(o.key)),
    // Model order, not `items` order. The Set also drops a Key that the model holds twice.
    chosen: [...chosenKeys].flatMap(key => optionByKey.value.get(key) ?? []),
  }
})

/**
 * The Keys of the Checked Items of each list. Optional: without `v-model:checked`, the component
 * keeps them itself. Each write assigns a new object, so a consumer gets each change. The
 * component never writes the side of a list that has no checks.
 */
const checked = defineModel<Record<TransferListSide, K[]>>('checked', {
  default: () => ({ available: [], chosen: [] }),
})

/**
 * What a list with no checks gets as its checks. The list never writes it. One array for all
 * renders, so the pane does not get a new prop and does not render again.
 */
const NO_CHECKS: K[] = []

function setChecked(side: TransferListSide, keys: K[]) {
  checked.value = { ...checked.value, [side]: keys }
}

/** The Checked Items that a Transfer from each list takes. No Locked Item is in them. */
const transferable = computed(() => {
  const pick = (from: TransferListSide) => {
    const set = new Set(checked.value[from])
    return listOptions.value[from].filter(o => set.has(o.key) && !o.locked)
  }
  return { available: pick('available'), chosen: pick('chosen') }
})

const announcement = ref('')

function announce(text: string) {
  // Empty the region first. A screen reader may not read the same text again.
  announcement.value = ''
  nextTick(() => {
    announcement.value = text
  })
}

/**
 * Writes the order of the Chosen List into the model. `keys` holds only Keys that have an Item.
 * A Key with no Item keeps its place in the model. A Key that the model holds twice is written
 * once: the Chosen List shows it once, so it has one place to keep. See ADR-0024.
 */
function reorder(keys: K[], moved: K) {
  const shown = new Set(keys)
  let shownIndex = 0
  model.value = [...new Set(model.value)].map(key => shown.has(key) ? keys[shownIndex++]! : key)
  const option = optionByKey.value.get(moved)
  if (!option) return
  announce(t('transfer_list.reordered', { item: option.label, position: keys.indexOf(moved) + 1, count: keys.length }))
}

/** Transfers `options` out of the list `from`. The model is written one time. */
function transfer(from: TransferListSide, options: TransferOption<I, K>[] = transferable.value[from]) {
  const keys = new Set(options.map(o => o.key))
  if (!keys.size) return
  model.value = from === 'available'
    ? [...model.value, ...keys]
    : model.value.filter(k => !keys.has(k))
  if (hasChecks(from)) {
    const kept = checked.value[from].filter(k => !keys.has(k))
    // Write only on a change. A Transfer of an unchecked row must not emit `update:checked`.
    if (kept.length !== checked.value[from].length) setChecked(from, kept)
  }
  announce(t('transfer_list.moved', { count: keys.size, list: labels.value[OTHER[from]] }, keys.size))
}
</script>

<template>
  <div class="flex min-h-0 flex-col items-stretch gap-3 md:flex-row" data-slot="transfer-list">
    <template v-for="side in SIDES" :key="side">
      <!--
        The slots are always passed, not under `v-if`. A conditional slot makes the slots dynamic,
        and Vue then renders both lists again on each render of this component. A slot that
        renders nothing lets the list show its own fallback.
      -->
      <TransferListPane
        :checked="hasChecks(side) ? checked[side] : NO_CHECKS"
        :side="side"
        :options="listOptions[side]"
        :label="labels[side]"
        :target-label="labels[OTHER[side]]"
        :searchable="searchable"
        :custom-filter="!!$slots.filter"
        :filter="filter"
        :virtual="virtuals[side].value"
        :indicator="indicators[side]"
        :mode="mode"
        :reorderable="reorderable && side === 'chosen'"
        v-bind="paneTexts"
        @update:checked="setChecked(side, $event)"
        @transfer="transfer"
        @reorder="reorder"
      >
        <template #filter="slotProps">
          <slot name="filter" v-bind="slotProps" />
        </template>
        <!-- The slot of the list comes first. When it renders nothing, `#item` renders. -->
        <template #item="slotProps">
          <slot v-if="slotProps.list === 'available'" name="available-item" v-bind="slotProps" list="available">
            <slot name="item" v-bind="slotProps" />
          </slot>
          <slot v-else name="chosen-item" v-bind="slotProps" list="chosen">
            <slot name="item" v-bind="slotProps" />
          </slot>
        </template>
        <template #empty="slotProps">
          <slot name="empty" v-bind="slotProps" />
        </template>
      </TransferListPane>
      <!--
        The buttons sit between the lists in the document, so the Tab order follows the layout.
        `click` mode has no buttons here. The checks of `chosenCheckable` are for the consumer, not
        for a Transfer.
      -->
      <!-- actions -->
      <div v-if="side === 'available' && mode === 'check'" class="flex flex-row items-center justify-center gap-2 md:flex-col">
        <!--
          aria-disabled, not disabled: a Transfer empties the list of Checked Items, and a
          disabled button would drop the focus to the page.
        -->
        <Button
          v-for="from in SIDES"
          :key="from"
          class="btn-text btn-icon rounded-full"
          :icon="TRANSFER_ICONS[from]"
          :aria-label="t('transfer_list.move_to', { list: labels[OTHER[from]] })"
          :aria-disabled="transferable[from].length ? 'false' : 'true'"
          :data-slot="`transfer-list-to-${OTHER[from]}`"
          @click="transfer(from)"
        />
      </div>
    </template>
    <!-- announcement -->
    <span class="sr-only" aria-live="polite" data-slot="transfer-list-announcement">{{ announcement }}</span>
  </div>
</template>
