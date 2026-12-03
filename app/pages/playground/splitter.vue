<script setup lang="ts">
import SplitterGroup from '~/components/base/splitter/SplitterGroup.vue'
import SplitterHandle from '~/components/base/splitter/SplitterHandle.vue'
import SplitterPanel from '~/components/base/splitter/SplitterPanel.vue'

const layout = ref<number[]>()
const events = ref<string[]>([])
const log = (text: string) => events.value = [text, ...events.value].slice(0, 5)

const showPreview = ref(true)
const lazy = ref(false)
</script>

<template>
  <div class="flex flex-col gap-8 p-8">
    <section class="flex flex-col gap-2">
      <h2 class="flex items-center gap-4 font-medium">
        Three panels — the outer two collapse
        <label class="flex items-center gap-1 text-sm font-normal">
          <input v-model="lazy" type="checkbox">
          lazy
        </label>
      </h2>
      <div class="h-48 rounded border">
        <SplitterGroup
          v-model:layout="layout"
          :lazy="lazy"
          @collapse="log(`collapse ${$event}`)"
          @expand="log(`expand ${$event}`)"
        >
          <SplitterPanel v-slot="{ size, collapsed, collapse, expand, landing }" :default-size="25" :min-size="15" :max-size="40" collapsible>
            <div class="flex h-full flex-col items-center justify-center gap-2 p-2 text-sm">
              <span>sidebar {{ Math.round(size) }}%</span>
              <span v-if="landing" class="text-xs text-muted">release to {{ landing === 'collapsed' ? 'collapse' : 'open' }}</span>
              <button class="underline" @click="collapsed ? expand() : collapse()">
                {{ collapsed ? 'expand' : 'collapse' }}
              </button>
            </div>
          </SplitterPanel>
          <SplitterHandle aria-label="Sidebar" @dragging="log(`dragging 0 ${$event}`)" />
          <SplitterPanel v-slot="{ size }" :min-size="20">
            <div class="grid h-full place-items-center text-sm">
              editor {{ Math.round(size) }}%
            </div>
          </SplitterPanel>
          <SplitterHandle aria-label="Editor" @dragging="log(`dragging 1 ${$event}`)" />
          <SplitterPanel v-slot="{ size }" :default-size="25" :min-size="15" collapsible>
            <div class="grid h-full place-items-center text-sm">
              preview {{ Math.round(size) }}%
            </div>
          </SplitterPanel>
        </SplitterGroup>
      </div>
      <code class="text-xs">layout: {{ layout?.map(Math.round) }}</code>
      <code class="text-xs">events: {{ events }}</code>
    </section>

    <section class="flex flex-col gap-2">
      <h2 class="font-medium">
        Pixel sidebar, saved — keeps its width when the window changes size, and after a reload
      </h2>
      <div class="h-32 rounded border">
        <SplitterGroup auto-save-id="playground-pixel-sidebar">
          <SplitterPanel v-slot="{ size }" size-unit="px" :default-size="240" :min-size="160" :max-size="400" collapsible>
            <div data-testid="pixel-sidebar" class="grid h-full place-items-center text-sm">
              sidebar {{ Math.round(size) }}%
            </div>
          </SplitterPanel>
          <SplitterHandle aria-label="Sidebar" />
          <SplitterPanel :min-size="30">
            <div class="grid h-full place-items-center text-sm">
              content
            </div>
          </SplitterPanel>
        </SplitterGroup>
      </div>
    </section>

    <section class="flex flex-col gap-2">
      <h2 class="flex items-center gap-4 font-medium">
        A Panel behind v-if
        <button class="text-sm font-normal underline" @click="showPreview = !showPreview">
          {{ showPreview ? 'hide' : 'show' }} the middle panel
        </button>
      </h2>
      <div class="h-32 rounded border">
        <SplitterGroup>
          <SplitterPanel id="playground-start" :default-size="30">
            <div class="grid h-full place-items-center text-sm">
              start
            </div>
          </SplitterPanel>
          <template v-if="showPreview">
            <SplitterHandle />
            <SplitterPanel id="playground-middle" :default-size="30">
              <div class="grid h-full place-items-center text-sm">
                middle
              </div>
            </SplitterPanel>
          </template>
          <SplitterHandle />
          <SplitterPanel id="playground-end">
            <div class="grid h-full place-items-center text-sm">
              end
            </div>
          </SplitterPanel>
        </SplitterGroup>
      </div>
    </section>

    <section class="flex flex-col gap-2">
      <h2 class="font-medium">
        Nested — drag where the handles cross to move both
      </h2>
      <div class="h-64 rounded border">
        <SplitterGroup>
          <SplitterPanel :default-size="30" :min-size="20">
            <div class="grid h-full place-items-center text-sm">
              left
            </div>
          </SplitterPanel>
          <SplitterHandle />
          <SplitterPanel>
            <SplitterGroup orientation="vertical">
              <SplitterPanel :min-size="20">
                <div class="grid h-full place-items-center text-sm">
                  top
                </div>
              </SplitterPanel>
              <SplitterHandle />
              <SplitterPanel :min-size="20">
                <div class="grid h-full place-items-center text-sm">
                  bottom
                </div>
              </SplitterPanel>
            </SplitterGroup>
          </SplitterPanel>
        </SplitterGroup>
      </div>
    </section>

    <section class="flex flex-col gap-2" dir="rtl">
      <h2 class="font-medium">
        Right to left
      </h2>
      <div class="h-32 rounded border">
        <SplitterGroup>
          <SplitterPanel :default-size="30" :min-size="20">
            <div class="grid h-full place-items-center text-sm">
              start
            </div>
          </SplitterPanel>
          <SplitterHandle />
          <SplitterPanel>
            <div class="grid h-full place-items-center text-sm">
              end
            </div>
          </SplitterPanel>
        </SplitterGroup>
      </div>
    </section>
  </div>
</template>
