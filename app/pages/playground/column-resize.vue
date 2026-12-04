<script setup lang="ts">
import type { ColumnConstraints, ColumnResizeMode } from '~/components/base/column-resize/columnWidths'
import ColumnResizeHandle from '~/components/base/column-resize/ColumnResizeHandle.vue'
import { useColumnResize } from '~/components/base/column-resize/useColumnResize'

const rows = [
  ['Alfreds Futterkiste', 'Maria Anders', 'Germany', '030-0074321'],
  ['Centro comercial Moctezuma', 'Francisco Chang', 'Mexico', '(5) 555-3392'],
  ['Ernst Handel', 'Roland Mendel', 'Austria', '7675-3425'],
  ['Island Trading', 'Helen Bennett', 'UK', '(171) 555-2222'],
]
const headers = ['Company', 'Contact', 'Country', 'Phone']

const columns: ColumnConstraints[] = [
  { defaultWidth: 260, minWidth: 150 },
  { defaultWidth: 200, minWidth: 120, maxWidth: 300 },
  { defaultWidth: 140, minWidth: 80, collapsible: true, collapsedWidth: 24 },
  { defaultWidth: 160, minWidth: 100 },
]

const mode = ref<ColumnResizeMode>('fit')
const lazy = ref(false)
const rtl = ref(false)
const widths = ref<number[]>()

const table = useTemplateRef<HTMLElement>('table')
const resize = useColumnResize({ columns, widths, mode, lazy, table })
</script>

<template>
  <div class="flex flex-col gap-4 p-8">
    <h2 class="font-medium">
      Resizable table columns
    </h2>
    <div class="flex flex-wrap items-center gap-6 text-sm">
      <label class="flex items-center gap-2">
        mode
        <select v-model="mode" class="rounded border px-1">
          <option value="fit">fit — the table keeps its width</option>
          <option value="fluid">fluid — the table fills its container</option>
          <option value="expand">expand — the table grows</option>
        </select>
      </label>
      <label class="flex items-center gap-2">
        <input v-model="lazy" type="checkbox"> lazy — a guide line during the drag
      </label>
      <label class="flex items-center gap-2">
        <input v-model="rtl" type="checkbox"> right-to-left
      </label>
    </div>

    <div class="overflow-x-auto" :dir="rtl ? 'rtl' : 'ltr'">
      <table ref="table" data-testid="resizable-table" class="border-collapse text-sm" :style="resize.tableStyle.value">
        <colgroup>
          <col v-for="(_, index) in columns" :key="index" :style="resize.columnStyle(index)">
        </colgroup>
        <thead>
          <tr>
            <th v-for="(header, index) in headers" :key="header" class="relative border bg-elevated px-2 py-1 text-start font-medium">
              <span class="block truncate">{{ header }}</span>
              <ColumnResizeHandle :index="index" :label="header" />
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in rows" :key="row[0]">
            <td v-for="cell in row" :key="cell" class="truncate border px-2 py-1">
              {{ cell }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <code class="text-xs">widths ({{ mode === 'fluid' ? '%' : 'px' }}): {{ widths?.map(Math.round) ?? 'not changed yet' }}</code>
    <p class="text-xs text-muted">
      Country collapses below 52px. Contact stops at 300px. Escape during a drag restores the widths.
    </p>
  </div>
</template>
