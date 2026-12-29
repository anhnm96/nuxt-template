import type { EffectScope } from 'vue'
import { effectScope } from 'vue'
import { usePointerDrag } from './usePointerDrag'

interface PointerProps {
  clientX?: number
  clientY?: number
  pointerId?: number
  pointerType?: string
  buttons?: number
}

/** A pointer-shaped event. happy-dom's `PointerEvent` is not needed for what is read here. */
function pointerEvent(type: string, props: PointerProps = {}) {
  const event = new Event(type, { bubbles: true, cancelable: true })
  Object.assign(event, { clientX: 0, clientY: 0, pointerId: 1, pointerType: '', buttons: 1, ...props })
  return event as PointerEvent
}

function pointer(type: string, props: PointerProps = {}) {
  window.dispatchEvent(pointerEvent(type, props))
}

/** Every test's drag stops afterwards, so a drag left running does not see the next test's events. */
const scopes: EffectScope[] = []

/** `start` reads `currentTarget`, so the press is dispatched on a real element. */
function setup(options: Partial<Parameters<typeof usePointerDrag>[0]> = {}) {
  const onMove = vi.fn()
  const onEnd = vi.fn()
  const scope = effectScope()
  scopes.push(scope)
  const drag = scope.run(() => usePointerDrag({ onMove, onEnd, ...options }))!
  const el = document.createElement('div')
  document.body.append(el)
  el.setPointerCapture = vi.fn()
  el.releasePointerCapture = vi.fn()
  el.addEventListener('pointerdown', event => drag.start(event as PointerEvent))
  const press = (props: PointerProps = {}) => el.dispatchEvent(pointerEvent('pointerdown', props))
  return { drag, el, onMove, onEnd, press, scope }
}

afterEach(() => {
  scopes.splice(0).forEach(scope => scope.stop())
  document.body.innerHTML = ''
  vi.useRealTimers()
})

describe('usePointerDrag', () => {
  it('reports every move and ends on release', () => {
    const { drag, el, onMove, onEnd, press } = setup()
    press()
    expect(el.setPointerCapture).toHaveBeenCalledWith(1)
    pointer('pointermove', { clientX: 5 })
    pointer('pointermove', { clientX: 9 })
    expect(onMove).toHaveBeenCalledTimes(2)
    pointer('pointerup', { clientX: 9 })
    expect(onEnd).toHaveBeenCalledWith(expect.objectContaining({ type: 'pointerup' }), false)
    expect(drag.isDragging.value).toBe(false)
  })

  it('starts the drag at the press without a threshold', () => {
    const onStart = vi.fn()
    const { press } = setup({ onStart })
    press({ clientX: 7 })
    expect(onStart).toHaveBeenCalledWith(expect.objectContaining({ type: 'pointerdown', clientX: 7 }))
  })

  it('reports pointercancel as canceled', () => {
    const { onEnd, press } = setup()
    press()
    pointer('pointercancel')
    expect(onEnd).toHaveBeenCalledWith(expect.objectContaining({ type: 'pointercancel' }), true)
  })

  it('ignores another pointer', () => {
    const { onMove, onEnd, press } = setup()
    press()
    pointer('pointermove', { pointerId: 2, clientX: 5 })
    pointer('pointerup', { pointerId: 2 })
    expect(onMove).not.toHaveBeenCalled()
    expect(onEnd).not.toHaveBeenCalled()
  })

  it('ends a mouse drag whose release the page missed', () => {
    const { onEnd, press } = setup()
    press({ pointerType: 'mouse' })
    pointer('pointermove', { pointerType: 'mouse', buttons: 0 })
    expect(onEnd).toHaveBeenCalledWith(expect.objectContaining({ type: 'pointermove' }), false)
  })

  it('stops on scope disposal without calling onEnd', () => {
    const { onMove, onEnd, press, scope } = setup()
    press()
    scope.stop()
    pointer('pointermove', { clientX: 5 })
    pointer('pointerup')
    expect(onMove).not.toHaveBeenCalled()
    expect(onEnd).not.toHaveBeenCalled()
  })

  describe('threshold', () => {
    it('reports no move and captures nothing until the pointer passes it', () => {
      const { el, onMove, press } = setup({ threshold: 4 })
      press({ clientX: 10, clientY: 10 })
      pointer('pointermove', { clientX: 13, clientY: 7 })
      expect(onMove).not.toHaveBeenCalled()
      expect(el.setPointerCapture).not.toHaveBeenCalled()
      pointer('pointermove', { clientX: 14, clientY: 10 })
      expect(onMove).toHaveBeenCalledOnce()
      expect(el.setPointerCapture).toHaveBeenCalledOnce()
    })

    it('compares only the horizontal distance with `axis: \'x\'`', () => {
      const { onMove, press } = setup({ threshold: 4, axis: 'x' })
      press()
      pointer('pointermove', { clientX: 3, clientY: 50 })
      expect(onMove).not.toHaveBeenCalled()
      pointer('pointermove', { clientX: 4, clientY: 50 })
      expect(onMove).toHaveBeenCalledOnce()
    })

    it('passes a move along the vertical axis without `axis`', () => {
      const { onMove, press } = setup({ threshold: 4 })
      press()
      pointer('pointermove', { clientY: 4 })
      expect(onMove).toHaveBeenCalledOnce()
    })

    it('starts the drag when a move passes it, and never for a press below it', () => {
      const onStart = vi.fn()
      const { press } = setup({ threshold: 4, onStart })
      press()
      pointer('pointermove', { clientX: 3 })
      expect(onStart).not.toHaveBeenCalled()
      pointer('pointermove', { clientX: 4 })
      pointer('pointermove', { clientX: 9 })
      expect(onStart).toHaveBeenCalledOnce()
      expect(onStart).toHaveBeenCalledWith(expect.objectContaining({ clientX: 4 }))
    })

    it('still ends a press that never passed it, and its click goes through', () => {
      const { el, onEnd, press } = setup({ threshold: 4 })
      const onClick = vi.fn()
      el.addEventListener('click', onClick)
      press()
      pointer('pointerup')
      el.click()
      expect(onEnd).toHaveBeenCalledOnce()
      expect(onClick).toHaveBeenCalledOnce()
    })

    it('ignores the click that follows a drag, and no later click', async () => {
      vi.useFakeTimers()
      const { el, press } = setup({ threshold: 4 })
      const onClick = vi.fn()
      el.addEventListener('click', onClick)
      press()
      pointer('pointermove', { clientX: 20 })
      pointer('pointerup', { clientX: 20 })
      el.click()
      expect(onClick).not.toHaveBeenCalled()
      el.click()
      expect(onClick).toHaveBeenCalledOnce()
    })

    it('ignores no click after the next task, when the release sent none', () => {
      vi.useFakeTimers()
      const { el, press } = setup({ threshold: 4 })
      const onClick = vi.fn()
      el.addEventListener('click', onClick)
      press()
      pointer('pointermove', { clientX: 20 })
      pointer('pointerup', { clientX: 20 })
      vi.runAllTimers()
      el.click()
      expect(onClick).toHaveBeenCalledOnce()
    })

    it('ignores no click after pointercancel', () => {
      const { el, press } = setup({ threshold: 4 })
      const onClick = vi.fn()
      el.addEventListener('click', onClick)
      press()
      pointer('pointermove', { clientX: 20 })
      pointer('pointercancel')
      el.click()
      expect(onClick).toHaveBeenCalledOnce()
    })
  })

  describe('cancelOnEscape', () => {
    function escape() {
      const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
      document.body.dispatchEvent(event)
      return event
    }

    it('ends the drag as canceled, and the key goes no further', () => {
      const { drag, onEnd, press } = setup({ cancelOnEscape: true })
      const outer = vi.fn()
      document.body.addEventListener('keydown', outer)
      press()
      pointer('pointermove', { clientX: 5 })
      const event = escape()
      expect(onEnd).toHaveBeenCalledWith(expect.objectContaining({ type: 'pointermove' }), true)
      expect(drag.isDragging.value).toBe(false)
      expect(event.defaultPrevented).toBe(true)
      expect(outer).not.toHaveBeenCalled()
    })

    it('leaves Escape alone before the threshold is passed', () => {
      const { onEnd, press } = setup({ cancelOnEscape: true, threshold: 4 })
      press()
      const event = escape()
      expect(onEnd).not.toHaveBeenCalled()
      expect(event.defaultPrevented).toBe(false)
    })

    it('leaves Escape alone without the option', () => {
      const { onEnd, press } = setup()
      press()
      pointer('pointermove', { clientX: 5 })
      expect(escape().defaultPrevented).toBe(false)
      expect(onEnd).not.toHaveBeenCalled()
    })

    it('ignores the click of the release that follows, after a drag past the threshold', () => {
      vi.useFakeTimers()
      const { el, press } = setup({ cancelOnEscape: true, threshold: 4 })
      const onClick = vi.fn()
      el.addEventListener('click', onClick)
      press()
      pointer('pointermove', { clientX: 20 })
      escape()
      vi.runAllTimers() // The pointer is still down, so the next task does not end the wait.
      document.dispatchEvent(pointerEvent('pointerup'))
      el.click()
      expect(onClick).not.toHaveBeenCalled()
    })
  })

  describe('batch: frame', () => {
    let frames: FrameRequestCallback[]
    beforeEach(() => {
      frames = []
      vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => frames.push(callback))
      vi.stubGlobal('cancelAnimationFrame', vi.fn())
    })
    afterEach(() => {
      vi.unstubAllGlobals()
    })

    it('reports only the latest move of each frame', () => {
      const { onMove, press } = setup({ batch: 'frame' })
      press()
      pointer('pointermove', { clientX: 5 })
      pointer('pointermove', { clientX: 9 })
      expect(onMove).not.toHaveBeenCalled()
      expect(frames).toHaveLength(1)
      frames[0]!(0)
      expect(onMove).toHaveBeenCalledOnce()
      expect(onMove.mock.calls[0]![0].clientX).toBe(9)
    })

    it('reports a held move before onEnd', () => {
      const order: string[] = []
      const { press } = setup({
        batch: 'frame',
        onMove: event => order.push(`move ${event.clientX}`),
        onEnd: () => order.push('end'),
      })
      press()
      pointer('pointermove', { clientX: 9 })
      pointer('pointerup', { clientX: 9 })
      expect(order).toEqual(['move 9', 'end'])
    })
  })
})
