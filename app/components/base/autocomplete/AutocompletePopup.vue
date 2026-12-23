<script setup lang="ts">
import type { ListboxState } from '~/components/base/listbox/ListboxView.vue'
import type { ListGroup } from '~/composables/useOptionList'
import ListboxView from '~/components/base/listbox/ListboxView.vue'
import { injectAutocompleteContext } from './context'

const ctx = injectAutocompleteContext()
const { autocomplete } = ctx

/** Read one time: the popup mounts on each open. */
const name = popupNameAttrs(ctx.triggerId.value)

/**
 * The three states are ordered, not combined. A first load has nothing to report yet, so it
 * outranks "No results" — a field that announces no results while it is still fetching them is
 * wrong.
 *
 * `loading` is aliased from `isLoadingFirstPage` rather than recomputed: `listboxIsRendered`,
 * which the input's `aria-controls` hangs off, uses the same condition, and an `aria-controls`
 * pointing at an id that resolves to nothing is worse than no relationship at all.
 */
interface PopupView {
  state: ListboxState
  groups: ListGroup<any>[]
  query: string
}

const liveView = computed<PopupView>(() => {
  const groups = autocomplete.groups.value
  if (autocomplete.isLoadingFirstPage.value) return { state: 'loading', groups, query: '' }
  // Only the empty state shows the Query, so only that state reads it. A keystroke that
  // leaves the Groups unchanged, as under `externalFilter`, then does not replace the view.
  if (groups.length) return { state: 'options', groups, query: '' }
  return { state: 'empty', groups, query: autocomplete.searchQuery.value }
})

/**
 * What the popup draws. It freezes when the popup starts to close, because Abandon puts the Label back
 * during the leave transition. It watches `isOpen` too, so a reopen reads the live state. See DESIGN.md,
 * "The popup freezes what it draws while closing".
 */
const view = shallowRef(liveView.value)
watch([liveView, ctx.isOpen], ([next, isOpen]) => {
  if (isOpen) view.value = next
})
</script>

<template>
  <!--
    `mousedown.prevent` on the whole popup, not only on each row: pressing on padding, on a
    group heading or on the empty state would otherwise blur the input and run Abandon.
  -->
  <div class="list-popup autocomplete-popup" data-slot="autocomplete-popup" @mousedown.prevent>
    <!-- listbox -->
    <ListboxView
      :id="ctx.listboxId.value"
      :state="view.state"
      :groups="view.groups"
      :label="name['aria-label']"
      :labelled-by="name['aria-labelledby']"
      :empty-text="ctx.emptyText.value"
      :query="view.query"
      :loading-more="autocomplete.isLoadingMore.value"
    >
      <template #loading>
        <slot name="loading" />
      </template>
      <template #group="slotProps">
        <slot name="group" v-bind="slotProps" />
      </template>
      <template #option="slotProps">
        <slot name="option" v-bind="slotProps" />
      </template>
      <template #empty="slotProps">
        <slot name="empty" v-bind="slotProps" />
      </template>
    </ListboxView>
  </div>
</template>
