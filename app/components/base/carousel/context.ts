import type { ComputedRef, Ref } from 'vue'
import type { useCarousel } from './useCarousel'

export interface CarouselContext {
  carousel: ReturnType<typeof useCarousel>
  page: Readonly<Ref<number>>
  canPrev: ComputedRef<boolean>
  canNext: ComputedRef<boolean>
  prev: () => void
  next: () => void
  goTo: (page: number) => void
  hasAutoplay: ComputedRef<boolean>
  playing: Readonly<Ref<boolean>>
  togglePlaying: () => void
}

export const [provideCarouselContext, injectCarouselContext]
  = createContext<CarouselContext>('Carousel')
