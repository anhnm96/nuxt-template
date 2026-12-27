<script setup lang="ts">
import type { ListboxState } from '~/components/base/listbox/ListboxView.vue'
import ListboxView from '~/components/base/listbox/ListboxView.vue'
import { injectAutocompleteContext } from './context'

const ctx = injectAutocompleteContext()
const { autocomplete } = ctx

/** Read one time: the popup mounts on each open. */
const listName = popupNameAttrs(ctx.triggerId.value)

/** The order matters. See DESIGN.md, "Two empty states, not one". */
const listboxState = computed<ListboxState>(() => {
  if (autocomplete.isLoadingFirstPage.value) return 'loading'
  return autocomplete.groups.value.length ? 'options' : 'empty'
})

/**
 * Only the empty state shows the Query. A keystroke that leaves the Groups unchanged, as under
 * `externalFilter`, then does not render the list again.
 */
const emptyQuery = computed(() => listboxState.value === 'empty' ? autocomplete.searchQuery.value : '')
</script>

<template>
  <!--
    `mousedown.prevent` on the whole popup, not only on each row: pressing on padding, on a
    group heading or on the empty state would otherwise blur the input and run Abandon.
  -->
  <div class="popover-fit autocomplete-popup" data-slot="autocomplete-popup" @mousedown.prevent>
    <!-- listbox -->
    <ListboxView
      :id="ctx.listboxId.value"
      :state="listboxState"
      :groups="autocomplete.groups.value"
      v-bind="listName"
      :empty-text="ctx.emptyText.value"
      :query="emptyQuery"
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
