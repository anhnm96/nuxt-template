<script setup lang="ts">
import { injectDisclosureContext } from './context'
import { useCollapse } from './useCollapse'

// Attributes go to the inner element. Padding on the outer one stays on screen while it is closed.
defineOptions({ inheritAttrs: false })

const disclosure = injectDisclosureContext()
const { open, region, labelId, contentId } = disclosure

const contentRef = useTemplateRef<HTMLElement>('content')
const { hidden, closing, reveal } = useCollapse(contentRef, disclosure)
</script>

<template>
  <!-- `.attr` keeps the value `until-found`, which the DOM property can turn into `true`. -->
  <div
    :id="contentId"
    ref="content"
    class="collapsible-content"
    :role="region ? 'region' : undefined"
    :aria-labelledby="region ? labelId : undefined"
    :hidden.attr="hidden"
    :inert="closing"
    :data-state="open ? 'open' : 'closed'"
    data-slot="collapsible-content"
    @beforematch="reveal"
  >
    <div class="collapsible-body" v-bind="$attrs" data-slot="collapsible-body">
      <slot />
    </div>
  </div>
</template>
