<script lang="ts" setup>
import { injectCarouselContext } from './context'

const { canNext, next } = injectCarouselContext()
const { t } = useI18n()
</script>

<template>
  <!-- Not `disabled`, which takes the focus away when a press reaches the last page. -->
  <Button
    :aria-label="t('carousel.next')"
    :aria-disabled="!canNext || undefined"
    data-slot="carousel-next"
    @click="next"
  >
    <slot>
      <Icon name="lucide:chevron-right" size="16" class="rtl:-scale-x-100" />
    </slot>
  </Button>
</template>
