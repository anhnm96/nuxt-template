<script setup lang="ts">
import type { HeadingLevel } from '../collapsible/context'
import { provideAccordionContext } from './context'

const props = withDefaults(defineProps<{
  multiple?: boolean
  /** Lets the open item close when `multiple` is off. */
  collapsible?: boolean
  disabled?: boolean
  level?: HeadingLevel
}>(), { collapsible: true, level: 3 })

const model = defineModel<Key[]>('expanded', { default: () => [] })
const expanded = useSameTickModel(model)

function isOpen(key: Key) {
  return expanded.value.includes(key)
}

function setOpen(key: Key, open: boolean) {
  if (isOpen(key) === open) return
  if (!open) expanded.value = expanded.value.filter(k => k !== key)
  else expanded.value = props.multiple ? [...expanded.value, key] : [key]
}

provideAccordionContext({
  isOpen,
  isLocked: key => !props.multiple && !props.collapsible && isOpen(key),
  setOpen,
  disabled: computed(() => !!props.disabled),
  level: computed(() => props.level),
  // Many open regions make the list of landmarks too long to use.
  region: computed(() => !props.multiple),
})
</script>

<template>
  <div
    class="accordion"
    :data-disabled="disabled || undefined"
    data-slot="accordion"
  >
    <slot />
  </div>
</template>
