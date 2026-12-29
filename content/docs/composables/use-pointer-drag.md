# usePointerDrag

The shared plumbing for a press, drag and release gesture on native Pointer Events. One code path covers mouse, touch and pen.

It captures the pointer on the element that started the gesture, and listens on `window`, so the gesture keeps tracking when the pointer leaves that element. It owns the listeners and nothing else. What a move means, and how a press is accepted, stay with the host.

Used by the [Slider](/docs/components/slider), by the [Carousel](/docs/components/carousel) and by the schedule timeline and week grid gestures.

## Usage

```vue
<div class="touch-none select-none" @pointerdown="onPointerDown" />
```

```ts
const drag = usePointerDrag({ onMove, onEnd })

function onPointerDown(event: PointerEvent) {
  // The host decides which presses count. usePointerDrag accepts any pointerdown.
  if (event.button !== 0 || !event.isPrimary) return
  event.preventDefault() // Stops text selection while dragging.

  // Record where the gesture began, then hand over to usePointerDrag.
  drag.start(event)
}

function onMove(event: PointerEvent) {
  // Runs for every move until the pointer is released.
}

function onEnd(event: PointerEvent, canceled: boolean) {
  // Runs once. The listeners are already gone.
}
```

### A handle that also takes clicks

A splitter handle is dragged, but a click on it must still work. With `threshold`, a press that barely moves stays a click. With `cancelOnEscape`, Escape puts the old state back. With `batch: 'frame'`, a costly layout runs at most once per frame:

```ts
const drag = usePointerDrag({
  threshold: 3,
  cancelOnEscape: true,
  batch: 'frame',
  onMove: event => resizeTo(event.clientX),
  onEnd: (_event, canceled) => (canceled ? restore() : commit()),
})
```

Here `resizeTo`, `restore` and `commit` are the host's own functions.

Bind `onPointerDown` on the element that should hold the capture. `start` reads `event.currentTarget`, so it must run from a handler on that element.

## Signature

```ts
interface PointerDragHandlers {
  /** Called once when the press becomes a drag: at `start`, or when a move passes `threshold`. */
  onStart?: (event: PointerEvent) => void
  /** Called on each pointermove while the gesture is active. */
  onMove: (event: PointerEvent) => void
  /**
   * Called once when the gesture ends. `canceled` is true after pointercancel, and after
   * Escape when `cancelOnEscape` is set.
   */
  onEnd?: (event: PointerEvent, canceled: boolean) => void
  /** CSS pixels the pointer moves along either axis before `onMove` runs. Defaults to 0. */
  threshold?: number
  /** `'x'` compares only the horizontal distance with `threshold`. */
  axis?: 'x'
  /** Escape ends the gesture as canceled. Defaults to false. */
  cancelOnEscape?: boolean
  /** `'frame'` calls `onMove` at most once per animation frame. */
  batch?: 'frame'
}

function usePointerDrag(handlers: PointerDragHandlers): {
  start: (event: PointerEvent) => void
  stop: () => void
  isDragging: Ref<boolean>
}
```

| Return | What it does |
| --- | --- |
| `start(event)` | Begins the gesture from a `pointerdown` event. Captures the pointer on `event.currentTarget`, then subscribes to `pointermove`, `pointerup` and `pointercancel` on `window`. With `threshold`, the capture waits until the pointer passes it. |
| `stop()` | Releases the capture and unsubscribes. It does not call `onEnd`. |
| `isDragging` | `true` from `start` until the gesture ends or `stop` runs. |

## Behaviour

- **One pointer at a time.** `start` stores the `pointerId` of the press. Moves and releases from any other pointer, such as a second finger, are ignored.
- **A release or a cancel ends the gesture.** The composable releases the capture and removes the listeners first, and then calls `onEnd`. By the time `onEnd` runs, `isDragging` is already `false`. `canceled` is `true` after `pointercancel`, and after Escape with `cancelOnEscape`.
- **A lost mouse release ends the gesture.** A mouse move with no button down means the page did not receive the release, for example because it happened outside the window. The gesture ends there, as not canceled.
- **`threshold` keeps a small press a click.** Until the pointer passes it, `onStart` and `onMove` do not run and the pointer is not captured. `onEnd` still runs for a press that never passed it, so do not expect a move before every `onEnd`.
- **`axis: 'x'` is for a gesture that only moves to the side.** A vertical move then never passes `threshold`, so the press keeps its click.
- **A drag past `threshold` ignores its click.** The release sends a click to whatever is under the pointer, such as a link. The composable stops that one click. Without `threshold`, no click is stopped, because every press would count as a drag.
- **`cancelOnEscape` acts only after the threshold.** Before that, Escape goes to the page as usual. After it, the composable stops the key, so a popup around the gesture stays open.
- **`batch: 'frame'` holds moves until the next animation frame**, and reports only the latest. A held move runs before `onEnd`, so the last position is never lost.
- **`start` is ignored while a gesture is running.** A host that wants to begin a new gesture over an old one calls `stop()` first. `Slider` does this.
- **Capture is best effort.** If `setPointerCapture` throws, for example on a synthetic event, the gesture still runs from the `window` listeners.
- **It cleans up after itself.** The scope disposal calls `stop`, so a drag in progress never leaves a listener on `window`.

## Notes

- **`stop()` and disposal do not call `onEnd`.** A host that must finish its work when the gesture is cut short, such as a Slider that becomes disabled mid-drag, has to do that itself.
- **It does not filter the press.** It does not check `button` or `isPrimary`, and it does not call `preventDefault`. The callers do: the Slider and the schedule gestures return early unless `event.button === 0`, and the Slider also requires `isPrimary`.
- **It does not stop touch scrolling.** Put `touch-action: none` on the element, for example the `touch-none` class. Without it, a touch drag scrolls the page and the browser sends `pointercancel`.
- Listeners are added to `window`, so call `start` only in the browser, from an event handler.
