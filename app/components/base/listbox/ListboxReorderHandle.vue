<script setup lang="ts">
/**
 * The handle at the end of a row that can Reorder. A drag starts here, and a click opens the
 * Reorder menu. The host listens to the click with `.stop`, so the click does not reach the row.
 *
 * A pointer control only: an Option has no interactive children, and the keyboard Reorders a row
 * with `Alt` and an arrow. See DESIGN.md of `TransferList`, "Reordering".
 */
withDefaults(defineProps<{
  /** The Label of the row. */
  label: string
  disabled?: boolean
  /** The `data-slot` of the handle. */
  slotName?: string
}>(), {
  slotName: 'listbox-reorder-handle',
})

// Declared, because the host makes a new listener on each render of the row. As an attribute, it
// would render each handle again.
const emit = defineEmits<{ click: [event: MouseEvent] }>()

const { t } = useI18n()
</script>

<template>
  <!--
    The hit area also covers `py-1.5` and `pe-2` of `.select-option`. A row that the user cannot
    select can Reorder, so the handle takes pointer events in its row, which takes none.
  -->
  <span
    aria-hidden="true"
    class="hit-area-e-2 hit-area-y-1.5 pointer-events-auto ms-auto flex shrink-0 cursor-grab items-center self-stretch px-1 text-muted select-none hover:text-bold data-disabled:cursor-not-allowed data-disabled:opacity-40 data-disabled:hover:text-muted"
    :title="t('reorder.item', { item: label })"
    :data-disabled="disabled ? '' : undefined"
    data-reorder-handle
    :data-slot="slotName"
    @click="emit('click', $event)"
  >
    <Icon name="mdi:drag-vertical" />
  </span>
</template>
