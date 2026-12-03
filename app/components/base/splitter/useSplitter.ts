import type { MaybeRefOrGetter, Ref } from 'vue'
import type { DragDraft, DragLanding, PanelConstraints, ResizeTrigger, ResolvedConstraints } from '~/utils/splitterLayout'

export type SplitterOrientation = 'horizontal' | 'vertical'

export interface UseSplitterOptions {
  panels: MaybeRefOrGetter<PanelConstraints[]>
  /**
   * A stable key per Panel. The group stores the size before a collapse under this key, and
   * moves each size with its key when the Panels change order.
   */
  keys: MaybeRefOrGetter<string[]>
  orientation: MaybeRefOrGetter<SplitterOrientation>
  /** In percent of the group. */
  keyboardStep: MaybeRefOrGetter<number>
  disabled: MaybeRefOrGetter<boolean>
  /**
   * The Panels keep the committed Layout during a drag, and only `dragOffset` follows the
   * pointer. The release commits as usual.
   */
  lazy?: MaybeRefOrGetter<boolean>
  /** Saves the Layout in `localStorage` under this id, and restores it on mount. */
  autoSaveId?: MaybeRefOrGetter<string | undefined>
  root: Readonly<Ref<HTMLElement | null>>
  /** The handle elements of this group, in document order. */
  handles: () => HTMLElement[]
  /** The committed Layout from outside, in percent. The group uses it only with one size per Panel. */
  model: Ref<number[] | undefined>
  onCollapse: (index: number) => void
  onExpand: (index: number) => void
}

/** How far the pointer moves before a press on a handle becomes a drag. */
const DRAG_THRESHOLD = 3

export interface DragCallbacks {
  /** Runs when the press becomes a drag. A press that stays below the threshold never runs it. */
  onStart?: () => void
  /** Runs once when the press ends: on release, Escape, cancel, or when the group becomes disabled. */
  onEnd?: () => void
}

/**
 * The state of a Splitter: the committed Layout, the Draft Layout of a drag, and the keyboard.
 * The size arithmetic is in `~/utils/splitterLayout`. See DESIGN.md beside this file.
 */
export function useSplitter(options: UseSplitterOptions) {
  const isHorizontal = () => toValue(options.orientation) === 'horizontal'
  const isRtl = () => isHorizontal() && !!options.root.value && getComputedStyle(options.root.value).direction === 'rtl'

  /**
   * The space that the Panels share, in pixels along the orientation: the group without its
   * handles. `null` until the group is mounted. Percentages are of this space.
   */
  const groupSize = ref<number | null>(null)

  function measure() {
    const root = options.root.value
    if (!root) return null
    const along = (el: Element) => {
      const rect = el.getBoundingClientRect()
      return isHorizontal() ? rect.width : rect.height
    }
    const size = along(root) - options.handles().reduce((sum, el) => sum + along(el), 0)
    groupSize.value = size > 0 ? size : null
    return groupSize.value
  }

  useResizeObserver(options.root, () => measure())

  /**
   * `null` while a pixel constraint waits for the group size. Only a pixel constraint reads the
   * group size, so a group in percent does not resolve again on each resize.
   */
  const constraints = computed(() => {
    const panels = toValue(options.panels)
    return resolveConstraints(panels, panels.some(panel => panel.sizeUnit === 'px') ? groupSize.value : null)
  })

  const layout = ref<number[] | null>(null)
  /** The drag's Draft Layout and the Layout that its release commits. `null` outside a drag. */
  const draft = shallowRef<DragDraft | null>(null)
  /** What the Panels show: the Draft during a drag, unless `lazy`, and the committed Layout otherwise. */
  const shown = computed(() => (toValue(options.lazy) ? layout.value : draft.value?.layout ?? layout.value))

  /** The model if it fits the Panels, otherwise the default Layout. */
  function initialLayout(resolved: ResolvedConstraints[]) {
    const model = options.model.value
    return model?.length === resolved.length ? validateLayout(model, resolved) : defaultLayout(resolved)
  }

  /** The key of each size in `layout`, from the last fit. */
  let layoutKeys: string[] = []

  /** Whether the group is mounted. Each Panel has registered by then. */
  let mounted = false
  onMounted(() => {
    measure()
    fit(constraints.value, groupSize.value, groupSize.value)
    mounted = true
    restore()
  })

  /*
    A change to the Panels, their constraints or the group size fits the Layout to them again.
    With the same number of Panels, the current Layout is kept as far as the constraints allow.
    After a change of group size, a pixel Panel keeps its size in pixels first.
  */
  watch([constraints, groupSize], ([resolved, size], [, previousSize]) => fit(resolved, size, previousSize ?? null), { immediate: true })

  /** `sizes` in the order of `keys`, when `keys` holds the same Panels as `from` in a new order. */
  function reorder(sizes: number[], from: string[], keys: string[]) {
    if (from.length !== keys.length || keys.every((key, index) => key === from[index])) return sizes
    const moved = keys.map(key => sizes[from.indexOf(key)])
    return moved.every(size => size !== undefined) ? moved as number[] : sizes
  }

  function fit(resolved: ResolvedConstraints[] | null, size: number | null, previousSize: number | null) {
    if (!resolved) return
    const current = layout.value
    const from = layoutKeys
    layoutKeys = toValue(options.keys)
    // The first Layout is not a change, so it writes no model and reports nothing. The Panels
    // register one at a time while the group renders, and Vue can run this between two of
    // them. So every Layout before the group mounts is a first Layout.
    if (!mounted || !current?.length) {
      layout.value = initialLayout(resolved)
      return
    }
    if (current.length !== resolved.length) return commit(initialLayout(resolved), { events: false })
    const reordered = reorder(current, from, layoutKeys)
    const rescaled = layoutForGroupSize(reordered, toValue(options.panels), previousSize, size)
    const next = validateLayout(rescaled, resolved)
    // A Panel that only moved did not collapse or expand.
    if (!layoutsEqual(current, next)) commit(next, { events: reordered === current })
  }

  watch(options.model, (model) => {
    const resolved = constraints.value
    if (!model || !resolved || model.length !== resolved.length) return
    if (layout.value && layoutsEqual(model, layout.value)) return
    commit(validateLayout(model, resolved))
  })

  const isCollapsed = (sizes: number[], resolved: ResolvedConstraints[], index: number) =>
    !!resolved[index]?.collapsible && sizes[index] != null && equal(sizes[index], resolved[index].collapsedSize)

  /** The size of a Panel before it collapsed, in percent, by key, for `expand` and Enter. */
  const sizeBeforeCollapse = new Map<string, number>()
  const keyOf = (index: number) => toValue(options.keys)[index]!

  /**
   * Makes `next` the Layout and writes the model. With `events`, it compares each Panel with
   * the old Layout and reports a collapse or an expand. The `splitterLayout` functions return
   * the same array when nothing changes, so that array commits nothing.
   */
  function commit(next: number[], { events = true } = {}) {
    const previous = layout.value
    if (next === previous) return
    const resolved = constraints.value
    layout.value = next
    if (!options.model.value || !layoutsEqual(options.model.value, next)) options.model.value = next
    if (events && previous && resolved && previous.length === next.length) {
      next.forEach((_, index) => {
        const was = isCollapsed(previous, resolved, index)
        const is = isCollapsed(next, resolved, index)
        if (!was && is) {
          sizeBeforeCollapse.set(keyOf(index), previous[index]!)
          options.onCollapse(index)
        } else if (was && !is) {
          options.onExpand(index)
        }
      })
    }
    save()
  }

  // ------------------------------------------------------------------ autosave

  interface SavedLayout {
    layout: number[]
    /** The group size of `layout`, so that a pixel Panel keeps its pixels in a new window size. */
    groupSize: number | null
    sizeBeforeCollapse: Record<string, number>
  }

  const storageKey = () => {
    const id = toValue(options.autoSaveId)
    return id ? `splitter:${id}` : null
  }

  // `localStorage` can throw, for example when the site data is blocked. Saving is a
  // convenience, so `save` and `restore` ignore a failure.
  function save() {
    const key = storageKey()
    if (!key || !layout.value) return
    const saved: SavedLayout = { layout: layout.value, groupSize: groupSize.value, sizeBeforeCollapse: Object.fromEntries(sizeBeforeCollapse) }
    try {
      localStorage.setItem(key, JSON.stringify(saved))
    } catch {}
  }

  /**
   * Restores a saved Layout on mount, not during setup: the server has no `localStorage`, so
   * the first render must not depend on it. A model that fits the Panels has priority.
   */
  function restore() {
    const key = storageKey()
    const resolved = constraints.value
    if (!key || !resolved || options.model.value?.length === resolved.length) return
    let saved: SavedLayout | undefined
    try {
      saved = JSON.parse(localStorage.getItem(key) ?? 'null') ?? undefined
    } catch {}
    if (!Array.isArray(saved?.layout) || saved.layout.length !== resolved.length) return
    for (const [panel, size] of Object.entries(saved.sizeBeforeCollapse ?? {})) sizeBeforeCollapse.set(panel, size)
    const rescaled = layoutForGroupSize(saved.layout, toValue(options.panels), saved.groupSize, groupSize.value)
    commit(validateLayout(rescaled, resolved), { events: false })
  }

  // ----------------------------------------------------------------------- API

  function resize(index: number, size: number) {
    const resolved = constraints.value
    if (!resolved || !layout.value) return
    const unit = toValue(options.panels)[index]?.sizeUnit
    const percent = unit === 'px' ? (size / (groupSize.value ?? measure() ?? 1)) * 100 : size
    const next = resizePanelTo(layout.value, resolved, index, percent)
    commit(next)
  }

  /** `handle` is the handle that moves. See `resizePanelTo` for its default. */
  function collapse(index: number, handle?: number) {
    const resolved = constraints.value
    if (!resolved || !layout.value || !resolved[index]?.collapsible) return
    const next = resizePanelTo(layout.value, resolved, index, resolved[index]!.collapsedSize, handle)
    commit(next)
  }

  /** `handle` is the handle that moves. See `resizePanelTo` for its default. */
  function expand(index: number, handle?: number) {
    const resolved = constraints.value
    if (!resolved || !layout.value || !isCollapsed(layout.value, resolved, index)) return
    const remembered = sizeBeforeCollapse.get(keyOf(index)) ?? 0
    const next = resizePanelTo(layout.value, resolved, index, Math.max(remembered, resolved[index]!.minSize), handle)
    commit(next)
  }

  const collapsed = (index: number) => {
    const resolved = constraints.value
    return !!resolved && !!shown.value && isCollapsed(shown.value, resolved, index)
  }

  // ------------------------------------------------------------------- pointer

  const draggedHandle = ref<number | null>(null)
  /** Set while a drag holds a collapsible Panel between its collapsed size and its minimum. */
  const landing = shallowRef<DragLanding | null>(null)
  /**
   * Not reactive. `startDrag` replaces it at the press, before the drag starts and sets
   * `draggedHandle`. Nothing changes it during the drag, so a computed that reads
   * `draggedHandle` first always sees the current one.
   */
  let dragFrom = { handle: 0, position: 0, layout: [] as number[], groupSize: 0, sign: 1 }
  let dragCallbacks: DragCallbacks = {}

  const positionOf = (event: PointerEvent) => (isHorizontal() ? event.clientX : event.clientY)

  /**
   * With `lazy`, how far the dragged handle is from its committed place, in pixels along the
   * screen axis. It comes from the Draft, so it stops where a Panel reaches a limit, and it
   * shows the eased collapse. 0 without `lazy` and outside a drag.
   */
  const dragOffset = computed(() => {
    const handle = draggedHandle.value
    const sizes = draft.value?.layout
    const committed = layout.value
    if (!toValue(options.lazy) || handle === null || !sizes || !committed) return 0
    const before = (sizes: number[]) => total(sizes.slice(0, handle + 1))
    return ((before(sizes) - before(committed)) / 100) * dragFrom.groupSize * dragFrom.sign
  })

  const drag = usePointerDrag({
    threshold: DRAG_THRESHOLD,
    cancelOnEscape: true,
    batch: 'frame',
    onStart() {
      draggedHandle.value = dragFrom.handle
      dragCallbacks.onStart?.()
    },
    onMove(event) {
      const resolved = constraints.value
      if (draggedHandle.value === null || !resolved || !dragFrom.groupSize) return
      const delta = ((positionOf(event) - dragFrom.position) * dragFrom.sign / dragFrom.groupSize) * 100
      const next = draftDrag({ layout: dragFrom.layout, constraints: resolved, handle: draggedHandle.value, delta })
      draft.value = next
      // A new object each frame would run every Panel's and handle's `landing` again.
      const panel = next.landing
      if (panel?.index !== landing.value?.index || panel?.collapsed !== landing.value?.collapsed) landing.value = panel
    },
    onEnd(_event, canceled) {
      // The release commits where the Panels land, not the eased sizes that the Draft shows.
      const next = draft.value?.release
      endDrag()
      if (!canceled && next && layout.value && !layoutsEqual(next, layout.value)) commit(next)
    },
  })

  /** Clears the drag state. The Draft is discarded; `onEnd` commits it first when it must. */
  function endDrag() {
    const end = dragCallbacks.onEnd
    dragCallbacks = {}
    draggedHandle.value = null
    draft.value = null
    landing.value = null
    end?.()
  }

  /**
   * Takes a press on `handle`. Returns `false` when the press cannot drag. The drag starts when
   * the pointer passes `DRAG_THRESHOLD`. The pressed handle owns the focus and the cursor,
   * because one press can drag handles of two groups. The drag captures the pointer on
   * `event.currentTarget`, so call this while the event is dispatched.
   */
  function startDrag(event: PointerEvent, handle: number, callbacks: DragCallbacks = {}) {
    if (event.button !== 0 || !event.isPrimary || toValue(options.disabled) || !layout.value || drag.isDragging.value) return false
    dragFrom = { handle, position: positionOf(event), layout: layout.value, groupSize: measure() ?? 0, sign: isRtl() ? -1 : 1 }
    dragCallbacks = callbacks
    drag.start(event)
    return true
  }

  // A Splitter that becomes disabled during a press discards the Draft.
  watch(() => toValue(options.disabled), (disabled) => {
    if (!disabled || !drag.isDragging.value) return
    drag.stop()
    endDrag()
  })

  // ------------------------------------------------------------------ keyboard

  /** The Panel that Enter collapses: the Panel before the handle, or else the Panel after it. */
  function collapsibleNear(handle: number, resolved: ResolvedConstraints[]) {
    if (resolved[handle]!.collapsible) return handle
    if (resolved[handle + 1]!.collapsible) return handle + 1
    return null
  }

  /** Moves the handle so the Panel before it has `size` percent. */
  function setBefore(handle: number, size: number, trigger: ResizeTrigger) {
    const resolved = constraints.value!
    const current = layout.value!
    const next = adjustLayout({ layout: current, constraints: resolved, handle, delta: size - current[handle]!, trigger })
    commit(next)
  }

  function onHandleKeydown(event: KeyboardEvent, handle: number) {
    const resolved = constraints.value
    const current = layout.value
    if (toValue(options.disabled) || !resolved || !current || drag.isDragging.value) return
    const [back, forward] = isHorizontal() ? (isRtl() ? ['ArrowRight', 'ArrowLeft'] : ['ArrowLeft', 'ArrowRight']) : ['ArrowUp', 'ArrowDown']
    const step = toValue(options.keyboardStep)
    const before = resolved[handle]!

    switch (event.key) {
      case back:
        setBefore(handle, current[handle]! - step, 'keyboard')
        break
      case forward:
        setBefore(handle, current[handle]! + step, 'keyboard')
        break
      case 'Home':
        setBefore(handle, before.collapsible ? before.collapsedSize : before.minSize, 'api')
        break
      case 'End':
        setBefore(handle, before.maxSize, 'api')
        break
      case 'Enter': {
        const index = collapsibleNear(handle, resolved)
        if (index === null) return
        // The pressed handle moves, also for the Panel after it.
        if (isCollapsed(current, resolved, index)) expand(index, handle)
        else collapse(index, handle)
        break
      }
      case 'F6':
        focusHandle(event.currentTarget as HTMLElement, event.shiftKey ? -1 : 1)
        break
      default:
        return
    }
    event.preventDefault()
  }

  /** Moves the focus to the next or previous handle of this group. The last handle leads to the first. */
  function focusHandle(from: HTMLElement, direction: 1 | -1) {
    const handles = options.handles()
    const index = handles.indexOf(from)
    handles[mod(index + direction, handles.length)]?.focus()
  }

  return {
    constraints,
    layout: shown,
    committed: readonly(layout),
    draggedHandle,
    dragOffset,
    landing,
    collapsed,
    collapse,
    expand,
    resize,
    startDrag,
    onHandleKeydown,
  }
}
