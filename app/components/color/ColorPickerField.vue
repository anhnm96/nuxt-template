<script lang="ts" setup>
import defu from 'defu'
import Dropdown from '~/components/base/dropdown/Dropdown.vue'
import ColorPallette from './ColorPallette.vue'

const props = defineProps<{
  modelValue?: string
  disabled?: boolean
  shouldAllowShortHexCode?: boolean
  shouldHandleIconClicked?: boolean
  shouldPreventSubmitEmptyValue?: boolean
  pt?: {
    preview?: any
    colorPallette?: any
    colorPreview?: any
    input?: any
  }
}>()

const emit = defineEmits<{
  'iconClick': [event: Event]
  'update:modelValue': [v: string | undefined]
}>()

const isOpen = ref(false)

function handleUpdateModelValue(value: string | undefined) {
  const isNotAcceptedEmptyValue = !value && props.shouldPreventSubmitEmptyValue

  if (isNotAcceptedEmptyValue) {
    return
  }

  emit('update:modelValue', value)
}
</script>

<template>
  <Dropdown v-model:open="isOpen">
    <InputWrapper
      icon="oui:color"
      :model-value="modelValue"
      :clearable="shouldPreventSubmitEmptyValue ? false : undefined"
      :disabled="disabled"
      :pt="defu(pt?.input, {
        icon: disabled ? '' : 'cursor-pointer',
        input: {
          readonly: true,
        },
      })"
      action-icon="action"
      :style="{ '--preview-color': modelValue }"
      @action="isOpen = true" @update:model-value="handleUpdateModelValue"
    >
      <template #actionIcon>
        <span
          v-if="modelValue"
          class="flex size-4 shrink-0 items-center justify-center rounded bg-(--preview-color) forced-color-adjust-none"
        />
        <span v-else class="bg-checkerboard size-4 shrink-0 rounded border border-elevated text-[5px] forced-color-adjust-none" />
      </template>
    </InputWrapper>
    <template #popover>
      <!--
        `.no-restore`: the Dropdown's Popover returns focus to the field when focus is in the
        palette at close, as after `Escape`. The trap's own restore would also pull focus back
        after a click on empty page space.
      -->
      <ColorPallette
        v-trap-focus.no-restore
        :model-value="modelValue"
        :disabled
        :should-allow-short-hex-code="shouldAllowShortHexCode"
        v-bind="getPtValue(pt, 'colorPallette')"
        @update:model-value="handleUpdateModelValue"
        @close="isOpen = false"
      />
    </template>
  </Dropdown>
</template>
