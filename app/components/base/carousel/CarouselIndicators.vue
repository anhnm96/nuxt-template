<script lang="ts" setup>
import { injectCarouselContext } from './context'

defineSlots<{
  /** The content of one indicator. The default is a dot. */
  default?: (props: { page: number, selected: boolean }) => any
}>()

const { carousel, page, goTo } = injectCarouselContext()
const { pageCount } = carousel
const { t } = useI18n()
</script>

<template>
  <div
    v-if="pageCount > 1"
    role="group"
    :aria-label="t('carousel.pages')"
    class="flex flex-wrap items-center justify-center"
    data-slot="carousel-indicators"
  >
    <button
      v-for="n in pageCount"
      :key="n"
      type="button"
      class="carousel-indicator"
      :aria-label="t('carousel.page_of', { page: n, count: pageCount })"
      :aria-current="n === page || undefined"
      data-slot="carousel-indicator"
      @click="goTo(n)"
    >
      <slot :page="n" :selected="n === page">
        <span class="carousel-dot" />
      </slot>
    </button>
  </div>
</template>

<style scoped>
@reference "#main.css";

.carousel-indicator {
  /* 24px: the smallest target of WCAG 2.5.8. The dot in it is smaller. */
  @apply flex min-h-6 min-w-6 flex-center rounded-full outline-primary focus-visible:outline-2;
}

.carousel-dot {
  @apply size-2 rounded-full bg-field-icon;

  [aria-current] > & {
    @apply bg-primary;
  }

  /* Forced colors replace both backgrounds with one color. */
  @media (forced-colors: active) {
    @apply border border-[CanvasText];

    [aria-current] > & {
      @apply system-highlight;
    }
  }
}
</style>
