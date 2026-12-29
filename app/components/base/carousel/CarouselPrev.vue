<script lang="ts" setup>
import { injectCarouselContext } from './context'

const { canPrev, prev } = injectCarouselContext()
const { t } = useI18n()
</script>

<template>
  <!-- Not `disabled`, which takes the focus away when a press reaches the first page. -->
  <Button
    :aria-label="t('carousel.previous')"
    :aria-disabled="!canPrev || undefined"
    data-slot="carousel-prev"
    @click="prev"
  >
    <slot>
      <Icon name="lucide:chevron-left" size="16" class="rtl:-scale-x-100" />
    </slot>
  </Button>
</template>
