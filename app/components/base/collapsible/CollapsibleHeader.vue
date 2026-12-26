<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import type { HeadingLevel } from './context'
import { injectDisclosureContext } from './context'

defineOptions({ inheritAttrs: false })

const props = defineProps<{
  /** Wraps the button in a heading of this level. */
  level?: HeadingLevel
  rowProps?: PtSlot<HTMLAttributes>
}>()

defineSlots<{
  /** Replaces all the content of the button. */
  custom?: (props: { open: boolean }) => unknown
  default?: (props: { open: boolean }) => unknown
  icon?: (props: { open: boolean }) => unknown
  leading?: (props: { open: boolean }) => unknown
  trailing?: (props: { open: boolean }) => unknown
}>()

const { open, disabled, locked, level: defaultLevel, setOpen, labelId, contentId, triggerEl } = injectDisclosureContext()

const headingTag = computed(() => {
  const level = props.level ?? defaultLevel.value
  return level ? `h${level}` : 'div'
})

const blocked = computed(() => disabled.value || locked.value)

function toggle() {
  if (!blocked.value) setOpen(!open.value)
}
</script>

<template>
  <div
    class="collapsible-header flex w-full items-center"
    v-bind="normalizePt(rowProps)"
    :data-state="open ? 'open' : 'closed'"
    :data-disabled="disabled || undefined"
    data-slot="collapsible-header"
  >
    <slot name="leading" :open />

    <!--
      The button is the only element in the heading, as the accordion pattern requires. The heading
      labels the content, so the consumer can put an `id` on the button.
      `relative` puts the button above the tap area of a checkbox in `leading`, which reaches past
      its box.
    -->
    <component :is="headingTag" :id="labelId" class="flex min-w-0 flex-1">
      <button
        ref="triggerEl"
        class="collapsible-trigger group relative flex w-full min-w-0 items-center focus-visible:outline-1 focus-visible:outline-offset-1 focus-visible:outline-primary"
        v-bind="$attrs"
        type="button"
        :aria-expanded="open"
        :aria-controls="contentId"
        :aria-disabled="blocked || undefined"
        :data-state="open ? 'open' : 'closed'"
        :data-disabled="disabled || undefined"
        data-slot="collapsible-trigger"
        @click="toggle"
      >
        <slot name="custom" :open>
          <span class="min-w-0 wrap-break-word">
            <slot :open />
          </span>
          <slot name="icon" :open>
            <Icon
              class="ms-auto size-5 shrink-0 transition-transform duration-200 group-data-[state=open]:-scale-y-100 motion-reduce:transition-none"
              name="lucide:chevron-down"
            />
          </slot>
        </slot>
      </button>
    </component>

    <slot name="trailing" :open />
  </div>
</template>
