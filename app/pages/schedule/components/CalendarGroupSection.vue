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
  <Collapsible open style="--tap-target-inset: -0.5rem">
    <!-- `ps-1` matches the `p-1` of the child labels, so the checkboxes share one column. -->
    <CollapsibleHeader :level="3" row-props="gap-2 ps-1" class="text-base">
      <!-- group checkbox -->
      <template #leading>
        <Checkbox
          :model-value="isAllSelected"
          :indeterminate="isSomeSelected"
          :disabled="!canSelectAllItems"
          :aria-label="t('select_all_in', { name: group.title })"
          @change="toggleSelectAll"
        />
      </template>
      {{ group.title }}
    </CollapsibleHeader>
    <!--
      Forced colors keep the color of a calendar, because the events show it. The browser then draws the checkbox, and
      takes the color from `accent-color`.
    -->
    <CollapsibleContent class="flex flex-col gap-1">
      <Checkbox
        v-for="item in group.children" :key="item.id"
        :model-value="isItemChecked(item)"
        label-props="p-1"
        class="forced-color-adjust-none"
        :style="{ '--background': item.color, 'accentColor': item.color }"
        :label="item.title"
        @click="selectItem(item, $event)"
      />
    </CollapsibleContent>
  </Collapsible>
</template>
