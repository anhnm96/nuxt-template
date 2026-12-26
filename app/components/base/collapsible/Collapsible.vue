<script setup lang="ts">
import { provideDisclosure } from './context'

const props = defineProps<{ disabled?: boolean }>()

const model = defineModel<boolean>('open', { default: false })
const open = useSameTickModel(model)

provideDisclosure({
  open,
  disabled: computed(() => !!props.disabled),
  setOpen: value => open.value = value,
})
</script>

<template>
  <div
    class="collapsible"
    :data-state="open ? 'open' : 'closed'"
    :data-disabled="disabled || undefined"
    data-slot="collapsible"
  >
    <slot :open />
  </div>
</template>
