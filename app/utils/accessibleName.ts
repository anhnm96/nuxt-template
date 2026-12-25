/** The attributes that name an element. Spread them on another element to give it the same name. */
export interface NameAttrs {
  'aria-labelledby'?: string
  'aria-label'?: string
}

/** The text of a `<label>`. A label around its control also holds the text of the control, which is its value. */
function labelText(label: HTMLLabelElement, control: Element) {
  if (!label.contains(control)) return visibleLabelOf(label)
  const copy = label.cloneNode(true) as HTMLLabelElement
  copy.querySelectorAll('button, input, select, textarea').forEach(el => el.remove())
  return visibleLabelOf(copy)
}

/** The name in the attributes of an element, or `null`. An empty attribute is not a name. */
export function nameFromAttrs(attrs: Record<string, unknown>): NameAttrs | null {
  const read = (key: keyof NameAttrs) => String(attrs[key] ?? '').trim()
  if (read('aria-labelledby')) return { 'aria-labelledby': read('aria-labelledby') }
  return read('aria-label') ? { 'aria-label': read('aria-label') } : null
}

/**
 * The name that a consumer gave to the form control with this id, by `aria-labelledby`, `aria-label` or a
 * `<label>`. `null` when there is none. A placeholder and a `title` do not count: they are hints.
 *
 * A popup uses it to take the name of its control. `aria-labelledby` with the id of the control is
 * not the same: a browser then reads the content of the control, which is its value.
 *
 * A `<label>` has no id to refer to, so its text is copied. Call it when the popup opens, so a
 * change of the language is in the text.
 */
export function controlNameAttrs(controlId: string): NameAttrs | null {
  const control = document.getElementById(controlId)
  if (!control) return null
  const labels = [...(control as HTMLInputElement).labels ?? []]
  return nameFromAttrs({
    'aria-labelledby': control.getAttribute('aria-labelledby'),
    'aria-label': control.getAttribute('aria-label')?.trim()
      || labels.map(label => labelText(label, control)).filter(Boolean).join(' '),
  })
}

/**
 * The name for the list in the popup of the control with this id. For a control with no name, it is the
 * content of the control, which is better than none.
 */
export function popupNameAttrs(controlId: string): NameAttrs {
  return controlNameAttrs(controlId) ?? { 'aria-labelledby': controlId }
}

/** Tells a developer that a component has no name. Call it from `onMounted`, in development only. */
export function warnIfUnnamed(component: string, name: NameAttrs | null) {
  if (name) return
  console.warn(`[${component}] has no accessible name, so a screen reader cannot say what it is for. Give it an \`aria-label\` or an \`aria-labelledby\`. A form control can also have an \`id\` that a \`<Label :for>\` names.`)
}
