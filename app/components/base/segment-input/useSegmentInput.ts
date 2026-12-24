import type { MaybeRefOrGetter, Ref } from 'vue'
import type { PendingDigits, SegmentLayout, SegmentSpec, SegmentValues } from './segmentModel'
import { emptyValues, endValue, isLiteral, removeFrom, specsOf, stepValue, textOf, typeDigit, typeLetter, valueOfText } from './segmentModel'

export interface UseSegmentInputOptions {
  layout: MaybeRefOrGetter<SegmentLayout>
  /** The committed values. A Segment with Pending Digits keeps its old value until it is done. */
  values: Ref<SegmentValues>
  /** The group element. The composable finds each Segment in it by `data-type`. */
  root: Readonly<Ref<HTMLElement | null>>
  disabled?: MaybeRefOrGetter<boolean | undefined>
  readonly?: MaybeRefOrGetter<boolean | undefined>
  /** Reads pasted text as values for every Segment. `null` ignores the paste. */
  parse?: MaybeRefOrGetter<((text: string) => SegmentValues | null) | undefined>
  onFocusSegment?: (key: string) => void
  /** Focus left every Segment. A switch to another window is not a leave. */
  onLeave?: () => void
}

export interface SegmentItem {
  kind: 'segment'
  key: string
  spec: SegmentSpec
  /** The Pending Digits while the user types, else the padded value or option name. */
  text: string
  value: number | null
  empty: boolean
  pending: boolean
}

export interface LiteralItem {
  kind: 'literal'
  key: string
  text: string
}

/** The `data-slot` of the row that holds the Segments and literals. */
export const SEGMENTS_SLOT = 'segment-input-segments'

const STEP_KEYS = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End'])

export function useSegmentInput(options: UseSegmentInputOptions) {
  const { values, root } = options
  const layout = computed(() => toValue(options.layout))
  const specs = computed(() => specsOf(layout.value))
  const pending = ref<PendingDigits | null>(null)
  const editable = () => !toValue(options.disabled) && !toValue(options.readonly)

  /**
   * The Segment that typing moved focus into. A separator typed next is then the user's own
   * move to that Segment, so it must not move focus again: `9:` gives `09:` and focus stays
   * on the minute.
   */
  let advancedTo: string | null = null

  /**
   * The values that the user sees. A write updates them at once, and a controlled model only
   * after the parent renders, so one keystroke that fills two Segments must read them here.
   */
  const current = shallowRef(values.value)
  const valueOf = (key: string) => current.value[key] ?? null
  const specOf = (key: string) => specs.value.find(spec => spec.key === key)
  const textFor = (spec: SegmentSpec) =>
    pending.value?.key === spec.key ? pending.value.text : textOf(spec, valueOf(spec.key))

  const items = computed(() => {
    let literals = 0
    return layout.value.map((item): SegmentItem | LiteralItem => {
      if (isLiteral(item)) return { kind: 'literal', key: `literal-${literals++}`, text: item.literal }
      const isPending = pending.value?.key === item.key
      const value = valueOf(item.key)
      return {
        kind: 'segment',
        key: item.key,
        spec: item,
        text: textFor(item),
        value,
        empty: value === null && !isPending,
        pending: isPending,
      }
    })
  })

  watch(layout, () => {
    if (pending.value && !specOf(pending.value.key)) pending.value = null
  })
  // A write from outside, such as a column pick, replaces what the user was typing there.
  watch(values, (next) => {
    if (next === current.value) return
    const key = pending.value?.key
    if (key && (next[key] ?? null) !== valueOf(key)) pending.value = null
    current.value = next
  })

  function commit(next: SegmentValues) {
    current.value = next
    values.value = next
  }

  function elementOf(key: string) {
    return root.value?.querySelector<HTMLInputElement>(`input[data-type="${key}"]`) ?? null
  }

  function focus(key = specs.value[0]?.key) {
    if (key) elementOf(key)?.focus({ preventScroll: true })
  }

  /** The key of the Segment `offset` places after `key`, in document order. */
  function neighbourOf(key: string, offset: 1 | -1) {
    const index = specs.value.findIndex(spec => spec.key === key)
    return specs.value[index + offset]?.key ?? null
  }

  function setValue(key: string, value: number | null) {
    if (pending.value?.key === key) pending.value = null
    if (valueOf(key) !== value) commit({ ...current.value, [key]: value })
  }

  function commitPending() {
    const digits = pending.value
    const spec = digits && specOf(digits.key)
    if (!digits || !spec) return
    setValue(digits.key, valueOfText(spec, digits.text))
  }

  function clear() {
    pending.value = null
    commit(emptyValues(layout.value))
  }

  /**
   * Characters typed into a Segment. Digits fill it, a letter picks an option, and a
   * separator moves on. When a Segment is done, the remaining characters go to the next one.
   */
  function insert(key: string, text: string) {
    let current = key
    const advance = () => {
      const next = neighbourOf(current, 1)
      if (!next) {
        commitPending()
        return false
      }
      focus(next)
      current = next
      advancedTo = next
      return true
    }
    for (const char of text) {
      const spec = specOf(current)
      if (!spec) return
      const justAdvanced = advancedTo === current
      advancedTo = null
      if (/\d/.test(char) && !spec.options) {
        const typed = typeDigit(spec, pending.value, char)
        if (!typed.done) {
          pending.value = typed.pending
          continue
        }
        setValue(current, typed.value)
        if (!advance()) return
      } else if (/\p{L}/u.test(char)) {
        // A letter in a number Segment can still pick the option, as `9p` does in 12-hour time.
        const target = spec.options ? spec : specs.value.find(item => item.options && typeLetter(item, char) !== undefined)
        const value = target && typeLetter(target, char)
        if (!target || value === undefined) continue
        setValue(target.key, value)
        if (target === spec && !advance()) return
      } else {
        if (justAdvanced || (pending.value?.key !== current && valueOf(current) === null)) continue
        commitPending()
        if (!advance()) return
      }
    }
  }

  function remove(key: string, backward: boolean) {
    const spec = specOf(key)
    if (!spec) return
    const result = removeFrom(spec, valueOf(key), pending.value, backward)
    pending.value = result.pending
    if (result.value !== valueOf(key)) setValue(key, result.value)
    if (result.moveBack) {
      const previous = neighbourOf(key, -1)
      if (previous) focus(previous)
    }
  }

  function step(key: string, keyName: string) {
    const spec = specOf(key)
    if (!spec) return
    commitPending()
    if (keyName === 'Home' || keyName === 'End') {
      setValue(key, endValue(spec, keyName === 'Home' ? 'first' : 'last'))
      return
    }
    const direction = keyName === 'ArrowUp' || keyName === 'PageUp' ? 1 : -1
    const size = keyName.startsWith('Page') ? spec.pageStep ?? spec.step : spec.step
    setValue(key, stepValue(spec, valueOf(key), direction, size))
  }

  /** Writes the text the state stands for. The browser may have written other text, as an IME does. */
  function write(el: HTMLInputElement, key: string) {
    const spec = specOf(key)
    const text = spec ? textFor(spec) : ''
    if (el.value !== text) el.value = text
    if (document.activeElement === el) select(el)
  }

  // iOS scrolls the page to the top when a field selects its text inside a key handler.
  let frame = 0
  function select(el: HTMLInputElement) {
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(() => {
      if (document.activeElement === el) el.select()
    })
  }
  let leaveTimer: ReturnType<typeof setTimeout> | undefined
  onScopeDispose(() => {
    cancelAnimationFrame(frame)
    clearTimeout(leaveTimer)
  })

  /**
   * Text that the browser wrote anyway: an IME commit, or an edit that sent no `beforeinput`.
   * Its digits fill the Segment. NFKC turns the full-width digits of a Japanese IME into ASCII.
   */
  function adopt(el: HTMLInputElement, key: string) {
    const spec = specOf(key)
    const shown = spec ? textFor(spec) : ''
    if (!spec || el.value === shown || !editable()) {
      write(el, key)
      return
    }
    const text = el.value.normalize('NFKC')
    const digits = filterNumberOnly(text)
    if (spec.options || digits === '') {
      const letter = text.replace(/\P{L}/gu, '').slice(-1)
      if (letter) insert(key, letter)
      else setValue(key, null)
    } else {
      const added = shown && text.startsWith(shown) ? digits.slice(filterNumberOnly(shown).length) : digits
      insert(key, added || digits.slice(-1))
    }
    write(el, key)
  }

  const on = {
    keydown(event: KeyboardEvent, key: string) {
      if (isComposing(event) || event.altKey || event.ctrlKey || event.metaKey) return
      const name = event.key
      if (name === 'ArrowLeft' || name === 'ArrowRight') {
        event.preventDefault()
        const next = neighbourOf(key, name === 'ArrowRight' ? 1 : -1)
        if (next) focus(next)
      } else if (STEP_KEYS.has(name)) {
        event.preventDefault()
        if (editable()) step(key, name)
      } else if (name === 'Backspace' || name === 'Delete') {
        // WebKit sends no `beforeinput` when a field has nothing to remove, so the key handles both.
        event.preventDefault()
        if (editable()) remove(key, name === 'Backspace')
      } else if (name === 'Enter') {
        commitPending()
      }
    },
    beforeinput(event: InputEvent, key: string) {
      // The composition text is not cancelable. `adopt` reads it when the composition ends.
      if (event.isComposing && !event.cancelable) return
      if (event.inputType === 'insertLineBreak') {
        commitPending()
        return
      }
      event.preventDefault()
      if (!editable()) return
      const type = event.inputType
      if (type.startsWith('insert') && type !== 'insertFromPaste' && type !== 'insertFromDrop' && event.data)
        insert(key, event.data)
      else if (type.startsWith('delete'))
        remove(key, type.includes('Backward'))
    },
    input(event: Event, key: string) {
      if ((event as InputEvent).isComposing) return
      adopt(event.target as HTMLInputElement, key)
    },
    // Browsers differ on whether an `input` follows the end of a composition.
    compositionend(event: CompositionEvent, key: string) {
      adopt(event.target as HTMLInputElement, key)
    },
    paste(event: ClipboardEvent) {
      event.preventDefault()
      const text = event.clipboardData?.getData('text/plain')?.trim()
      const parse = toValue(options.parse)
      if (!text || !parse || !editable()) return
      const parsed = parse(text)
      if (!parsed) return
      pending.value = null
      commit({ ...current.value, ...parsed })
    },
    focus(event: FocusEvent, key: string) {
      options.onFocusSegment?.(key)
      select(event.target as HTMLInputElement)
    },
    // The leave check waits one task: during `focusout`, the next element does not have focus
    // yet. A switch to another window keeps `document.activeElement` in the field.
    focusout(_event: FocusEvent, key: string) {
      advancedTo = null
      if (pending.value?.key === key) commitPending()
      clearTimeout(leaveTimer)
      leaveTimer = setTimeout(() => {
        if (!isNodeInside(root.value, document.activeElement)) options.onLeave?.()
      })
    },
  }

  /**
   * The Segment that a click on the box focuses, so the whole box takes a click as one field
   * does. A click after the last Segment, or on the suffix, starts the entry: it goes to the
   * first empty Segment, else to the first Segment. A click on a literal or before the first
   * Segment goes to the nearest Segment. A control in the suffix keeps its own click.
   */
  function segmentForClick(event: MouseEvent) {
    const target = event.target as HTMLElement
    // `closest` can also find a parent of the field, such as a dialog panel with `tabindex="-1"`.
    const isControl = isNodeInside(root.value, target.closest(focusableSelector))
    if (!editable() || isControl) return null
    const elements = specs.value.map(spec => elementOf(spec.key)).filter(el => el !== null)
    const [first] = elements
    if (!first) return null
    const inSuffix = target !== root.value && !target.closest(`[data-slot="${SEGMENTS_SLOT}"]`)
    // The Segments always run left to right (DESIGN.md — Direction), so "after" is to the right.
    if (inSuffix || event.clientX > elements.at(-1)!.getBoundingClientRect().right) {
      const firstEmpty = items.value.find(item => item.kind === 'segment' && item.empty)
      return (firstEmpty && elementOf(firstEmpty.key)) || first
    }
    const distance = (el: HTMLElement) => {
      const { left, right } = el.getBoundingClientRect()
      return Math.max(left - event.clientX, event.clientX - right, 0)
    }
    return elements.reduce((best, el) => (distance(el) < distance(best) ? el : best))
  }

  const rootOn = {
    mousedown(event: MouseEvent) {
      if (segmentForClick(event)) event.preventDefault()
    },
    click(event: MouseEvent) {
      segmentForClick(event)?.focus({ preventScroll: true })
    },
  }

  // A Segment's text changes after a key, and the browser then drops the selection.
  watch(items, () => {
    const el = document.activeElement
    if (el instanceof HTMLInputElement && root.value?.contains(el)) select(el)
  }, { flush: 'post' })

  return { items, focus, clear, on, rootOn }
}
