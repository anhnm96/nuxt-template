import type { Ref } from 'vue'

/**
 * A model that can take several writes in one tick. `defineModel` returns the old value until the
 * parent renders, so a second write that starts from the model would lose the first one.
 *
 * The result returns the last write until the parent renders. The parent still decides: when it
 * refuses or changes a write, the result follows the model again before the component renders.
 */
export function useSameTickModel<T>(model: Ref<T>) {
  const pending = shallowRef<{ value: T } | null>(null)

  // It runs after the parent renders, and before the watchers that the component adds later, so that
  // none of them acts on a write that the parent refused.
  watch(pending, () => {
    pending.value = null
  })

  return computed<T>({
    get: () => pending.value ? pending.value.value : model.value,
    set(value) {
      pending.value = { value }
      model.value = value
    },
  })
}
