<script lang="ts">
import type { InputHTMLAttributes } from 'vue'
import type { AutocompleteModel } from './useAutocomplete'
import type { FilterFn, OptionAccessor, OptionAccessors, OptionTypeOf } from '~/composables/useOptionList'
</script>

<script setup lang="ts" generic="I extends Record<string, any>, CK extends keyof I | ((item: I) => any[]) | undefined = undefined, VK extends keyof OptionTypeOf<I, CK> | ((item: OptionTypeOf<I, CK>) => any) | undefined = undefined">
import type { ListStatusSource } from '~/components/base/listbox/ListStatus.vue'
import type { VirtualProp } from '~/components/base/listbox/useVirtualRows'
import { provideListbox } from '~/components/base/listbox/context'
import AutocompleteControl from './AutocompleteControl.vue'
import AutocompletePopup from './AutocompletePopup.vue'
import { provideAutocompleteContext } from './context'
import { useAutocomplete } from './useAutocomplete'

export interface AutocompleteProps<
  I extends Record<string, any>,
  CK extends keyof I | ((item: I) => any[]) | undefined = undefined,
  VK extends keyof OptionTypeOf<I, CK> | ((item: OptionTypeOf<I, CK>) => any) | undefined = undefined,
> {
  /** Options when flat; Groups when `itemChildren` is given. */
  items: I[]
  /**
   * Reads a Group's Options. Passing it switches `items` from Options to Groups, and every
   * other `item*` accessor then keys off the *children*.
   */
  itemChildren?: CK
  /** Rendered, matched against by the Query, and echoed into the input when an Option wins. */
  itemLabel?: OptionAccessor<OptionTypeOf<I, CK>, string>
  /** What `v-model` emits. Omit to emit the whole Item — then `itemKey` is required. */
  itemValue?: VK
  /** Identity. Defaults to `itemValue`, which is why the common case needs no Key at all. */
  itemKey?: OptionAccessor<OptionTypeOf<I, CK>, Key>
  itemDisabled?: OptionAccessor<OptionTypeOf<I, CK>, boolean>
  /** Other words that the default filter matches, such as `['US', 'USA']` for "United States". Never rendered. */
  itemKeywords?: OptionAccessor<OptionTypeOf<I, CK>, string[]>
  /**
   * The Group label, read from an element of `items`: the Option itself when flat, the Group
   * object when nested. Omit for an ungrouped Autocomplete.
   */
  itemGroup?: OptionAccessor<I, string>
  id?: string
  placeholder?: string
  /**
   * A Dirty Query survives Abandon and stands as the value, which the consumer reads as
   * `modelValue ?? query`. See CONTEXT.md — Freeform.
   *
   * A plain `boolean`, deliberately: it changes no model's type, so none of ADR-0003's
   * generic-prop casting applies here.
   */
  freeform?: boolean
  /**
   * Whether typing highlights the first Option whose Label *starts with* the Query, making
   * `Enter` commit it. Defaults to `!freeform` — auto-highlighting in Freeform is how `Enter`
   * commits a suggestion the user was ignoring.
   *
   * It needs `default: undefined` below, and that line is load-bearing. A `boolean` prop
   * compiles to `type: Boolean`, and Vue's Boolean casting turns an *absent* prop into
   * `false` unless the options object has a `default` key — which would make "not set"
   * indistinguishable from "off", so the `!freeform` fallback could never fire. Same casting
   * rule as ADR-0003, biting from the same direction as Select's rejected `filterFn: false`.
   * Guarded by the `autoHighlight` cases in `AutocompleteState.spec.ts`.
   */
  autoHighlight?: boolean
  /**
   * How an Option is matched against the Query. Return `true` or `false`, or a score: a number
   * above 0 keeps the Option and ranks it, best first. Defaults to a substring match on the
   * Label and `itemKeywords` that ignores case and accents, in the order of `items`.
   */
  filterFn?: FilterFn<OptionTypeOf<I, CK>>
  /**
   * The parent narrows `items` itself (server-side search); render them untouched. Debouncing
   * belongs to the parent too — see README, "Async".
   */
  externalFilter?: boolean
  emptyText?: string
  clearable?: boolean
  clearLabel?: string
  toggleLabel?: string
  /** The options list is not yet authoritative. Does not disable the control. */
  loading?: boolean
  /**
   * Loads the next page into `items` when the user reaches the end of the list, by the
   * keyboard, the pointer or a scroll. Return a promise: the list shows a spinner row until
   * it settles. The component asks one time for each end of the list, so a page that adds
   * nothing ends the requests until the Query or `items` change. See README, "Loading more".
   */
  loadMore?: () => unknown
  disabled?: boolean
  invalid?: boolean
  required?: boolean
  /**
   * Renders only the Options in view, for a list of some thousand Options. Every Option then
   * has one height and the list does not follow the width of its Labels. See README,
   * "Virtual list".
   */
  virtual?: VirtualProp
  /**
   * Attributes for the input, for example `{ input: 'py-1 text-sm' }`. `class` on the
   * Autocomplete goes to the control box. Keep the right padding: it holds the chevron. See
   * README, "Gotchas".
   */
  pt?: Pt<{ input: InputHTMLAttributes }>
}

defineOptions({ inheritAttrs: false })

const props = withDefaults(defineProps<AutocompleteProps<I, CK, VK>>(), {
  items: () => [],
  // Keeps "not set" distinguishable from "off". See the prop's note — without the key, Vue
  // casts the absent prop to `false` and the `!freeform` default is unreachable.
  autoHighlight: undefined,
})

/**
 * No `default`: an uncontrolled Autocomplete starts genuinely empty rather than with a
 * fabricated value. Null means "no Option is chosen", which in Freeform is the normal state
 * for a value the consumer reads off `query` instead.
 */
const modelValue = defineModel<AutocompleteModel<OptionTypeOf<I, CK>, VK>>()

/**
 * The Query — see CONTEXT.md. Modelled rather than internal, because in Freeform it carries
 * the value, and because a consumer running a server search needs to watch it. It never
 * resets on close: it is the input's visible text, not a filter.
 */
const query = defineModel<string>('query', { default: '' })

const isOpen = ref(false)
const fallbackId = useId()
const autocompleteId = computed(() => props.id ?? fallbackId)
const listboxId = computed(() => `${autocompleteId.value}-listbox`)

const autocomplete = useAutocomplete<OptionTypeOf<I, CK>>({
  items: () => props.items,
  // `props` is reactive, so an accessor that changes at runtime stays reactive. The cast
  // covers `itemValue` and `itemChildren`, which are type parameters here.
  accessors: () => props as OptionAccessors<OptionTypeOf<I, CK>>,
  id: autocompleteId,
  isOpen,
  query,
  filterFn: () => props.filterFn,
  externalFilter: () => props.externalFilter,
  freeform: () => props.freeform,
  autoHighlight: () => props.autoHighlight,
  loading: () => props.loading,
  loadMore: () => props.loadMore,
  disabled: () => props.disabled,
  selectedValue: () => modelValue.value,
  onValueChange: value => (modelValue.value = value as AutocompleteModel<OptionTypeOf<I, CK>, VK>),
})

const { t } = useI18n()
/** The texts that are props, each with its default in the language of the app. */
const labels = computed(() => ({
  placeholder: props.placeholder ?? t('listbox.search'),
  empty: props.emptyText ?? t('listbox.empty'),
  clear: props.clearLabel ?? t('listbox.clear'),
  toggle: props.toggleLabel ?? t('listbox.show_options'),
}))

/** What `ListStatus` announces. The control mounts it, so it is in the document before the popup. */
const statusSource: ListStatusSource = {
  isInUse: () => isOpen.value,
  // With a Selected Option, the Query is its Label and not a search.
  query: () => autocomplete.hasValue.value ? '' : query.value,
  count: () => autocomplete.visibleOptions.value.length,
  loading: () => !!props.loading,
  emptyText: () => labels.value.empty,
}

const controlRef = useTemplateRef('controlRef')

/**
 * Restores the (A) invariant whenever the Value changes from outside — an initial model, a
 * form reset, or an Item that only resolves once `items` arrive. `commit` and `abandon`
 * already write both halves, so for the component's own writes this is a no-op.
 */
watch(autocomplete.selectedOption, (option) => {
  if (option && option.label !== query.value) query.value = option.label
}, { immediate: true })

/**
 * Opening a filled field selects its text, so the next keystroke replaces the Label instead
 * of appending to it. Deferred a tick: the input may not have focus yet when a chevron click
 * opens the popup.
 */
watch(isOpen, async (open) => {
  if (!open || !autocomplete.hasValue.value) return
  await nextTick()
  controlRef.value?.selectAll()
})

const canClear = computed(() =>
  !!props.clearable && !props.disabled && (autocomplete.hasValue.value || !!query.value))

function onInputClick() {
  // Already open: repositioning the Active Option here would move the highlight out from
  // under a user who only wanted the caret.
  if (isOpen.value) return
  autocomplete.open('selected-or-none')
}

function onToggle() {
  if (isOpen.value) return autocomplete.close()
  autocomplete.open('selected-or-none')
  controlRef.value?.focus()
}

function onClear() {
  autocomplete.clear()
  controlRef.value?.focus()
}

/**
 * Close *before* Abandon, and the order is the whole point.
 *
 * Blur fires on `mousedown`; `Popover`'s click-outside fires on `click`. Abandoning first
 * would therefore restore the Last Commit while the popup is still open, and the list would
 * visibly flip from "No results" to every Option in the gap between the two events.
 * `AutocompletePopup` freezes what it draws once closed, which covers the rest of the window —
 * the leave transition, during which this handler's own model writes land.
 *
 * Every pointer gesture *inside* the control prevents `mousedown`, so a blur here is always a
 * genuine exit and closing is always right.
 */
function onBlur() {
  autocomplete.close()
  autocomplete.abandon()
}

provideAutocompleteContext({
  autocomplete,
  listboxId,
  isOpen,
  triggerId: autocompleteId,
  emptyText: computed(() => labels.value.empty),
})

provideListbox(autocomplete, option => autocomplete.commit(option), () => props.virtual)

if (isDev) {
  onMounted(() => warnIfUnnamed('Autocomplete', controlNameAttrs(autocompleteId.value)))
}

defineExpose({
  focus: () => controlRef.value?.focus(),
  /** The Last Commit, for a consumer that needs to know what Abandon would restore. */
  lastCommit: autocomplete.lastCommit,
})
</script>

<template>
  <!--
    A Field Popover: the input keeps the keyboard and the focus throughout. A bare `Popover`
    merges nothing onto its reference, so it neither toggles on click nor moves focus — which
    is the whole of what this component used to switch off one prop at a time. Focus never
    enters the Popover, so its restore never runs. See ADR-0013.
  -->
  <Popover
    v-model:open="isOpen"
    placement="bottom-start"
    :disabled="disabled"
    slot-name="autocomplete"
  >
    <AutocompleteControl
      :id="autocompleteId"
      ref="controlRef"
      :listbox-id="listboxId"
      :query="query"
      :is-open="isOpen"
      :placeholder="labels.placeholder"
      :disabled="disabled"
      :invalid="invalid"
      :required="required"
      :loading="loading"
      :can-clear="canClear"
      :listbox-is-rendered="autocomplete.listboxIsRendered.value"
      :active-descendant-id="autocomplete.activeDescendantId.value"
      :clear-label="labels.clear"
      :toggle-label="labels.toggle"
      :status-source="statusSource"
      :pt="pt"
      v-bind="$attrs"
      @input="autocomplete.handleInput"
      @open="onInputClick"
      @blur="onBlur"
      @clear="onClear"
      @toggle="onToggle"
      @keydown="autocomplete.handleKeydown"
    />

    <template #popover>
      <AutocompletePopup>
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
      </AutocompletePopup>
    </template>
  </Popover>
</template>
