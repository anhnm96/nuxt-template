<script setup lang="ts">
import { injectActionScope } from './context'

/**
 * The content and the handler of the action Row. Use it as the root of the `#action` slot.
 * `Select` draws the Row (the `option` element, its active tint and its pinned place); this
 * component draws what is in it and tells `Select` what to do when the user uses the Row.
 * See README, "Action Row".
 */
const props = defineProps<{
  /** The Row stays in the list, but the user cannot use it. */
  disabled?: boolean
}>()

const emit = defineEmits<{
  /** The user used the Row, by a click or by `Enter` on the Active Option. The popup then closes. */
  select: []
}>()

const isDev = import.meta.dev || import.meta.env.DEV

// `null` outside the `#action` slot: there the component draws its content and does nothing else.
const scope = injectActionScope()

if (isDev && !scope) {
  console.warn('[SelectAction] Use `<SelectAction>` only inside the `#action` slot of `Select`.')
}

if (isDev && scope?.value) {
  console.warn('[SelectAction] The `#action` slot has more than one `<SelectAction>`: only the last one handles the Row.')
}

// A new object for each `disabled`, so `Select` reads the new state.
const handle = computed(() => ({ disabled: !!props.disabled, run: () => emit('select') }))

if (scope) {
  watch(handle, value => scope.value = value, { immediate: true })

  onBeforeUnmount(() => {
    if (scope.value === handle.value) scope.value = null
  })
}
</script>

<template>
  <slot />
</template>
