<script setup lang="ts">
import type { ListboxState } from '~/components/base/listbox/ListboxView.vue'
import ListboxView from '~/components/base/listbox/ListboxView.vue'
import { injectSelectContext, SelectActionScope } from './context'
import SelectSearch from './SelectSearch.vue'

const ctx = injectSelectContext()
const { select } = ctx

/** Read one time: the popup mounts on each open. */
const listName = popupNameAttrs(ctx.triggerId.value)

// Not `visibleOptions`: the action Row is in it, and it shows also when nothing matches.
const listboxState = computed<ListboxState>(() => {
  if (select.isBlocked.value) return 'loading'
  return select.groups.value.length > 0 ? 'options' : 'empty'
})

/**
 * `ListboxView` uses the Search Query only in the empty state, so it gets the text only then. Under
 * `externalFilter` a keystroke leaves the Options unchanged, and it must not render every Row. The
 * `#action` slot gets the text in every state, and `SelectActionScope` renders that slot apart from the Rows.
 */
const emptyQuery = computed(() => listboxState.value === 'empty' ? select.query.value : '')

const slots = useSlots()

onMounted(() => {
  // Children mount before this hook, so a `SelectAction` has registered by now.
  if (isDev && slots.action && !ctx.action.value) {
    console.warn('[Select] The `#action` slot has no `<SelectAction>`: the Row does nothing when the user uses it.')
  }
})
</script>

<template>
  <div class="list-popup" data-slot="select-popup">
    <!-- search -->
    <SelectSearch v-if="ctx.searchable.value">
      <template v-if="$slots.search" #default="slotProps">
        <slot name="search" v-bind="slotProps" />
      </template>
    </SelectSearch>

    <!-- listbox -->
    <ListboxView
      :id="ctx.listboxId.value"
      :state="listboxState"
      :groups="select.groups.value"
      v-bind="listName"
      :multiselectable="ctx.multiple"
      :empty-text="ctx.emptyText.value"
      :query="emptyQuery"
      :loading-more="select.isLoadingMore.value"
      :trailing="select.actionRow.value"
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
      <template #trailing="{ active }">
        <SelectActionScope>
          <slot name="action" :active="active" :query="select.query.value" />
        </SelectActionScope>
      </template>
    </ListboxView>
  </div>
</template>
