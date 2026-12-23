<script setup lang="ts">
import type { ListboxReorderState } from './useListboxReorder'
import ListboxReorderMenu from './ListboxReorderMenu.vue'

/**
 * What a list that can Reorder needs beside its rows: the hint that names the keys, the Reorder
 * menu, and the announcement. A host mounts it only with `reorderable`, so a list that cannot Reorder
 * needs no translations.
 */
const props = defineProps<{
  /** The list names this id in `aria-describedby`. */
  hintId: string
  /** What `useListboxReorder` returned. */
  reorder: ListboxReorderState
  count: number
  /** Announces a text in the live region of the host. Without it, this component has its own region. */
  announce?: (text: string) => void
  /** The `data-slot` of the menu. */
  menuSlotName?: string
}>()

const { reordered, menuOpen, menuTarget, onMenuReorder } = props.reorder

const { t } = useI18n()
const { announcement, announce: announceHere } = useAnnouncement()
watch(reordered, (result) => {
  if (!result) return
  const announce = props.announce ?? announceHere
  announce(t('reorder.done', { item: result.label, position: result.position, count: result.count }))
})
</script>

<template>
  <span :id="hintId" class="sr-only">{{ t('reorder.hint') }}</span>
  <span v-if="!announce" class="sr-only" aria-live="polite" data-slot="listbox-announcement">{{ announcement }}</span>
  <ListboxReorderMenu
    v-if="menuTarget"
    v-model:open="menuOpen"
    :anchor="menuTarget.anchor"
    :label="t('reorder.item', { item: menuTarget.label })"
    :index="menuTarget.index"
    :count="count"
    :slot-name="menuSlotName"
    @reorder="onMenuReorder"
  />
</template>
