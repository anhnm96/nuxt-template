<script lang="ts" setup>
import { injectCarouselContext } from './context'

const { carousel, prev, next, goTo } = injectCarouselContext()
const { viewport, pageCount, dragging, isRtl, onPointerdown, onDragstart } = carousel
const { t } = useI18n()

// Not a binding in the template: each press and each release would then render all the slides.
watch(dragging, value => viewport.value?.toggleAttribute('data-dragging', value))

/**
 * Only the keys of the viewport itself. In a slide the browser scrolls with the arrow keys, and a
 * widget there can use them.
 */
function onKeydown(event: KeyboardEvent) {
  if (event.target !== event.currentTarget || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return

  switch (event.key) {
    case 'ArrowLeft':
      isRtl() ? next() : prev()
      break
    case 'ArrowRight':
      isRtl() ? prev() : next()
      break
    case 'Home':
      goTo(1)
      break
    case 'End':
      goTo(pageCount.value)
      break
    default:
      return
  }
  event.preventDefault()
}
</script>

<template>
  <!-- A tab stop, because Safari does not focus an element that scrolls. -->
  <div
    ref="viewport"
    role="group"
    :aria-label="t('carousel.slides')"
    tabindex="0"
    class="carousel-viewport"
    data-slot="carousel-viewport"
    @pointerdown="onPointerdown"
    @dragstart="onDragstart"
    @keydown="onKeydown"
  >
    <slot />
  </div>
</template>

<style scoped>
@reference "#main.css";

.carousel-viewport {
  /* `relative`: the offset of a slide is read against this element. */
  @apply relative flex w-full overflow-x-auto outline-offset-1 outline-primary focus-visible:outline-2;

  scroll-snap-type: x mandatory;
  /* Stops the back and forward navigation of the browser on a horizontal swipe. */
  overscroll-behavior-x: contain;
  scrollbar-width: none;

  /* Safari has `scrollbar-width` from version 18.2. */
  &::-webkit-scrollbar {
    display: none;
  }

  &[data-dragging] {
    @apply select-none;
  }
}
</style>
