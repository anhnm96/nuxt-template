<script setup lang="ts">
import Sidebar from '~/components/base/sidebar/Sidebar.vue'
</script>

<template>
  <div class="@container-size grid h-dvh grid-cols-[auto_1fr] overflow-auto">
    <Sidebar />
    <main class="grid place-items-center text-4xl">
      Sidebar demo
    </main>
  </div>
</template>
