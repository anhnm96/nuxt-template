import type { InjectionKey, MaybeRefOrGetter, Ref } from 'vue'
import type { ColumnConstraints, ColumnResizeMode } from './columnWidths'
import type { ResizeTrigger } from '~/utils/splitterLayout'
import { layoutsEqual, total } from '~/utils/splitterLayout'
import { clampWidth, columnLimits, columnRange, defaultWidths, edgeOf, fitLayout, moveHandle, resizeExpand, toPercent, toPixels } from './columnWidths'

export interface UseColumnResizeOptions {
  /** One entry per column, in order. A change of length starts the widths again. */
  columns: MaybeRefOrGetter<ColumnConstraints[]>
  /**
   * The committed widths. Fit mode and expand mode use pixels. Fluid mode uses percent of the
   * table. The composable writes this ref when a change ends: on release, on a key, and when a
   * change of limits moves a column. The composable fits a width that breaks a limit.
   */
  widths: Ref<number[] | undefined>
  /** @defaultValue 'fit' */
  mode?: MaybeRefOrGetter<ColumnResizeMode>
  /**
   * During a drag, the columns keep their widths, and a guide line shows where the release puts
   * the handle. The release sets the widths.
   * @defaultValue false
   */
  lazy?: MaybeRefOrGetter<boolean>
  /** In pixels. @defaultValue 10 */
  keyboardStep?: MaybeRefOrGetter<number>
  disabled?: MaybeRefOrGetter<boolean>
  /**
   * The `<table>`. It gives the direction and the height of the guide line. In fluid mode, its
   * width converts the pixel limits to percent.
   */
  table: Readonly<Ref<HTMLElement | null>>
}

/** How far the pointer moves before a press on a handle becomes a drag. */
const DRAG_THRESHOLD = 3

const KEYS = new Set(['ArrowLeft', 'ArrowRight', 'Home', 'End', 'Enter'])

/** A pixel width this close to `collapsedWidth` is collapsed. Fluid widths carry float noise. */
const COLLAPSED_TOLERANCE = 0.5

export type ColumnResize = ReturnType<typeof useColumnResize>

export const columnResizeKey: InjectionKey<ColumnResize> = Symbol('ColumnResize')

/**
 * The widths of the columns of a `<table>`, and the drag and the keyboard of the handles in its
 * header cells. Bind `tableStyle` to the table and `columnStyle(index)` to each `<col>`. Each
 * `ColumnResizeHandle` inside the same component finds this state by injection. See README.md
 * beside this file.
 */
export function useColumnResize(options: UseColumnResizeOptions) {
  const mode = () => toValue(options.mode) ?? 'fit'
  const isFluid = () => mode() === 'fluid'
  const columns = () => toValue(options.columns)
  const disabled = () => !!toValue(options.disabled)
  const isRtl = () => !!options.table.value && getComputedStyle(options.table.value).direction === 'rtl'

  /** The measured table width in pixels. `null` until the table is mounted and has a width. */
  const tableWidth = ref<number | null>(null)

  function measure() {
    const width = options.table.value?.getBoundingClientRect().width ?? 0
    tableWidth.value = width > 0 ? width : null
  }

  useResizeObserver(options.table, () => measure())

  /*
    The model is in pixels, or in percent in fluid mode. Fit and fluid mode both work on a percent
    Layout of a width in pixels: fluid mode's model is that Layout already, of the measured
    table. Before the table has a width, fluid mode uses the sum of the default widths, so the
    ARIA values of a server render are an estimate.
  */
  const fluidWidth = () => tableWidth.value ?? total(defaultWidths(columns()))
  const asLayout = (model: number[]) =>
    isFluid() ? { layout: model, width: fluidWidth() } : { layout: toPercent(model), width: total(model) }
  const fromLayout = (layout: number[], width: number) => (isFluid() ? layout : toPixels(layout, width))
  const toPx = (model: number[]) => (isFluid() ? toPixels(model, fluidWidth()) : model)

  /** In fit and fluid mode, the sum stays the same where the limits allow. */
  function fitModel(model: number[], constraints: ColumnConstraints[]) {
    if (mode() === 'expand') return model.map((width, index) => clampWidth(constraints[index]!, width))
    // Without a measured width, the pixel limits have no percent value yet.
    if (isFluid() && !tableWidth.value) return toPercent(model)
    const { layout, width } = asLayout(model)
    return width ? fromLayout(fitLayout(layout, constraints, width), width) : model
  }

  function initialWidths(constraints: ColumnConstraints[]) {
    const model = options.widths.value
    if (model?.length === constraints.length) return fitModel(model, constraints)
    return isFluid() ? toPercent(defaultWidths(constraints)) : defaultWidths(constraints)
  }

  const committed = ref<number[]>(initialWidths(columns()))
  /** The widths of a drag, which the release commits. A drag that is not lazy shows them. */
  const draft = shallowRef<number[] | null>(null)
  /** What the columns show: the draft of a drag that is not lazy, the committed widths otherwise. */
  const widths = computed(() => (!toValue(options.lazy) && draft.value) || committed.value)
  const pixels = computed(() => toPx(widths.value))

  /** Makes `next` the widths and writes the model. Equal widths commit nothing. */
  function commit(next: number[]) {
    if (layoutsEqual(next, committed.value)) return
    committed.value = next
    const model = options.widths.value
    if (!model || !layoutsEqual(model, next)) options.widths.value = next
  }

  const isCollapsed = (column: ColumnConstraints, width: number) =>
    !!column.collapsible && Math.abs(width - columnLimits(column).collapsedSize) < COLLAPSED_TOLERANCE

  /**
   * The width of a column before it collapsed, in model units, by index. Enter opens the column
   * at this width again, so a fluid column gets back its share of the table. A change of mode or
   * of the number of columns forgets it.
   */
  const widthBeforeCollapse = new Map<number, number>()

  /**
   * Commits a change by the user, and remembers the width of each column that it collapses.
   * Both arrays are in the same mode, so their pixels compare.
   */
  function change(next: number[]) {
    const before = toPx(committed.value)
    const after = toPx(next)
    columns().forEach((column, index) => {
      if (isCollapsed(column, after[index]!) && !isCollapsed(column, before[index]!)) widthBeforeCollapse.set(index, committed.value[index]!)
    })
    commit(next)
  }

  watch(options.widths, (model) => {
    const constraints = columns()
    if (model?.length === constraints.length) commit(fitModel(model, constraints))
  })

  /** Whether the first fit after mount is done. That fit is not a change, so it writes no model. */
  let mounted = false
  onMounted(() => {
    measure()
    committed.value = fitModel(committed.value, columns())
    mounted = true
  })

  // A change of limits, of mode or of the width of a fluid table fits the widths again. A change
  // of length starts again. A change between fluid and pixel modes converts the units first.
  watch([columns, mode, () => (isFluid() ? tableWidth.value : null)], ([constraints, nextMode], [previous, previousMode]) => {
    if (!mounted) return
    if (constraints.length !== previous.length || nextMode !== previousMode) widthBeforeCollapse.clear()
    if (constraints.length !== previous.length) {
      committed.value = initialWidths(constraints)
      return
    }
    let current = committed.value
    if (previousMode === 'fluid' && nextMode !== 'fluid') current = toPixels(current, fluidWidth())
    else if (previousMode !== 'fluid' && nextMode === 'fluid') current = toPercent(current)
    commit(fitModel(current, constraints))
  }, { deep: true })

  const tableStyle = computed(() => ({
    tableLayout: 'fixed' as const,
    width: isFluid() ? '100%' : `${total(widths.value)}px`,
  }))

  const columnStyle = (index: number) => ({ width: `${widths.value[index] ?? 0}${isFluid() ? '%' : 'px'}` })

  /** Whether column `index` has a handle. In fit and fluid mode, the last column has no neighbour after it. */
  const resizable = (index: number) => index >= 0 && index < (mode() === 'expand' ? columns().length : columns().length - 1)

  /** The limits of column `index`, in pixels. */
  const range = (index: number) => columnRange(columns(), pixels.value, index, mode())

  /** Moves the handle of column `index` by `delta` pixels from the model `from`. */
  function move(index: number, delta: number, trigger: ResizeTrigger, from: number[]) {
    if (mode() === 'expand') return resizeExpand(from, columns(), index, delta, trigger)
    const { layout, width } = asLayout(from)
    return fromLayout(moveHandle({ layout, columns: columns(), tableWidth: width, index, delta, trigger }), width)
  }

  /**
   * Measures a fluid table before a drag or a key, and fits the widths to the new pixel limits.
   * The ResizeObserver reports after layout, so it has not yet seen a change of size in the same
   * task. The drag and the key then start from widths that obey the limits.
   */
  function measureFluid() {
    if (!isFluid()) return
    measure()
    commit(fitModel(committed.value, columns()))
  }

  // ------------------------------------------------------------------- pointer

  const draggedIndex = ref<number | null>(null)
  /**
   * In a lazy drag, how far the guide line is from the handle, in pixels toward the right. It
   * shows the end edge of the column where the release puts it, inside the limits. It is `null`
   * until the pointer passes the drag threshold, so a click shows no line.
   */
  const guideOffset = ref<number | null>(null)
  let dragFrom = { x: 0, widths: [] as number[], edge: 0, sign: 1 }

  const drag = usePointerDrag({
    threshold: DRAG_THRESHOLD,
    cancelOnEscape: true,
    batch: 'frame',
    onMove(event) {
      const index = draggedIndex.value
      if (index === null) return
      draft.value = move(index, (event.clientX - dragFrom.x) * dragFrom.sign, 'pointer', dragFrom.widths)
      if (toValue(options.lazy)) guideOffset.value = (edgeOf(toPx(draft.value), index) - dragFrom.edge) * dragFrom.sign
    },
    onEnd(_event, canceled) {
      const next = draft.value
      endDrag()
      if (!canceled && next) change(next)
    },
  })

  function endDrag() {
    draggedIndex.value = null
    guideOffset.value = null
    draft.value = null
  }

  /**
   * Starts a drag of the handle of column `index` from a press. Returns `false` when the press
   * cannot drag. The drag captures the pointer on `event.currentTarget`, so call this while the
   * event is dispatched.
   */
  function startDrag(event: PointerEvent, index: number) {
    if (event.button !== 0 || !event.isPrimary || disabled() || !resizable(index)) return false
    measureFluid()
    const from = committed.value
    dragFrom = { x: event.clientX, widths: from, edge: edgeOf(toPx(from), index), sign: isRtl() ? -1 : 1 }
    draggedIndex.value = index
    drag.start(event)
    return true
  }

  watch(disabled, (value) => {
    if (!value || draggedIndex.value === null) return
    drag.stop()
    endDrag()
  })

  // ------------------------------------------------------------------ keyboard

  /**
   * The column that Enter collapses or opens: the column before the handle, or else the column
   * after it. In expand mode, the handle changes only the column before it.
   */
  function collapsibleNear(index: number) {
    const constraints = columns()
    if (constraints[index]!.collapsible) return index
    if (mode() !== 'expand' && constraints[index + 1]?.collapsible) return index + 1
    return null
  }

  /** The distance in pixels to move the handle of column `index`, so that column `column` has `width` pixels. */
  function deltaToWidth(index: number, column: number, width: number) {
    const current = toPx(committed.value)[column]!
    return column === index ? width - current : current - width
  }

  function onEnter(event: KeyboardEvent, index: number) {
    const near = collapsibleNear(index)
    if (near === null) return
    const { minSize, collapsedSize } = columnLimits(columns()[near]!)
    const current = toPx(committed.value)[near]!
    const remembered = widthBeforeCollapse.get(near) ?? 0
    const width = isCollapsed(columns()[near]!, current)
      ? Math.max(isFluid() ? (remembered * fluidWidth()) / 100 : remembered, minSize)
      : collapsedSize
    event.preventDefault()
    change(move(index, deltaToWidth(index, near, width), 'api', committed.value))
  }

  function onHandleKeydown(event: KeyboardEvent, index: number) {
    if (!KEYS.has(event.key) || disabled() || !resizable(index) || draggedIndex.value !== null) return
    measureFluid()
    if (event.key === 'Enter') return onEnter(event, index)
    const width = toPx(committed.value)[index]!
    const step = toValue(options.keyboardStep) ?? 10
    const forward = isRtl() ? 'ArrowLeft' : 'ArrowRight'
    const { min, max } = range(index)

    let targetWidth: number
    let trigger: ResizeTrigger = 'api'
    if (event.key === 'Home') {
      targetWidth = min
    } else if (event.key === 'End') {
      if (max === undefined) return
      targetWidth = max
    } else {
      targetWidth = width + (event.key === forward ? step : -step)
      trigger = 'keyboard'
    }
    event.preventDefault()
    change(move(index, deltaToWidth(index, index, targetWidth), trigger, committed.value))
  }

  const columnResize = {
    /** What the columns show, in model units. It follows a drag that is not lazy. */
    widths,
    /** `widths` in pixels in every mode. The ARIA values and the limits use it. */
    pixels,
    table: options.table,
    tableStyle,
    columnStyle,
    resizable,
    range,
    draggedIndex,
    guideOffset,
    disabled,
    startDrag,
    onHandleKeydown,
  }
  provide(columnResizeKey, columnResize)
  return columnResize
}

export function injectColumnResize() {
  const columnResize = inject(columnResizeKey, null)
  if (!columnResize) throw new Error('ColumnResizeHandle must be inside the component that calls useColumnResize')
  return columnResize
}
