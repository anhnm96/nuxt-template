<script lang="ts">
import type { FilterFn, ListGroup, ListOption, OptionAccessor, OptionAccessors, OptionModel, OptionTypeOf } from '~/composables/useOptionList'
</script>

<script setup lang="ts" generic="I extends Record<string, any>, CK extends keyof I | ((item: I) => any[]) | undefined = undefined, VK extends keyof OptionTypeOf<I, CK> | ((item: OptionTypeOf<I, CK>) => any) | undefined = undefined, M extends boolean = false">
import type { ListboxState } from './ListboxView.vue'
import type { ListStatusSource } from './ListStatus.vue'
import type { VirtualProp } from './useVirtualRows'
import { provideListbox } from './context'
import ListboxReorder from './ListboxReorder.vue'
import ListboxReorderHandle from './ListboxReorderHandle.vue'
import ListboxView from './ListboxView.vue'
import ListStatus from './ListStatus.vue'
import { useInlineListbox } from './useInlineListbox'
import { useListboxReorder } from './useListboxReorder'
import { selectAllRow, useSelectAll } from './useSelectAll'

/**
 * A list of Options that is always in view and holds which of them are selected. For a list that
 * opens from a trigger, use `Select`.
 */
export interface ListboxProps<
  I extends Record<string, any>,
  CK extends keyof I | ((item: I) => any[]) | undefined = undefined,
  VK extends keyof OptionTypeOf<I, CK> | ((item: OptionTypeOf<I, CK>) => any) | undefined = undefined,
  M extends boolean = false,
> {
  /** Options when flat; Groups when `itemChildren` is given. */
  items: I[]
  /** Reads a Group's Options. Every other `item*` accessor except `itemGroup` then reads the children. */
  itemChildren?: CK
  /** Rendered, and matched by the search and by Typeahead. */
  itemLabel?: OptionAccessor<OptionTypeOf<I, CK>, string>
  /** What `v-model` emits. Omit to emit the whole Item — then `itemKey` is required. */
  itemValue?: VK
  /** Identity. Defaults to `itemValue`. */
  itemKey?: OptionAccessor<OptionTypeOf<I, CK>, Key>
  /** The keyboard reaches a disabled Option, but the user cannot change its selection. */
  itemDisabled?: OptionAccessor<OptionTypeOf<I, CK>, boolean>
  /** Other words that the search matches, such as `['US', 'USA']` for "United States". Never rendered. */
  itemKeywords?: OptionAccessor<OptionTypeOf<I, CK>, string[]>
  /** The Group label, read from an element of `items`. */
  itemGroup?: OptionAccessor<I, string>
  /**
   * Whether the user can select several Options. It narrows `v-model` to `V[]` or `V | null`.
   *
   * `M & boolean`, never a bare `M`: the bare form compiles to `type: null`, and `<Listbox multiple>`
   * is then single-select. See ADR-0003. Guarded by `pages/playground/listbox-types.vue`
   * (narrowing) and the bare `multiple` case in `Listbox.spec.ts` (casting).
   */
  multiple?: M & boolean
  /** The id of the `role="listbox"` element. */
  id?: string
  /** Shows a search field above the list. */
  searchable?: boolean
  searchPlaceholder?: string
  /** Replaces the match of the Label and `itemKeywords`. Return a score above 0 to rank the Options. */
  filterFn?: FilterFn<OptionTypeOf<I, CK>>
  emptyText?: string
  /** `items` are not complete yet. A spinner shows while there are none. */
  loading?: boolean
  /** Adds a first Row that selects every enabled Option the search matches. Needs `multiple`. */
  selectAll?: boolean
  selectAllLabel?: string
  /**
   * How a Row shows that it is selected.
   * @defaultValue `checkbox` when `multiple`, otherwise `tick`
   */
  indicator?: 'tick' | 'checkbox'
  /**
   * Lets the user change the order of `items`. Bind `v-model:items`, which gets a new array. Each
   * Option gets a handle: a drag on it moves the Option, and a click on it opens the Reorder menu.
   * `Alt` and an arrow move the Active Option. It does not work with Groups, and not while the
   * search hides an Option or shows the Options in another order. Needs Pinia. See ADR-0025.
   */
  reorderable?: boolean
  /** Renders only the Options in view, for a list of some thousand Options. */
  virtual?: VirtualProp
  disabled?: boolean
  invalid?: boolean
  required?: boolean
  /**
   * Takes the focus on mount: the search field if there is one, otherwise the list. Use it in a
   * Popover, which does not move the focus into its content.
   */
  autofocus?: boolean
}

defineOptions({ inheritAttrs: false })

const props = withDefaults(defineProps<ListboxProps<I, CK, VK, M>>(), {
  items: () => [],
})

const emit = defineEmits<{
  /** The new order, after a Reorder. The array you gave does not change. */
  'update:items': [items: I[]]
  /** The search changed. It gets the text without the spaces around it, as `filterFn` does. */
  'search': [query: string]
}>()

defineSlots<{
  /** The content of an Option, beside the indicator. */
  option?: (props: { option: ListOption<OptionTypeOf<I, CK>>, selected: boolean, active: boolean }) => any
  /** The content of a Group label. */
  group?: (props: { group: ListGroup<OptionTypeOf<I, CK>> }) => any
  /** Replaces `emptyText`. */
  empty?: (props: { query: string }) => any
}>()

type Item = OptionTypeOf<I, CK>
type Model = OptionModel<Item, VK, M>

/** No `default`: the two modes need different ones, and a prop has one. */
const modelValue = defineModel<Model>()

const fallbackId = useId()
const listId = computed(() => props.id ?? fallbackId)
const isMultiple = computed(() => !!props.multiple)
const isGrouped = computed(() => props.itemChildren !== undefined || props.itemGroup !== undefined)
const isReorderable = computed(() => !!props.reorderable && !isGrouped.value)

if (isDev) {
  watch(() => props.reorderable && isGrouped.value, (isRefused) => {
    if (isRefused) console.warn('[Listbox] `reorderable` does not work with `itemChildren` or `itemGroup`, so the user cannot reorder this list.')
  }, { immediate: true })
}

const { t } = useI18n()
/** The texts that are props, each with its default in the language of the app. */
const labels = computed(() => ({
  search: props.searchPlaceholder ?? t('listbox.search'),
  empty: props.emptyText ?? t('listbox.empty'),
  selectAll: props.selectAllLabel ?? t('listbox.select_all'),
}))

const reorderHintId = computed(() => `${listId.value}-reorder-hint`)
const attrs = useAttrs()
const listAttrs = computed(() => {
  const { class: _class, style: _style, ...rest } = attrs
  if (!isReorderable.value) return rest
  return { ...rest, 'aria-describedby': [rest['aria-describedby'], reorderHintId.value].filter(Boolean).join(' ') }
})

/** The field gets the name of the list. A placeholder alone does not say which list it searches. */
const listName = computed(() => nameFromAttrs(attrs))
if (isDev) onMounted(() => warnIfUnnamed('Listbox', listName.value))

const query = ref('')
// Without its field, the user can neither see nor end a search.
watch(() => props.searchable, (isSearchable) => {
  if (!isSearchable) query.value = ''
})
watch(() => query.value.trim(), text => emit('search', text))

const selectedValues = computed<unknown[]>(() => {
  if (isMultiple.value) return (modelValue.value as unknown[] | undefined) ?? []
  return isNullish(modelValue.value) ? [] : [modelValue.value]
})

const list = useOptionList<Item>({
  items: () => props.items,
  // The cast covers `itemValue` and `itemChildren`, which are type parameters here.
  accessors: () => props as OptionAccessors<Item>,
  id: listId,
  query,
  filterFn: () => props.filterFn,
  selectedValues,
  typeahead: true,
  skipDisabled: false,
  componentName: 'Listbox',
  leading: matched => selectAllRow(isMultiple.value && props.selectAll ? labels.value.selectAll : undefined, listId.value, matched),
})
const { allOptions, matchedOptions, groups, visibleOptions, isSelected, keyOfValue } = list
const { isSelectAll, checkedState, withAllToggled } = useSelectAll(list)

const state = computed<ListboxState>(() => {
  if (props.loading && !allOptions.value.length) return 'loading'
  return groups.value.length ? 'options' : 'empty'
})

function setValues(values: unknown[]) {
  modelValue.value = values as Model
}

function toggle(option: ListOption<Item>) {
  if (option.disabled) return
  setValues(isSelected(option)
    ? selectedValues.value.filter(value => keyOfValue(value) !== option.key)
    : [...selectedValues.value, option.value])
}

/** The index of the Selected Option of a single Listbox, or `-1`. */
const selectedIndex = () => isMultiple.value ? -1 : visibleOptions.value.findIndex(isSelected)

const root = useTemplateRef<HTMLElement>('root')
const field = useTemplateRef<HTMLInputElement>('field')
const view = useTemplateRef<{ $el: HTMLElement }>('view')
const listEl = () => state.value === 'loading' ? null : view.value?.$el

const { hasFocus, activate, hoverIndex, check, toggleAll, onFocus, onListMousedown, onListKeydown, fieldProps, onOptionClick } = useInlineListbox<Item>({
  list,
  query,
  root,
  listEl,
  fieldEl: () => field.value,
  multiple: () => isMultiple.value,
  disabled: () => !!props.disabled,
  isCheckable: option => !option.disabled && !isSelectAll(option),
  startIndex: selectedIndex,
  act(option, _part, range) {
    if (isSelectAll(option)) return option.disabled ? undefined : toggleAll()
    if (isMultiple.value) return check(option, range)
    if (!option.disabled) modelValue.value = option.value
  },
  toggle,
  add: options => setValues([...selectedValues.value, ...options.map(option => option.value)]),
  toggleAll: () => setValues(withAllToggled(selectedValues.value)),
})

const statusSource: ListStatusSource = {
  // A list that the user is not in changes with the page, so it stays silent.
  isInUse: () => hasFocus.value,
  query: () => query.value,
  count: () => matchedOptions.value.length,
  loading: () => !!props.loading,
  emptyText: () => labels.value.empty,
}

const reorder = useListboxReorder<Item>({
  list,
  enabled: () => isReorderable.value,
  suspended: () => !!props.disabled,
  activate,
  move(from, to) {
    const items = [...props.items]
    moveItem(items, from, to)
    emit('update:items', items)
  },
})
const { canReorder, reorderTo, openMenu } = reorder

function onKeydown(event: KeyboardEvent) {
  if (!reorder.handleKeydown(event)) onListKeydown(event)
}

provideListbox({
  ...list,
  checkedState,
  setActiveIndex: hoverIndex,
  isUnselectable: () => !!props.disabled,
  onOptionPress: activate,
}, onOptionClick, () => props.virtual)

function focus() {
  const target = props.searchable ? field.value : listEl()
  // A Popover mounts its content before it places it, and a scroll to that place would move the page.
  target?.focus({ preventScroll: true })
}

/** The Selected Option of a single Listbox can be far down, and nothing else shows it. */
function showSelected() {
  const index = selectedIndex()
  if (index !== -1) list.scrollToIndex(index, 'center')
}

onMounted(() => {
  if (props.autofocus) focus()
  showSelected()
  const focusedAtMount = document.activeElement
  watch(state, (_now, before) => {
    if (before !== 'loading') return
    // The list did not exist at the mount. The user can have moved the focus since then.
    if (props.autofocus && document.activeElement === focusedAtMount) focus()
    // The search field can have the focus since before the Options arrived.
    if (root.value?.contains(document.activeElement)) onFocus()
    showSelected()
  }, { flush: 'post' })
})
</script>

<template>
  <div
    ref="root"
    class="listbox inline-listbox"
    :class="[$attrs.class, invalid && 'invalid', disabled && 'disabled']"
    :style="($attrs.style as any)"
    data-slot="listbox-root"
  >
    <!-- search -->
    <div v-if="searchable" class="shrink-0 border-b border-elevated p-2" data-slot="listbox-search">
      <input
        ref="field"
        v-model="query"
        v-bind="{ ...listName, ...fieldProps }"
        type="search"
        autocomplete="off"
        class="inputtext"
        :size="1"
        :aria-controls="state === 'loading' ? undefined : listId"
        :placeholder="labels.search"
        :disabled="disabled"
      >
    </div>
    <!-- options -->
    <ListboxView
      :id="listId"
      ref="view"
      :tabindex="disabled || state === 'loading' ? undefined : 0"
      :aria-disabled="disabled || undefined"
      :aria-invalid="invalid || undefined"
      :aria-required="required || undefined"
      :aria-busy="loading || undefined"
      v-bind="listAttrs"
      :state="state"
      :groups="groups"
      :query="query.trim()"
      :empty-text="labels.empty"
      :indicator="indicator ?? (isMultiple ? 'checkbox' : 'tick')"
      :multiselectable="isMultiple"
      :reorderable="canReorder"
      @focus="onFocus"
      @keydown="onKeydown"
      @mousedown="onListMousedown"
      @reorder="reorderTo"
    >
      <!-- No `v-if` on the slots: each render of this component would then render every Row. -->
      <template #option="slotProps">
        <slot name="option" v-bind="slotProps">
          <span class="truncate" :title="slotProps.option.label">{{ slotProps.option.label }}</span>
        </slot>
        <ListboxReorderHandle
          v-if="isReorderable"
          :label="slotProps.option.label"
          :disabled="!canReorder"
          @click.stop="openMenu(slotProps.option, $event)"
        />
      </template>
      <template #group="slotProps">
        <slot name="group" v-bind="slotProps" />
      </template>
      <template #empty="slotProps">
        <slot name="empty" v-bind="slotProps" />
      </template>
    </ListboxView>
    <!-- status -->
    <ListStatus :source="statusSource" />
    <ListboxReorder
      v-if="isReorderable"
      :hint-id="reorderHintId"
      :reorder="reorder"
      :count="items.length"
    />
  </div>
</template>
