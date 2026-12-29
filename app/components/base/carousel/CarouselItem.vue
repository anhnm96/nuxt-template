<script lang="ts" setup>
import { injectCarouselContext } from './context'

const { slides, pages } = injectCarouselContext().carousel
const { t } = useI18n()

const el = useTemplateRef<HTMLElement>('el')
/** -1 until the carousel has measured its slides. */
const index = computed(() => el.value ? slides.value.indexOf(el.value) : -1)
/** Snap stops only at the start of a page, so a swipe and the buttons rest at the same places. */
const snaps = computed(() => index.value < 0 || pages.value.some(page => page.first === index.value))
</script>

<template>
  <div
    ref="el"
    role="group"
    :aria-roledescription="t('carousel.slide')"
    :aria-label="index < 0 ? undefined : t('carousel.slide_of', { index: index + 1, count: slides.length })"
    class="carousel-item"
    data-slot="carousel-item"
    :data-snap="snaps || undefined"
  >
    <slot />
  </div>
</template>

<style scoped>
.carousel-item {
  flex-shrink: 0;

  &[data-snap] {
    scroll-snap-align: start;
  }
}
</style>
