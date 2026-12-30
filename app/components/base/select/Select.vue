<script lang="ts">
import type { ButtonHTMLAttributes } from 'vue'
import type { OptionListProps, OptionListSlots, PopupListProps, PopupListSlots, SearchFieldProps, SelectionProps } from '~/components/base/listbox/props'
import type { ListOption, OptionAccessors, OptionModel, OptionTypeOf } from '~/composables/list/useOptionList'
</script>

<script setup lang="ts" generic="I extends Record<string, any>, CK extends keyof I | ((item: I) => any[]) | undefined = undefined, VK extends keyof OptionTypeOf<I, CK> | ((item: OptionTypeOf<I, CK>) => any) | undefined = undefined, M extends boolean = false">
import type { ActionHandle } from './context'
import type { ListStatusSource } from '~/components/base/listbox/ListStatus.vue'
import { provideListbox } from '~/components/base/listbox/context'
import { provideSelectContext, SEARCH_FIELD } from './context'
import SelectControl from './SelectControl.vue'
import SelectPopup from './SelectPopup.vue'
import { useSelect } from './useSelect'

export interface SelectProps<
  I extends Record<string, any>,
  CK extends keyof I | ((item: I) => any[]) | undefined = undefined,
  VK extends keyof OptionTypeOf<I, CK> | ((item: OptionTypeOf<I, CK>) => any) | undefined = undefined,
  M extends boolean = false,
> extends OptionListProps<I, CK, VK>, SelectionProps<M>, SearchFieldProps, PopupListProps {
  /** Separator for the default joined display when `multiple`. */
  separator?: string
  /**
   * The most Labels the trigger shows when `multiple`. A count such as `+3` stands for the
   * rest, and it stays in view when the Labels are truncated. Omit to show every Label.
   */
  maxLabels?: number
  /**
   * Attributes for the trigger button, for example `{ trigger: 'py-1 text-sm' }`. `class` on the
   * Select goes to the control box. Keep the right padding: it holds the chevron. See README,
   * "Gotchas".
   */
  pt?: Pt<{ trigger: ButtonHTMLAttributes }>
}

type Item = OptionTypeOf<I, CK>
type Model = OptionModel<Item, VK, M>

defineOptions({ inheritAttrs: false })

const props = withDefaults(defineProps<SelectProps<I, CK, VK, M>>(), {
  items: () => [],
  separator: ', ',
})

const emit = defineEmits<{
  /**
   * The Search Query changed. It gets the text without the spaces around it, as `filterFn` does. The
   * popup resets the Search Query when it closes, and that fires it too, with an empty text.
   */
  search: [query: string]
  /** The focus entered the control. */
  focus: []
  /** The focus left the control. A move between the trigger and the popup does not fire it. */
  blur: []
}>()

const slots = defineSlots<OptionListSlots<Item> & PopupListSlots & {
  /** Replaces the label of the trigger. `option` is `options[0] ?? null`. */
  value?: (props: { modelValue: Model | undefined, option: ListOption<Item> | null, options: ListOption<Item>[], unresolvedCount: number }) => any
  /** Replaces the search field. `query` is the ref, so bind `query.value`. */
  search?: (props: { query: Ref<string>, listboxId: string, activeDescendantId: string | undefined }) => any
  /** Adds a Row after the Options. Put a `SelectAction` in it. */
  action?: (props: { active: boolean, query: string }) => any
}>()

/**
 * Set by the `SelectAction` in the `#action` slot. The `#action` slot adds the Row, and this
 * handle gives the Row its state and its handler. See DESIGN.md — "Action Row".
 */
const action = shallowRef<ActionHandle | null>(null)

/**
 * Whether the `#action` slot exists. `slots` is not reactive, so a computed over it would not see
 * a `<template v-if>` slot come or go. Vue updates `slots` before `onBeforeUpdate`, and state set
 * there renders in the same update.
 */
const hasActionSlot = ref(!!slots.action)
onBeforeUpdate(() => {
  hasActionSlot.value = !!slots.action
})

/**
 * No `default`: the two modes would need different ones (`null` vs `[]`), and a prop can only
 * carry one. Undefined is normalised where it is read instead, which also means an
 * uncontrolled Select starts genuinely empty rather than with a fabricated value.
 */
const modelValue = defineModel<Model>()

const isOpen = ref(false)
const fallbackId = useId()
const selectId = computed(() => props.id ?? fallbackId)
const listboxId = computed(() => `${selectId.value}-listbox`)

const isMultiple = computed(() => !!props.multiple)

const { t } = useI18n()
/** The texts that are props, each with its default in the language of the app. */
const labels = computed(() => ({
  placeholder: props.placeholder ?? t(isMultiple.value ? 'listbox.placeholder_multiple' : 'listbox.placeholder'),
  search: props.searchPlaceholder ?? t('listbox.search'),
  empty: props.emptyText ?? t('listbox.empty'),
  clear: props.clearLabel ?? t('listbox.clear'),
  selectAll: props.selectAllLabel ?? t('listbox.select_all'),
}))

const selection = useOptionSelection(modelValue, () => isMultiple.value)
const { selectedValues } = selection

const canClear = computed(() =>
  !!props.clearable && !props.disabled && selectedValues.value.length > 0)

const select = useSelect<Item>({
  items: () => props.items,
  // `props` is reactive, so an accessor that changes at runtime stays reactive. The cast
  // covers `itemValue` and `itemChildren`, which are type parameters here.
  accessors: () => props as OptionAccessors<Item>,
  id: selectId,
  isOpen,
  searchable: () => props.searchable,
  filterFn: () => props.filterFn,
  externalFilter: () => props.externalFilter,
  disabled: () => props.disabled,
  loading: () => props.loading,
  loadMore: () => props.loadMore,
  canClear: () => canClear.value,
  onClear,
  selectedValues,
  selectAll: () => isMultiple.value && props.selectAll ? labels.value.selectAll : undefined,
  action: () => hasActionSlot.value ? { disabled: action.value?.disabled ?? false } : null,
  onSelect,
  multiple: () => isMultiple.value,
})

watch(() => select.query.value.trim(), text => emit('search', text))

/** What `ListStatus` announces. The control mounts it, so it is in the document before the popup. */
const statusSource: ListStatusSource = {
  isInUse: () => isOpen.value,
  query: () => select.query.value,
  count: () => select.matchedOptions.value.length,
  loading: () => !!props.loading || select.isLoadingMore.value,
  emptyText: () => labels.value.empty,
}

/** Resolvable Selected Options — 0..1 when single, 0..n when multiple. */
const selectedOptions = computed(() => select.allOptions.value.filter(select.isSelected))
/**
 * The convenience for the single case. The `#value` slot has one signature for both modes —
 * `options` is 0..1 when single and 0..n when multiple — because a slot whose props changed
 * shape with `multiple` would be the one thing genuinely harder to type here.
 */
const selectedOption = computed(() => selectedOptions.value[0] ?? null)

/**
 * Selected Values with no matching Item. Counted by distinct Key, so a Value the parent
 * happened to pass twice cannot inflate it. With `itemKey` and `itemValue` such a Value has no Key,
 * so it counts by itself.
 *
 * Rendered rather than hidden: joining only the resolved labels under-reports the selection
 * while `items` is still arriving, and the form would then submit more than the trigger
 * admits to. Only reachable when `multiple` — a single Select resolves all-or-nothing and
 * falls through to the placeholder instead.
 */
const unresolvedCount = computed(() => {
  const resolvedKeys = new Set(selectedOptions.value.map(option => option.key))
  const withoutKey = new Set(selectedValues.value.filter(value => !isNullish(value) && select.keyOfValue(value) === null))
  return select.selectedKeys.value.size - resolvedKeys.size + withoutKey.size
})
const resolving = computed(() => unresolvedCount.value > 0 && !!props.loading)

const shownOptions = computed(() => props.maxLabels === undefined
  ? selectedOptions.value
  : selectedOptions.value.slice(0, Math.max(0, props.maxLabels)))
const displayLabel = computed(() => shownOptions.value.map(o => o.label).join(props.separator))
/** Selected Values that the trigger does not name: past `maxLabels`, or not yet resolved. */
const moreCount = computed(() =>
  selectedOptions.value.length - shownOptions.value.length + unresolvedCount.value)

function onSelect(option: ListOption<Item>) {
  if (select.isAction(option)) {
    // Before the close: the handler may read what the slot rendered for the Search Query.
    action.value?.run()
    isOpen.value = false
    return
  }
  if (select.isSelectAll(option)) return selection.setValues(select.withAllToggled(selectedValues.value))
  selection.select(option, select.keyOfValue)
  // With `multiple` the popup stays open — selecting is not committing there.
  if (!isMultiple.value) isOpen.value = false
}

/**
 * `SelectControl` owns click-to-open, so the blocked state has to reach the Popover as
 * `disabled`: guarding only `useSelect.open()` would block the keyboard while letting a
 * mouse click through.
 */
const isBlockedOrDisabled = computed(() => props.disabled || select.isBlocked.value)

const controlRef = useTemplateRef('controlRef')

/**
 * A bare `Popover` rather than a `Dropdown`: the Trigger pattern's keyboard fights the
 * `aria-activedescendant` model (ADR-0001), and `SelectControl` supplies its own
 * `aria-haspopup`, `aria-expanded` and `data-slot`. See ADR-0013.
 */
const popoverRef = useTemplateRef('popoverRef')

useControlFocus({
  contains: el => isNodeInside(controlRef.value?.$el, el) || !!popoverRef.value?.contains(el),
  onFocus: () => emit('focus'),
  onBlur: () => emit('blur'),
})

function onClear() {
  selection.setValues([])
  // The clear button unmounts the moment there is nothing to clear, so focus would land on
  // <body> and the keyboard user would lose their place in the form. While a searchable popup is
  // open, their place is the search field.
  nextTick(() => {
    const field = isOpen.value && props.searchable
      ? popoverRef.value?.popoverEl?.querySelector<HTMLElement>(SEARCH_FIELD)
      : undefined
    ;(field ?? controlRef.value?.triggerRef)?.focus()
  })
}

function onTriggerClick(toggleShow: () => void) {
  // Safari, and Firefox on macOS, do not focus a button on a click. The keys would then go nowhere.
  controlRef.value?.triggerRef?.focus()
  toggleShow()
}

// Without its field, the user can neither see nor end a search, and the focus would go with the field.
watch(() => props.searchable, (isSearchable) => {
  if (isSearchable || !isOpen.value) return
  select.query.value = ''
  controlRef.value?.triggerRef?.focus()
})

provideSelectContext({
  select,
  action,
  // A getter, so `multiple` stays live without widening the context type to a ref.
  get multiple() {
    return isMultiple.value
  },
  listboxId,
  triggerId: selectId,
  loading: computed(() => !!props.loading),
  searchable: computed(() => !!props.searchable),
  searchPlaceholder: computed(() => labels.value.search),
  emptyText: computed(() => labels.value.empty),
})

provideListbox(select, onSelect, () => props.virtual)

if (isDev) {
  onMounted(() => warnIfUnnamed('Select', controlNameAttrs(selectId.value)))
}

defineExpose({
  toggleShow: (value?: boolean) => popoverRef.value?.toggleShow(value),
})
</script>

<template>
  <Popover
    ref="popoverRef"
    v-model:open="isOpen"
    placement="bottom-start"
    :disabled="isBlockedOrDisabled"
    slot-name="select"
  >
    <template #default="{ toggleShow }">
      <SelectControl
        :id="selectId"
        ref="controlRef"
        :listbox-id="listboxId"
        :is-open="isOpen"
        :searchable="searchable"
        :disabled="disabled"
        :invalid="invalid"
        :required="required"
        :loading="loading"
        :blocked="select.isBlocked.value"
        :can-clear="canClear"
        :resolving="resolving"
        :active-descendant-id="select.activeDescendantId.value"
        :clear-label="labels.clear"
        :status-source="statusSource"
        :pt="pt"
        v-bind="$attrs"
        @click="onTriggerClick(toggleShow)"
        @clear="onClear"
        @keydown="select.handleKeydown"
      >
        <slot
          name="value"
          :model-value="modelValue"
          :option="selectedOption"
          :options="selectedOptions"
          :unresolved-count="unresolvedCount"
        >
          <template v-if="selectedOptions.length">
            <span v-if="displayLabel" class="truncate">{{ displayLabel }}</span>
            <span v-if="moreCount" class="shrink-0 text-muted" data-slot="select-more">+{{ moreCount }}</span>
          </template>
          <span v-else class="select-placeholder truncate">{{ labels.placeholder }}</span>
        </slot>
      </SelectControl>
    </template>

    <template #popover>
      <SelectPopup>
        <template v-if="$slots.search" #search="slotProps">
          <slot name="search" v-bind="slotProps" />
        </template>
        <template v-if="$slots.option" #option="slotProps">
          <slot name="option" v-bind="slotProps" />
        </template>
        <template v-if="$slots.group" #group="slotProps">
          <slot name="group" v-bind="slotProps" />
        </template>
        <template v-if="$slots.empty" #empty="slotProps">
          <slot name="empty" v-bind="slotProps" />
        </template>
        <template v-if="$slots.loading" #loading>
          <slot name="loading" />
        </template>
        <template v-if="$slots.action" #action="slotProps">
          <slot name="action" v-bind="slotProps" />
        </template>
      </SelectPopup>
    </template>
  </Popover>
</template>
