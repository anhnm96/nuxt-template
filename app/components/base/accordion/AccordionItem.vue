<script setup lang="ts">
import { provideDisclosure } from '../collapsible/context'
import { injectAccordionContext } from './context'

const props = defineProps<{
  value?: Key
  disabled?: boolean
}>()

const { isOpen, isLocked, setOpen, disabled: allDisabled, level, region } = injectAccordionContext()

const fallbackKey = useId()
const key = computed(() => props.value ?? fallbackKey)

const open = computed(() => isOpen(key.value))
const disabled = computed(() => !!props.disabled || allDisabled.value)

provideDisclosure({
  open,
  disabled,
  locked: computed(() => isLocked(key.value)),
  setOpen: value => setOpen(key.value, value),
  level,
  region,
})
</script>

<template>
  <div
    class="accordion-item"
    :data-state="open ? 'open' : 'closed'"
    :data-disabled="disabled || undefined"
    data-slot="accordion-item"
  >
    <slot :open />
  </div>
</template>
