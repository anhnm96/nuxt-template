<script setup lang="ts">
import { injectSelectContext } from './context'

/**
 * The search field at the top of the popup.
 *
 * A component of its own, because the field names the Active Option. In the template of
 * `SelectPopup`, each move of the Active Option would render every Row. See the Listbox DESIGN.md,
 * "The attribute of the Active Option does not render the host".
 */
const ctx = injectSelectContext()
const { select } = ctx

/** Read one time: the popup mounts on each open. */
const name = controlNameAttrs(ctx.triggerId.value)

const fieldRef = useTemplateRef('fieldRef')

/**
 * The search *box*, not the field. `keydown` is bound here so navigation keys work for a
 * custom `#search` slot too — they bubble up from whatever the consumer rendered.
 */
const boxRef = useTemplateRef('boxRef')

/**
 * `.inputtext` is `width: 100%`, so inside a shrink-to-fit container — inline-flex,
 * inline-block, a float, a `w-fit` item, or an absolutely positioned popup like this one —
 * it silently falls back to its `size="20"` intrinsic width and sizes the container instead.
 * `size="1"` is the cheap defence wherever `w-full` is supposed to be in charge.
 */
const SEARCH_FIELD_SIZE = 1

/** Results are stale but usable — keep the list live rather than flickering to a spinner. */
const isRefreshing = computed(() => ctx.loading.value && select.allOptions.value.length > 0)

/**
 * The default field is the slot's *fallback*, so `fieldRef` is null whenever a
 * consumer supplies their own. Fall back to the first focusable element in the search box,
 * otherwise focus stays on the trigger — and because `handleOpenKeydown` ignores printable
 * characters while `searchable`, the user would type into nothing and the query could never
 * grow past the character that opened the popup.
 */
function focusField() {
  const own = fieldRef.value
  if (own) return own.focus()
  boxRef.value
    ?.querySelector<HTMLElement>('input, textarea, [contenteditable]:not([contenteditable="false"])')
    ?.focus()
}

const onInput = onAndroidCompositionStep(text => (select.query.value = text))

// The popup only mounts while open, so this is "focus the search field on open".
onMounted(focusField)
</script>

<template>
  <div
    ref="boxRef"
    class="relative shrink-0 border-b border-elevated p-1"
    data-slot="select-search"
    @keydown="select.handleKeydown"
  >
    <slot
      :query="select.query"
      :listbox-id="ctx.listboxId.value"
      :active-descendant-id="select.activeDescendantId.value"
    >
      <input
        v-bind="name"
        ref="fieldRef"
        v-model="select.query.value"
        type="text"
        role="combobox"
        aria-expanded="true"
        :size="SEARCH_FIELD_SIZE"
        aria-autocomplete="list"
        autocomplete="off"
        :aria-controls="select.isBlocked.value ? undefined : ctx.listboxId.value"
        :aria-activedescendant="select.activeDescendantId.value"
        :placeholder="ctx.searchPlaceholder.value"
        class="inputtext initial:py-1.5 initial:text-sm"
        @input="onInput"
      >
    </slot>
    <Spinner v-if="isRefreshing" class="absolute top-1/2 right-3 -translate-y-1/2 text-sm" />
  </div>
</template>
