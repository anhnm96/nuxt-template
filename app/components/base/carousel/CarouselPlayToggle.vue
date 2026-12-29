<script lang="ts" setup>
import { injectCarouselContext } from './context'

defineSlots<{ default?: (props: { playing: boolean }) => any }>()

const { hasAutoplay, playing, togglePlaying } = injectCarouselContext()
const { t } = useI18n()
</script>

<template>
  <!-- The name says what a press does, so there is no `aria-pressed`. -->
  <Button
    v-if="hasAutoplay"
    :aria-label="playing ? t('carousel.pause') : t('carousel.play')"
    data-slot="carousel-play-toggle"
    @click="togglePlaying"
  >
    <slot :playing="playing">
      <!-- Two elements: an Icon that changes its name while it loads writes the old icon under the new name. -->
      <Icon v-if="playing" name="lucide:pause" size="16" />
      <Icon v-else name="lucide:play" size="16" />
    </slot>
  </Button>
</template>
