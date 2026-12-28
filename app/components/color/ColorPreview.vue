<script setup lang="ts">
const props = defineProps<{
  color?: string
}>()

const previewColorValue = computed<string | undefined>(() => {
  if (!props.color) {
    return undefined
  }

  if (isValidColorHexCode(props.color!)) {
    return props.color
  }

  return undefined
})
</script>

<template>
  <!-- The color is the content, so forced colors must not replace it. The same holds in the pallette and the field. -->
  <div
    class="forced-color-adjust-none"
    :class="[!previewColorValue && 'bg-checkerboard opacity-70']"
    :style="{ backgroundColor: previewColorValue }"
  />
</template>
