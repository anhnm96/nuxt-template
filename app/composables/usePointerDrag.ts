interface PointerDragHandlers {
  /**
   * Called once when the press becomes a drag: at `start` without a `threshold`, or on the
   * first move that passes it. A press that never passes the threshold never calls it.
   */
  onStart?: (event: PointerEvent) => void
  /** Called on each pointermove while the gesture is active. */
  onMove: (event: PointerEvent) => void
  /**
   * Called once when the gesture ends. `canceled` is `true` after `pointercancel`, and after
   * Escape when `cancelOnEscape` is set. A move that `batch` holds runs before this.
   */
  onEnd?: (event: PointerEvent, canceled: boolean) => void
  /**
   * How far, in CSS pixels, the pointer moves along either axis before `onMove` runs. A press
   * that does not pass it stays a click: the capture waits for it too, and no later click is
   * ignored. `onEnd` still runs for a press that never passed it.
   * @defaultValue 0
   */
  threshold?: number
  /**
   * `'x'` compares only the horizontal distance with `threshold`, for a gesture that a vertical
   * move does not change. Without it, a move along either axis counts.
   */
  axis?: 'x'
  /**
   * Escape ends the gesture as canceled, once a move has passed `threshold`. The key does not
   * go further, so a popup around the gesture stays open.
   * @defaultValue false
   */
  cancelOnEscape?: boolean
  /**
   * `'frame'` calls `onMove` at most once per animation frame, with the latest move.
   * Without it, `onMove` runs for every pointermove.
   */
  batch?: 'frame'
}

/**
 * Shared plumbing for a press-drag-release gesture on native Pointer Events
 * (covers mouse, touch, and pen from one code path).
 *
 * Listens on `window` so the gesture keeps tracking even once the pointer
 * leaves the element that started it, and captures the pointer on that
 * element so the browser keeps routing events to this gesture regardless of
 * what the pointer moves over next.
 *
 *   start(event) captures the pointer from `event` and subscribes; stop()
 *   releases capture and unsubscribes. stop() also runs automatically on
 *   pointerup/pointercancel or when the owning scope is disposed, so a
 *   listener is never left behind.
 */
export function usePointerDrag(handlers: PointerDragHandlers) {
  const isDragging = ref(false)
  let captureTarget: Element | null = null
  let pointerId: number | null = null
  let origin = { x: 0, y: 0 }
  /** Whether a move has passed `threshold`. */
  let started = false
  let frame = 0
  let pending: PointerEvent | null = null
  let lastEvent: PointerEvent | null = null

  function capture() {
    try {
      captureTarget?.setPointerCapture(pointerId!)
    } catch {
      // Capture is an enhancement, never a requirement (e.g. a synthetic event).
    }
  }

  /** The press becomes a drag: at `start` without a threshold, or once a move passes it. */
  function begin(event: PointerEvent) {
    started = true
    capture()
    if (handlers.cancelOnEscape) document.addEventListener('keydown', onEscape, true)
    handlers.onStart?.(event)
  }

  function flush() {
    frame = 0
    if (!pending) return
    const event = pending
    pending = null
    handlers.onMove(event)
  }

  function onMove(event: PointerEvent) {
    if (event.pointerId !== pointerId) return
    // The page did not receive the release, for example because it was outside the window.
    if (event.pointerType === 'mouse' && event.buttons === 0) return end(event, false)
    lastEvent = event
    if (!started) {
      const threshold = handlers.threshold!
      const distanceY = handlers.axis === 'x' ? 0 : Math.abs(event.clientY - origin.y)
      if (Math.abs(event.clientX - origin.x) < threshold && distanceY < threshold) return
      begin(event)
    }
    if (handlers.batch !== 'frame') return handlers.onMove(event)
    pending = event
    frame ||= requestAnimationFrame(flush)
  }

  function onUp(event: PointerEvent) {
    if (event.pointerId !== pointerId) return
    end(event, event.type === 'pointercancel')
  }

  function onEscape(event: KeyboardEvent) {
    if (event.key !== 'Escape') return
    event.preventDefault()
    event.stopPropagation()
    end(lastEvent!, true)
  }

  function end(event: PointerEvent, canceled: boolean) {
    flush()
    // Only a drag past a threshold ignores its click. Without a threshold, every press is a
    // drag. After `pointercancel`, the browser sends no click.
    if (started && handlers.threshold && event.type !== 'pointercancel') ignoreNextClick(canceled)
    stop() // Release capture and unsubscribe before the end handler runs.
    handlers.onEnd?.(event, canceled)
  }

  function start(startEvent: PointerEvent) {
    if (isDragging.value) return
    isDragging.value = true
    pointerId = startEvent.pointerId
    captureTarget = startEvent.currentTarget as Element
    origin = { x: startEvent.clientX, y: startEvent.clientY }
    lastEvent = startEvent
    started = false
    // With a threshold, the capture waits for it. A captured press sends its click to the
    // element that captured it, so a press that never moved would not click what it pressed.
    if (!handlers.threshold) begin(startEvent)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
  }

  function stop() {
    if (!isDragging.value) return
    isDragging.value = false
    cancelAnimationFrame(frame)
    frame = 0
    pending = null
    lastEvent = null
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
    window.removeEventListener('pointercancel', onUp)
    document.removeEventListener('keydown', onEscape, true)
    try {
      if (captureTarget && pointerId !== null) captureTarget.releasePointerCapture(pointerId)
    } catch {
      // Capture may already be gone (pointer released, element detached).
    }
    captureTarget = null
    pointerId = null
  }

  // Ensure the listeners are released even if the gesture is mid-drag when the scope is disposed.
  onScopeDispose(stop)

  return { start, stop, isDragging }
}

/**
 * Ignores the click that follows a drag, so a release over a link or a button does not
 * activate it. The browser sends that click in the same task as the release, so the next task
 * removes the listener. After an Escape, the pointer is still down, so the listener waits for
 * the release first.
 */
function ignoreNextClick(afterEscape: boolean) {
  const ignore = (event: Event) => {
    event.preventDefault()
    event.stopPropagation()
    forget()
  }
  const release = () => setTimeout(forget)
  function forget() {
    document.removeEventListener('click', ignore, true)
    document.removeEventListener('pointerdown', forget, true)
    document.removeEventListener('pointerup', release, true)
  }
  document.addEventListener('click', ignore, true)
  // A new press always clicks normally.
  document.addEventListener('pointerdown', forget, true)
  if (afterEscape) document.addEventListener('pointerup', release, true)
  else setTimeout(forget)
}
