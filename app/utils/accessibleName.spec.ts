import { controlNameAttrs, nameFromAttrs, popupNameAttrs } from './accessibleName'

function render(html: string) {
  document.body.innerHTML = html
  return controlNameAttrs('c')
}

describe('controlNameAttrs', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('takes `aria-labelledby` before `aria-label`', () => {
    expect(render('<button id="c" aria-labelledby="x" aria-label="Y"></button>')).toEqual({ 'aria-labelledby': 'x' })
    expect(render('<button id="c" aria-label="Country">Japan</button>')).toEqual({ 'aria-label': 'Country' })
  })

  it('reads the text of the label and not the content of the control', () => {
    expect(render('<label for="c"> Country </label><button id="c">Japan</button>')).toEqual({ 'aria-label': 'Country' })
  })

  it('leaves out what a label hides from a screen reader', () => {
    expect(render('<label for="c">Country <span aria-hidden="true">*</span></label><button id="c"></button>')).toEqual({ 'aria-label': 'Country' })
  })

  it('leaves the control out of a label that is around it', () => {
    expect(render('<label>Country <button id="c">Japan</button></label>')).toEqual({ 'aria-label': 'Country' })
  })

  it('gives `null` for a placeholder, a `title`, an empty label or no control', () => {
    expect(render('<input id="c" placeholder="Search" title="Country">')).toBeNull()
    expect(render('<label for="c"></label><button id="c">Japan</button>')).toBeNull()
    expect(controlNameAttrs('unknown')).toBeNull()
  })
})

describe('nameFromAttrs', () => {
  it('does not count an empty attribute as a name', () => {
    expect(nameFromAttrs({ 'aria-labelledby': '', 'aria-label': 'Country' })).toEqual({ 'aria-label': 'Country' })
    expect(nameFromAttrs({ 'aria-label': ' ' })).toBeNull()
  })
})

describe('popupNameAttrs', () => {
  it('refers to the control itself when the control has no name', () => {
    document.body.innerHTML = '<button id="c">Japan</button><button id="d" aria-label="Country">Japan</button>'
    expect(popupNameAttrs('c')).toEqual({ 'aria-labelledby': 'c' })
    expect(popupNameAttrs('d')).toEqual({ 'aria-label': 'Country' })
    document.body.innerHTML = ''
  })
})
