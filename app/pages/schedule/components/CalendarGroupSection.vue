<script setup lang="ts">
import type { CalendarGroup, CalendarItem } from '~/services/schedule'

const props = defineProps<{
  group: CalendarGroup
}>()

const selected = defineModel<string[]>('selected', { default: () => [] })

const { t } = useI18n()

// One instance per group: `selected` is shared, so the group state only counts this group's rows.
const {
  isAllSelected,
  isSomeSelected,
  canSelectAllItems,
  toggleSelectAll,
  isItemChecked,
  selectItem,
} = useCheckbox<CalendarItem, string>({
  items: () => props.group.children,
  valueAdapter: item => item.id,
  selectedItems: selected,
})
</script>

<template>
  <AccordionPanel expanded style="--tap-target-inset: -0.5rem">
    <!--
      The checkbox sits beside the header, not inside its button: a control nested in a button is
      invalid HTML. `ps-1` matches the `p-1` of the child labels, so the checkboxes share one column.
    -->
    <div class="flex items-center gap-2 ps-1">
      <!-- group checkbox -->
      <Checkbox
        :model-value="isAllSelected"
        :indeterminate="isSomeSelected"
        :disabled="!canSelectAllItems"
        :aria-label="t('select_all_in', { name: group.title })"
        @change="toggleSelectAll"
      />
      <!-- header -->
      <AccordionHeader class="flex-1 text-base font-medium">
        {{ group.title }}
      </AccordionHeader>
    </div>
    <!--
      The hover halo of a checkbox reaches 0.75rem past its box and `.accordion-content`
      clips overflow. The 0.5rem of padding, with the same negative margin, gives the halo room.

      Forced colors keep the color of a calendar, because the events show it. The browser then draws the checkbox, and
      takes the color from `accent-color`.
    -->
    <AccordionContent class="-mx-2 px-2">
      <div class="flex flex-col gap-1">
        <Checkbox
          v-for="item in group.children" :key="item.id"
          :model-value="isItemChecked(item)"
          label-props="p-1"
          class="forced-color-adjust-none"
          :style="{ '--background': item.color, 'accentColor': item.color }"
          :label="item.title"
          @click="selectItem(item, $event)"
        />
      </div>
    </AccordionContent>
  </AccordionPanel>
</template>
