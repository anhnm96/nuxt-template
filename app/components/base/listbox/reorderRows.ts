import type { Component } from 'vue'

/** `ListboxReorderRows`, after a list asked for it. All lists share it, so a later one has it at once. */
export const reorderRowsComponent = shallowRef<Component>()

/** Loads the Rows that a `reorderable` list needs, with `DragList`. A list that never reorders does not. */
export async function loadReorderRows() {
  reorderRowsComponent.value ??= (await import('./ListboxReorderRows.vue')).default
}
