<script setup lang="ts">
/**
 * Type-level regression guard, checked by `pnpm typecheck` (vue-tsc). `multiple` must narrow
 * `v-model` at a real call site. See ADR-0003 and `select-types.vue`.
 *
 * There is no case for `@update:model-value`. vue-tsc accepts a handler of any type for the event
 * of this `defineModel`, so a case would always pass. `v-model` uses the same type.
 */
import Listbox from '~/components/base/listbox/Listbox.vue'

interface Game { gameId: string, gameName: string }
interface Category { title: string, games: Game[] }

const games: Game[] = [{ gameId: 'g1', gameName: 'Alpha' }]
const categories: Category[] = [{ title: 'Consoles', games }]

const single = ref<string | null>(null)
const multi = ref<string[]>([])
const wholeItem = ref<Game | null>(null)
const arrayBoundToSingle = ref<string[]>([])
const scalarBoundToMultiple = ref<string | null>(null)
</script>

<template>
  <div>
    <!-- single: `string | null` -->
    <Listbox v-model="single" :items="games" item-label="gameName" item-value="gameId" />

    <!-- bare `multiple` attribute: `string[]` -->
    <Listbox v-model="multi" multiple :items="games" item-label="gameName" :item-value="(g: Game) => g.gameId" />

    <!-- nested, whole Item: the Value and the slot have the child, not the Group -->
    <Listbox v-model="wholeItem" :items="categories" item-children="games" item-group="title" item-label="gameName" item-key="gameId">
      <template #option="{ option }">
        {{ option.item.gameName.toUpperCase() }}
      </template>
    </Listbox>

    <!-- @vue-expect-error `string[]` bound to a single Listbox -->
    <Listbox v-model="arrayBoundToSingle" :items="games" item-label="gameName" item-value="gameId" />

    <!-- @vue-expect-error `string | null` bound to a multiple Listbox -->
    <Listbox v-model="scalarBoundToMultiple" multiple :items="games" item-label="gameName" item-value="gameId" />

    <!-- @vue-expect-error `title` is a Category key, not a Game key -->
    <Listbox :items="categories" item-children="games" item-label="title" />

    <Listbox :items="games" item-label="gameName" item-value="gameId">
      <template #option="{ option }">
        <!-- @vue-expect-error a Game has no `title` -->
        {{ option.item.title }}
      </template>
    </Listbox>
  </div>
</template>
