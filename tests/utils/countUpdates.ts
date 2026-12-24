/** Counts how often the components with this name render again. Give `mixin` to `global.mixins` of a mount. */
export function countUpdates(name: string) {
  const counter = {
    count: 0,
    mixin: {
      updated(this: any) {
        if (this.$options.__name === name) counter.count++
      },
    },
  }
  return counter
}
