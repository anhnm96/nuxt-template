<script lang="ts" setup>
import type { Item } from './items'
import DragList from '~/components/base/dnd/DragList.vue'
import { createItems } from './items'

const data = ref<Item[]>(createItems(30, 'Lorem Ipsum'))

const { list, containerProps, wrapperProps } = useVirtualList(data, {
  // Keep `itemHeight` in sync with the item's row.
  itemHeight: 96,
  overscan: 10,
})
/**
 * Which part of `data` the virtualizer renders. The DragList takes the whole
 * `data` and only renders this window, so indexes, reordering and drops keep
 * working on the full list.
 */
const visible = computed(() => ({
  offset: list.value[0]?.index ?? 0,
  count: list.value.length,
}))
const loading = ref(false)

/**
 * The length of `data` at the last load. A load runs one time for each length, so
 * a page that adds no items does not start the same load again in a loop.
 */
let loadedAt = -1

/**
 * Not an IntersectionObserver: it reports only a change of intersection, so an
 * end that stays in view after a load never asks again. The window comes from
 * the scroll position on each render, so this check needs no event of its own.
 */
watch(
  [() => list.value.at(-1)?.index, () => data.value.length, loading],
  ([lastIndex, length, isLoading]) => {
    // The overscan renders 10 items past the view, so this loads before the
    // end comes into view, and dragging towards the bottom keeps finding content.
    if (isLoading || lastIndex === undefined || lastIndex < length - 1 || loadedAt === length)
      return
    loadedAt = length
    loading.value = true
    // stand-in for a fetch
    setTimeout(() => {
      data.value.push(...createItems(10, 'More lorem Ipsum'))
      loading.value = false
    }, 300)
  },
  { flush: 'post' },
)

// dragging near an edge scrolls the container, which also moves the window to
// the end and loads more items mid-drag
useDragAutoScroll(containerProps.ref)
</script>

<template>
  <div class="text-gray-400">
    <div
      class="bg-green text-medium fixed top-4 left-4 rounded p-2 text-xl shadow-lg"
    >
      Loaded items: {{ data.length }}
    </div>
    <div class="h-120 overflow-y-auto rounded p-2" v-bind="containerProps">
      <div v-bind="wrapperProps" class="mx-auto max-w-sm">
        <DragList
          v-model:list="data"
          :visible="visible"
          reorder="placeholder"
          group="infinite"
          :item-key="item => item.id"
        >
          <template #default="{ item, index, dragging }">
            <div
              class="mb-4 flex h-[80px] flex-col justify-center rounded-lg border-neutral-600 bg-neutral-800 px-4 select-none"
              :class="{ 'opacity-40': dragging }"
            >
              <!-- index is the position in the whole list, not in the window -->
              <h2 class="mb-2 text-2xl">
                #{{ index }} — item {{ item.id }}
              </h2>
              <p class="text-sm">
                {{ item.text }}
              </p>
            </div>
          </template>
          <template #placeholder="{ data: payload }">
            <div
              class="mb-4 flex h-[80px] flex-col justify-center rounded-lg border-2 border-dashed border-green-500 px-4"
            >
              <p class="text-sm">
                {{ payload.value?.text }}
              </p>
            </div>
          </template>
        </DragList>
      </div>
      <p v-if="loading" class="py-2 text-center text-sm">
        Loading more…
      </p>
    </div>
  </div>
</template>
