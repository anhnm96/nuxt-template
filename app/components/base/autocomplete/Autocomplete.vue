<script lang="ts">
import type { InputHTMLAttributes } from 'vue'
import type { AutocompleteModel } from './useAutocomplete'
import type { OptionListProps, OptionListSlots, PopupListProps, PopupListSlots } from '~/components/base/listbox/props'
import type { OptionAccessors, OptionTypeOf } from '~/composables/list/useOptionList'
</script>

<script setup lang="ts" generic="I extends Record<string, any>, CK extends keyof I | ((item: I) => any[]) | undefined = undefined, VK extends keyof OptionTypeOf<I, CK> | ((item: OptionTypeOf<I, CK>) => any) | undefined = undefined">
import type { ListStatusSource } from '~/components/base/listbox/ListStatus.vue'
import { provideListbox } from '~/components/base/listbox/context'
import AutocompleteControl from './AutocompleteControl.vue'
import AutocompletePopup from './AutocompletePopup.vue'
import { provideAutocompleteContext } from './context'
import { useAutocomplete } from './useAutocomplete'

export interface AutocompleteProps<
  I extends Record<string, any>,
  CK extends keyof I | ((item: I) => any[]) | undefined = undefined,
  VK extends keyof OptionTypeOf<I, CK> | ((item: OptionTypeOf<I, CK>) => any) | undefined = undefined,
> extends OptionListProps<I, CK, VK>, PopupListProps {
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
  /** The user can focus the field and copy its text, and can change nothing. */
  readonly?: boolean
  toggleLabel?: string
  /**
   * Attributes for the input, for example `{ input: 'py-1 text-sm' }`. `class` on the
   * Autocomplete goes to the control box. Keep the right padding: it holds the chevron. See
   * README, "Gotchas".
   */
  pt?: Pt<{ input: InputHTMLAttributes }>
}

type Item = OptionTypeOf<I, CK>

defineOptions({ inheritAttrs: false })

const props = withDefaults(defineProps<AutocompleteProps<I, CK, VK>>(), {
  items: () => [],
  // Keeps "not set" distinguishable from "off". See the prop's note — without the key, Vue
  // casts the absent prop to `false` and the `!freeform` default is unreachable.
  autoHighlight: undefined,
})

const emit = defineEmits<{
  /**
   * The user changed the text, by an edit or by the clear button. It gets the text without the
   * spaces around it, as `filterFn` does. A Label that the component writes is not a search, so a
   * choice and an abandoned edit do not fire it.
   */
  search: [query: string]
  /** The focus entered the control. */
  focus: []
  /** The focus left the control, and an abandoned edit has its Label back. */
  blur: []
}>()

defineSlots<OptionListSlots<Item> & PopupListSlots>()

/**
 * No `default`: an uncontrolled Autocomplete starts genuinely empty rather than with a
 * fabricated value. Null means "no Option is chosen", which in Freeform is the normal state
 * for a value the consumer reads off `query` instead.
 */
const modelValue = defineModel<AutocompleteModel<Item, VK>>()

/**
 * The Query — see CONTEXT.md. Modelled rather than internal, because in Freeform it carries
 * the value. It never resets on close: it is the input's visible text, not a filter.
 */
const query = defineModel<string>('query', { default: '' })

const isOpen = ref(false)
const fallbackId = useId()
const autocompleteId = computed(() => props.id ?? fallbackId)
const listboxId = computed(() => `${autocompleteId.value}-listbox`)

/** The user can change nothing. */
const isLocked = computed(() => !!props.disabled || !!props.readonly)

const autocomplete = useAutocomplete<Item>({
  items: () => props.items,
  // `props` is reactive, so an accessor that changes at runtime stays reactive. The cast
  // covers `itemValue` and `itemChildren`, which are type parameters here.
  accessors: () => props as OptionAccessors<Item>,
  id: autocompleteId,
  isOpen,
  query,
  filterFn: () => props.filterFn,
  externalFilter: () => props.externalFilter,
  freeform: () => props.freeform,
  autoHighlight: () => props.autoHighlight,
  loading: () => props.loading,
  loadMore: () => props.loadMore,
  disabled: isLocked,
  selectedValue: () => modelValue.value,
  onValueChange: value => (modelValue.value = value as AutocompleteModel<Item, VK>),
  onSearch: text => emit('search', text),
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
  query: () => autocomplete.searchQuery.value,
  count: () => autocomplete.visibleOptions.value.length,
  loading: () => !!props.loading || autocomplete.isLoadingMore.value,
  emptyText: () => labels.value.empty,
}

const controlRef = useTemplateRef('controlRef')

useControlFocus({
  contains: el => isNodeInside(controlRef.value?.$el, el),
  onFocus: () => emit('focus'),
  // Not the native `blur` of the input: that also fires when the user switches to another window, for
  // example to copy a name, and Abandon would undo their text.
  onBlur() {
    // Close before Abandon, or the list flips to every Option before the click closes it. See
    // DESIGN.md, "Blur closes before it abandons".
    autocomplete.close()
    autocomplete.abandon()
    emit('blur')
  },
})

/**
 * Opening a filled field selects its text, so the next keystroke replaces the Label instead
 * of appending to it. Not a Dirty Query: the keystroke that opened the popup would then be
 * replaced by the next one. Deferred a tick: the input may not have focus yet when a chevron
 * click opens the popup.
 */
watch(isOpen, async (open) => {
  if (!open || autocomplete.isDirty.value) return
  await nextTick()
  controlRef.value?.selectAll()
})

const canClear = computed(() =>
  !!props.clearable && !isLocked.value && (autocomplete.hasValue.value || !!query.value))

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

provideAutocompleteContext({
  autocomplete,
  listboxId,
  triggerId: autocompleteId,
  emptyText: computed(() => labels.value.empty),
})

provideListbox(autocomplete, option => autocomplete.commit(option), () => props.virtual)

if (isDev) {
  onMounted(() => warnIfUnnamed('Autocomplete', controlNameAttrs(autocompleteId.value)))
}

defineExpose({
  focus: () => controlRef.value?.focus(),
  /** The Last Commit: the Option of the Value, also when `items` no longer hold it. */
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
    :disabled="isLocked"
    slot-name="autocomplete"
  >
    <AutocompleteControl
      :id="autocompleteId"
      ref="controlRef"
      :listbox-id="listboxId"
      :text="autocomplete.fieldText.value"
      :is-open="isOpen"
      :placeholder="labels.placeholder"
      :disabled="disabled"
      :readonly="readonly"
      :invalid="invalid"
      :required="required"
      :loading="loading"
      :can-clear="canClear"
      :active-descendant-id="autocomplete.activeDescendantId.value"
      :clear-label="labels.clear"
      :toggle-label="labels.toggle"
      :status-source="statusSource"
      :pt="pt"
      v-bind="$attrs"
      @input="autocomplete.handleInput"
      @compose="autocomplete.handleComposition"
      @open="onInputClick"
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
