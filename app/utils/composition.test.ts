import { isComposing, onAndroidCompositionStep } from './composition'

describe('isComposing', () => {
  it('is true for a key during a composition', () => {
    expect(isComposing(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true }))).toBe(true)
  })

  it('is true for the key code 229 that Safari sends at the end of a composition', () => {
    expect(isComposing({ isComposing: false, keyCode: 229 })).toBe(true)
  })

  it('is false for an ordinary key', () => {
    expect(isComposing(new KeyboardEvent('keydown', { key: 'Enter' }))).toBe(false)
  })
})

describe('onAndroidCompositionStep', () => {
  it.each([
    ['Android', 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/140.0.0.0 Mobile Safari/537.36', ['か']],
    ['iOS', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile Safari/604.1', []],
    ['Windows', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140.0.0.0 Safari/537.36', []],
  ])('writes a step of a composition only on Android: %s', (_name, userAgent, expected) => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(userAgent)
    const written: string[] = []
    const field = document.createElement('input')
    field.addEventListener('input', onAndroidCompositionStep(text => written.push(text)))
    field.value = 'か'
    field.dispatchEvent(new InputEvent('input', { isComposing: true }))
    // `v-model` writes this one.
    field.dispatchEvent(new InputEvent('input'))
    expect(written).toEqual(expected)
  })
})
