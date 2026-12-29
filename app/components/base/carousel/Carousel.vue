<script lang="ts" setup>
import type { ItemsPerPage } from './pages'
import { provideCarouselContext } from './context'
import { useCarousel } from './useCarousel'
import { useCarouselAutoplay } from './useCarouselAutoplay'

const props = withDefaults(defineProps<{
  /** How many slides a page holds, limited to the whole slides that fit. `auto` is that limit. */
  itemsPerPage?: ItemsPerPage
  /** `next` on the last page goes to the first one, and `prev` on the first page goes to the last one. */
  repeat?: boolean
  /** Milliseconds for each page of a carousel that moves by itself. No value or `0` gives no autoplay. */
  autoplay?: number
}>(), {
  itemsPerPage: 'auto',
})

defineSlots<{
  default?: (props: {
    /** From 1. */
    page: number
    /** 0 until the carousel has measured its slides. */
    pageCount: number
    /** Whether `prev` moves. Always, with `repeat` and more than one page. */
    canPrev: boolean
    canNext: boolean
    prev: () => void
    next: () => void
    /** Goes to a page, from 1, limited to the pages that exist. */
    goTo: (page: number) => void
    playing: boolean
    togglePlaying: () => void
  }) => any
}>()

/** From 1. */
const model = defineModel<number>('page', { default: 1 })
const page = useSameTickModel(model)

const attrs = useAttrs()
const { t } = useI18n()
if (isDev) onMounted(() => warnIfUnnamed('Carousel', nameFromAttrs(attrs)))

const root = useTemplateRef<HTMLElement>('root')

const carousel = useCarousel({
  page,
  itemsPerPage: () => props.itemsPerPage,
  onUserScroll: stopPlaying,
})
const { pageCount } = carousel

const autoplay = useCarouselAutoplay({
  root,
  interval: () => props.autoplay,
  page: () => page.value,
  held: () => carousel.held.value,
  onStep: () => step(1, true),
})

function stopPlaying() {
  autoplay.stop()
}

const canPrev = computed(() => carousel.hasMore(-1) || (pageCount.value > 1 && (props.repeat || page.value > 1)))
const canNext = computed(() => carousel.hasMore(1)
  || (pageCount.value > 1 && (props.repeat || page.value < pageCount.value))
  // One page can also go round: from the end of a slide that is wider than the carousel, back to its start.
  || (props.repeat && carousel.hasMore(-1)))

function step(by: 1 | -1, repeat: boolean) {
  const target = page.value + by
  if (target >= 1 && target <= pageCount.value) carousel.goTo(target)
  else if (repeat) carousel.goTo(by > 0 ? 1 : pageCount.value)
}

const { announcement, announce } = useAnnouncement()

/** The focus stays on the control, so a screen reader must say what the control did. */
async function moveByControl(move: () => void) {
  const before = page.value
  stopPlaying()
  move()
  await nextTick()
  if (page.value !== before) announce(t('carousel.page_of', { page: page.value, count: pageCount.value }))
}
// In a slide that is wider than the carousel, a control shows the rest of the slide before it leaves the page.
const prev = () => moveByControl(() => carousel.showMore(-1) || step(-1, props.repeat))
const next = () => moveByControl(() => carousel.showMore(1) || step(1, props.repeat))
const goTo = (target: number) => moveByControl(() => carousel.goTo(target))

const controls = { page, canPrev, canNext, prev, next, goTo, playing: autoplay.playing, togglePlaying: autoplay.toggle }
provideCarouselContext({ carousel, hasAutoplay: autoplay.enabled, ...controls })
const slotProps = reactive({ pageCount, ...controls })
</script>

<template>
  <div
    ref="root"
    role="region"
    :aria-roledescription="t('carousel.carousel')"
    class="relative min-w-0"
    data-slot="carousel"
  >
    <slot v-bind="slotProps" />
    <!-- Always in the document: a screen reader may not read a region that arrives with its text. -->
    <div role="status" class="sr-only" data-slot="carousel-status">
      {{ announcement }}
    </div>
  </div>
</template>
