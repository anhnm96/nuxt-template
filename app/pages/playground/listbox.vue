<script setup lang="ts">
import Listbox from '~/components/base/listbox/Listbox.vue'

interface Column {
  id: string
  label: string
  description: string
  required?: boolean
}

interface Country {
  code: string
  name: string
}

interface Product {
  id: number
  name: string
  sku: string
}

const columns: Column[] = [
  { id: 'name', label: 'Name', description: 'Full customer name', required: true },
  { id: 'email', label: 'Email', description: 'Primary contact address' },
  { id: 'company', label: 'Company', description: 'Organization name' },
  { id: 'role', label: 'Role', description: 'Job title' },
  { id: 'status', label: 'Status', description: 'Active / inactive' },
  { id: 'plan', label: 'Plan', description: 'Subscription tier' },
  { id: 'mrr', label: 'MRR', description: 'Monthly recurring revenue' },
  { id: 'signup', label: 'Signed up', description: 'Registration date' },
  { id: 'lastseen', label: 'Last seen', description: 'Most recent activity' },
  { id: 'location', label: 'Location', description: 'City & country' },
  { id: 'source', label: 'Source', description: 'Acquisition channel' },
  { id: 'tags', label: 'Tags', description: 'Assigned labels' },
]
const shownColumns = ref(['name', 'email', 'plan'])

const orderedColumns = ref([...columns])
/** The page wants the columns in the order of the list, and the selection has the order of the clicks. */
const visibleColumns = computed(() => orderedColumns.value.filter(column => shownColumns.value.includes(column.id)))

const regions: { name: string, countries: Country[] }[] = [
  { name: 'Asia', countries: [{ code: 'JP', name: 'Japan' }, { code: 'KR', name: 'South Korea' }, { code: 'VN', name: 'Vietnam' }, { code: 'TH', name: 'Thailand' }] },
  { name: 'Europe', countries: [{ code: 'DE', name: 'Germany' }, { code: 'FR', name: 'France' }, { code: 'IT', name: 'Italy' }, { code: 'ES', name: 'Spain' }] },
  { name: 'Americas', countries: [{ code: 'BR', name: 'Brazil' }, { code: 'CA', name: 'Canada' }, { code: 'US', name: 'United States' }] },
]
const country = ref<string | null>('US')

/** Every word of the search must match. A country whose name starts with the search comes first. */
function rankCountry(item: Country, query: string) {
  const name = foldText(item.name)
  const text = foldText(query)
  if (name.startsWith(text) || foldText(item.code) === text) return 2
  return text.split(/\s+/).every(word => name.includes(word)) ? 1 : 0
}
const countries = regions.flatMap(region => region.countries)
const rankedCountry = ref<string | null>(null)

const plans = [
  { id: 'free', name: 'Free' },
  { id: 'team', name: 'Team' },
  { id: 'business', name: 'Business' },
]
const plan = ref<string | null>(null)
const disabledPlan = ref<string | null>('team')

const loadedPlans = ref<typeof plans>([])
const loading = ref(false)
async function load() {
  loading.value = true
  loadedPlans.value = []
  await sleep(1000)
  loadedPlans.value = plans
  loading.value = false
}

const products: Product[] = Array.from({ length: 10_000 }, (_, index) => ({
  id: index,
  name: `Product ${String(index + 1).padStart(5, '0')}`,
  sku: `SKU-${(index * 7919 % 100_000).toString().padStart(5, '0')}`,
}))
const product = ref<number | null>(5_000)
const chosenProducts = ref([2, 40])
const orderedProducts = shallowRef(products)
const orderedProduct = ref<number | null>(null)
</script>

<template>
  <main class="page flex flex-col gap-8 p-4">
    <!-- one pane -->
    <section class="flex flex-col gap-3">
      <h2 class="text-xl font-bold">
        Table columns
      </h2>
      <!-- The Listbox has no title and no count, so the page draws them. -->
      <div class="w-full max-w-md">
        <div class="flex items-center justify-between pb-2">
          <span id="columns-label" class="font-medium">Shown columns</span>
          <span class="rounded-full border border-elevated px-2 py-0.5 text-xs font-medium tabular-nums">
            {{ shownColumns.length }} / {{ columns.length }}
          </span>
        </div>
        <Listbox
          v-model="shownColumns"
          multiple
          :items="columns"
          item-value="id"
          item-label="label"
          item-disabled="required"
          searchable
          select-all
          aria-labelledby="columns-label"
        >
          <template #option="{ option }">
            <span class="flex min-w-0 flex-col">
              <span class="leading-tight font-medium">{{ option.label }}</span>
              <span class="text-xs text-muted">{{ option.item.description }}</span>
            </span>
          </template>
          <template #empty="{ query }">
            No column matches "{{ query }}"
          </template>
        </Listbox>
      </div>
      <p class="text-sm text-muted">
        Model: <code>{{ shownColumns }}</code>
      </p>
    </section>
    <!-- single -->
    <section class="flex flex-col gap-3">
      <h2 class="text-xl font-bold">
        One value
      </h2>
      <Listbox v-model="plan" :items="plans" item-value="id" item-label="name" class="max-w-56" aria-label="Plan" />
      <p class="text-sm text-muted">
        Model: <code>{{ plan }}</code>
      </p>
    </section>
    <!-- groups -->
    <section class="flex flex-col gap-3">
      <h2 class="text-xl font-bold">
        Groups
      </h2>
      <Listbox
        v-model="country"
        :items="regions"
        item-children="countries"
        item-group="name"
        item-value="code"
        item-label="name"
        :item-keywords="(c: Country) => [c.code]"
        searchable
        class="h-64 max-w-72"
        aria-label="Country"
      >
        <template #group="{ group }">
          {{ group.label }} ({{ group.options.length }})
        </template>
      </Listbox>
      <p class="text-sm text-muted">
        Model: <code>{{ country }}</code>
      </p>
    </section>
    <!-- custom filter -->
    <section class="flex flex-col gap-3">
      <h2 class="text-xl font-bold">
        A filter that ranks
      </h2>
      <p class="text-sm text-muted">
        Search "i": Italy comes first, because its name starts with it.
      </p>
      <Listbox
        v-model="rankedCountry"
        searchable
        :items="countries"
        item-value="code"
        item-label="name"
        :filter-fn="rankCountry"
        class="h-64 max-w-72"
        aria-label="Ranked country"
      />
    </section>
    <!-- reorder -->
    <section class="flex flex-col gap-3">
      <h2 class="text-xl font-bold">
        Reorder
      </h2>
      <Listbox
        v-model="shownColumns"
        v-model:items="orderedColumns"
        reorderable
        multiple
        searchable
        select-all
        item-value="id"
        item-label="label"
        item-disabled="required"
        class="max-h-none max-w-72"
        aria-label="Ordered columns"
      />
      <p class="text-sm text-muted">
        Shown, in order: {{ visibleColumns.map(column => column.label).join(', ') }}
      </p>
    </section>
    <!-- in a popover -->
    <section class="flex flex-col gap-3">
      <h2 class="text-xl font-bold">
        In a Popover
      </h2>
      <Dropdown>
        <button type="button" class="btn btn-outline-primary self-start" aria-haspopup="listbox">
          Columns ({{ shownColumns.length }})
        </button>
        <template #popover>
          <Listbox
            v-model="shownColumns"
            v-model:items="orderedColumns"
            reorderable
            multiple
            autofocus
            indicator="tick"
            item-value="id"
            item-label="label"
            item-disabled="required"
            class="border-0"
            aria-label="Shown columns"
          />
        </template>
      </Dropdown>
    </section>
    <!-- states -->
    <section class="flex flex-col gap-3">
      <h2 class="text-xl font-bold">
        States
      </h2>
      <div class="flex flex-wrap items-start gap-4">
        <div class="flex w-56 flex-col gap-2">
          <span class="text-sm">Disabled</span>
          <Listbox v-model="disabledPlan" disabled :items="plans" item-value="id" item-label="name" aria-label="Disabled plan" />
        </div>
        <div class="flex w-56 flex-col gap-2">
          <span class="text-sm">Required, and invalid while empty</span>
          <Listbox v-model="plan" required :invalid="!plan" :items="plans" item-value="id" item-label="name" aria-label="Required plan" />
        </div>
        <div class="flex w-56 flex-col gap-2">
          <button type="button" class="btn btn-outline-primary self-start" @click="load">
            Load
          </button>
          <Listbox :loading="loading" :items="loadedPlans" item-value="id" item-label="name" empty-text="Press Load" aria-label="Loaded plans" />
        </div>
      </div>
    </section>
    <!-- virtual lists -->
    <section class="flex flex-col gap-3">
      <h2 class="text-xl font-bold">
        Virtual lists (10,000 products)
      </h2>
      <div class="flex flex-wrap items-start gap-4">
        <Listbox v-model="product" virtual :items="products" item-value="id" item-label="name" class="w-64" aria-label="Product" />
        <Listbox
          v-model="chosenProducts"
          multiple
          searchable
          select-all
          :virtual="{ optionHeight: 46 }"
          :items="products"
          item-value="id"
          item-label="name"
          :item-keywords="(p: Product) => [p.sku]"
          class="w-72"
          aria-label="Products"
        >
          <template #option="{ option }">
            <span class="flex flex-col">
              <span class="leading-tight font-medium">{{ option.label }}</span>
              <span class="text-xs text-muted">{{ option.item.sku }}</span>
            </span>
          </template>
        </Listbox>
        <Listbox
          v-model="orderedProduct"
          v-model:items="orderedProducts"
          reorderable
          virtual
          item-value="id"
          item-label="name"
          class="w-64"
          aria-label="Ordered products"
        />
      </div>
      <p class="text-sm text-muted">
        Model: <code>{{ product }}</code>, {{ chosenProducts.length }} chosen
      </p>
    </section>
  </main>
</template>
