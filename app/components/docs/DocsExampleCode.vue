<script setup lang="ts">
import type { ExampleCollectionItem } from '@nuxt/content'

defineProps<{ source: ExampleCollectionItem, path: string }>()

const { copy, copied } = useClipboard()
</script>

<template>
  <section>
    <header class="flex items-center justify-between gap-4">
      <code class="min-w-0 text-sm break-all text-muted">{{ path }}</code>
      <Button class="btn-outline btn-sm shrink-0" :label="copied ? 'Copied' : 'Copy'" @click="copy(source.rawbody)" />
      <span class="sr-only" aria-live="polite">{{ copied ? 'Copied' : '' }}</span>
    </header>
    <ContentRenderer :value="source" />
  </section>
</template>
