// The Examples of the Docs Site. `content.config.ts` also reads this list, so it must not use an alias
// or an auto-import.

export interface DocsExample {
  /** The Playground page, without `.vue`. It is also the last part of the URL. */
  name: string
  title: string
  description: string
  /** Lowercase folders of the components that the Example teaches. Their Demo tabs link to it. */
  components: string[]
}

export const EXAMPLES: readonly DocsExample[] = [
  {
    name: 'flight-search',
    title: 'Flight search',
    description: 'Two date fields share one range Calendar in a popover, with a fare for each day.',
    components: ['calendar', 'popover', 'select'],
  },
  {
    name: 'stay-booking',
    title: 'Stay booking',
    description: 'An inline range Calendar with booked nights, a minimum and maximum stay, and a price for each night.',
    components: ['calendar'],
  },
]

export function findExample(name: string): DocsExample | undefined {
  return EXAMPLES.find(example => example.name === name)
}

/** The Examples to show on the Demo tab of a component. */
export function examplesFor(component: string): DocsExample[] {
  return EXAMPLES.filter(example => example.components.includes(component))
}
