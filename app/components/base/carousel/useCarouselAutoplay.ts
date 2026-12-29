import type { ShallowRef } from 'vue'

interface CarouselAutoplayOptions {
  root: Readonly<ShallowRef<HTMLElement | null>>
  /** Milliseconds for each page. No value or `0` gives no autoplay. */
  interval: () => number | undefined
  page: () => number
  /** The user has the mouse button or a finger down. */
  held: () => boolean
  onStep: () => void
}

/** Moves a carousel by itself, one step for each `interval`. */
export function useCarouselAutoplay({ root, interval, page, held, onStep }: CarouselAutoplayOptions) {
  const enabled = computed(() => Boolean(interval()))
  /**
   * What the user chose. A user action stops it, and only the user starts it again. The timer also
   * waits, with no change here, while the user cannot follow the slides or holds them.
   */
  const playing = ref(false)

  const reducedMotion = usePreferredReducedMotion()
  const documentVisibility = useDocumentVisibility()
  const onScreen = useElementVisibility(() => enabled.value ? root.value : null, { initialValue: true })
  const hovered = ref(false)

  const running = computed(() => playing.value && !hovered.value && !held() && onScreen.value && documentVisibility.value === 'visible')
  const timer = useIntervalFn(onStep, () => interval() ?? 0, { immediate: false })
  // A new page, from any source, gets its full time.
  watch([running, page], () => running.value ? timer.resume() : timer.pause())

  // On mount, because the server does not know what motion the user prefers.
  onMounted(() => watch(enabled, (on) => {
    playing.value = on && reducedMotion.value !== 'reduce'
  }, { immediate: true }))

  function stop() {
    playing.value = false
  }

  function toggle() {
    playing.value = enabled.value && !playing.value
  }

  // A tap also sends `pointerenter`, and no `pointerleave` until the next tap.
  useEventListener(root, 'pointerenter', (event: PointerEvent) => (hovered.value = event.pointerType === 'mouse'))
  useEventListener(root, 'pointerleave', () => (hovered.value = false))
  // Only the focus of the keyboard: a mouse that presses the play button also moves the focus.
  useEventListener(root, 'focusin', (event: FocusEvent) => {
    if ((event.target as Element).matches(':focus-visible')) stop()
  })

  return { enabled, playing, stop, toggle }
}
