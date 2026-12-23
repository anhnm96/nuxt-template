<script setup lang="ts">
import Menu from '~/components/base/menu/Menu.vue'
import MenuItem from '~/components/base/menu/MenuItem.vue'
import PopoverSurface from '~/components/base/popover/PopoverSurface.vue'
import { usePopover } from '~/components/base/popover/usePopover'

/**
 * The Reorder menu that the handle of a row opens. It is the way to Reorder a row without a drag
 * (WCAG 2.5.7). One menu serves every row of a list, so a Virtual List does not make a Popover
 * for each row. See DESIGN.md of `TransferList`, "Reordering".
 *
 * It is not a `ContextMenu`. That Host listens on its target for the context-menu gesture, so
 * the handle would get a second menu. It also gives `usePopover` no `anchor`, so a click on the
 * handle would count as a click outside.
 */
const props = withDefaults(defineProps<{
  /** The handle that opened the menu. The menu shows beside it. */
  anchor: HTMLElement
  /** Names the menu, for example "Move Chloe". */
  label: string
  /** The position of the row in the list, from 0. */
  index: number
  count: number
  slotName?: string
}>(), {
  slotName: 'listbox-reorder-menu',
})

const emit = defineEmits<{ reorder: [to: number] }>()

const open = defineModel<boolean>('open', { default: false })

const popover = usePopover({
  reference: () => props.anchor,
  open,
  placement: 'bottom-end',
  anchor: () => props.anchor,
})

// A Menu Item closes its Host through this context. The list around this menu provides no such
// context, so a Menu in the slots of the consumer still reaches its own Host.
provideHostContext({ dismiss: popover.dismiss })

const { t } = useI18n()
const menu = useTemplateRef('menu')

// A click on the handle asks for the menu, so the focus goes into it. `ListboxReorder` mounts the
// menu on its first open, so the watch runs at once too. On close, `usePopover` returns the focus
// to the list, which held it when the menu opened.
watch(open, async (value) => {
  if (!value) return
  await nextTick()
  menu.value?.focus()
}, { immediate: true })

const isFirst = computed(() => props.index <= 0)
const isLast = computed(() => props.index >= props.count - 1)
</script>

<template>
  <PopoverSurface :popover="popover" :slot-name="slotName">
    <Menu ref="menu" :label="label">
      <MenuItem :disabled="isFirst" @select="emit('reorder', 0)">
        {{ t('reorder.to_top') }}
      </MenuItem>
      <MenuItem :disabled="isFirst" @select="emit('reorder', index - 1)">
        {{ t('reorder.up') }}
      </MenuItem>
      <MenuItem :disabled="isLast" @select="emit('reorder', index + 1)">
        {{ t('reorder.down') }}
      </MenuItem>
      <MenuItem :disabled="isLast" @select="emit('reorder', count - 1)">
        {{ t('reorder.to_bottom') }}
      </MenuItem>
    </Menu>
  </PopoverSurface>
</template>
