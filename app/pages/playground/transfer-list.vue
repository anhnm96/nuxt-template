<script setup lang="ts">
import type { TransferListMode, TransferListSide } from '~/components/base/transfer-list/types'
import TransferList from '~/components/base/transfer-list/TransferList.vue'

interface Column {
  id: string
  label: string
  description: string
  required?: boolean
}

interface Calendar {
  id: number
  name: string
  owner: string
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

const MODES: { value: TransferListMode, label: string }[] = [
  { value: 'click', label: 'Click to move' },
  { value: 'check', label: 'Check, then move' },
]
const quickMode = ref<TransferListMode>('click')
const quickColumns = ref(['name', 'email'])

const owners = ['Me', 'Team', 'Holidays']
const calendars: Calendar[] = Array.from({ length: 20 }, (_, index) => ({
  id: index,
  name: `Calendar ${index + 1}`,
  owner: owners[index % owners.length]!,
}))
const myCalendars = ref([0, 3])

interface Group {
  id: string
  name: string
}

interface User {
  id: number
  name: string
  groupId: string
}

const groups: Group[] = [
  { id: 'eng', name: 'Engineering' },
  { id: 'design', name: 'Design' },
  { id: 'sales', name: 'Sales' },
]
const firstNames = ['Aiko', 'Ben', 'Chloe', 'Daichi', 'Emma', 'Felix', 'Hana', 'Ivan', 'Jun', 'Kate', 'Leo', 'Mio']
const users: User[] = firstNames.map((name, index) => ({ id: index, name, groupId: groups[index % groups.length]!.id }))
const members = ref([1, 4])
// One selected group for each list. `null` shows every group.
const groupFilter = reactive<Record<TransferListSide, string | null>>({ available: null, chosen: null })

interface Product {
  id: number
  name: string
  sku: string
}

const products: Product[] = Array.from({ length: 10_000 }, (_, index) => ({
  id: index,
  name: `Product ${String(index + 1).padStart(5, '0')}`,
  sku: `SKU-${(index * 7919 % 100_000).toString().padStart(5, '0')}`,
}))
const chosenProducts = ref([2, 40, 9_999])
const chosenSkus = ref<number[]>([])

type Permission = 'view' | 'edit'

const permissionOptions: { value: Permission, label: string }[] = [
  { value: 'view', label: 'Can view' },
  { value: 'edit', label: 'Can edit' },
]
const sharedWith = ref([2, 5])
const sharedChecked = ref<Record<TransferListSide, number[]>>({ available: [], chosen: [] })
// A user that arrives in the Chosen List has no entry, and `permissionOf` gives `view`.
const permissions = ref<Record<number, Permission>>({ 5: 'edit' })

function permissionOf(id: number): Permission {
  return permissions.value[id] ?? 'view'
}

// The checks can hold a Key that is no longer Chosen, for example after a change to `sharedWith`.
const checkedShared = computed(() => sharedChecked.value.chosen.filter(id => sharedWith.value.includes(id)))

// The checked rows are one group for a bulk edit. The Select of a checked row edits the group, as the Select above the list does.
function setPermission(id: number, permission: Permission) {
  if (checkedShared.value.includes(id))
    setCheckedPermission(permission)
  else
    permissions.value = { ...permissions.value, [id]: permission }
}

// The checks stay after the change, so the user can change the same rows again.
function setCheckedPermission(permission: Permission) {
  permissions.value = { ...permissions.value, ...Object.fromEntries(checkedShared.value.map(id => [id, permission])) }
}

function groupName(id: string) {
  return groups.find(g => g.id === id)?.name ?? id
}

function hashColor(str: string) {
  let h = 0
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) % 360
  return `hsl(${h} 62% 52%)`
}
</script>

<template>
  <main class="page flex flex-col gap-8 p-4">
    <!-- column picker -->
    <section class="flex flex-col gap-3">
      <h2 class="text-xl font-bold">
        Table columns
      </h2>
      <TransferList
        v-model="shownColumns"
        :items="columns"
        item-value="id"
        item-label="label"
        item-description="description"
        item-disabled="required"
        available-label="Hidden columns"
        chosen-label="Shown columns"
        searchable
        reorderable
      />
      <p class="text-sm text-muted">
        Model: <code>{{ shownColumns }}</code>
      </p>
    </section>
    <!-- click mode -->
    <section class="flex flex-col gap-3">
      <h2 class="text-xl font-bold">
        Click to move
      </h2>
      <Select v-model="quickMode" :items="MODES" item-label="label" item-value="value" class="w-48" aria-label="Mode" />
      <TransferList
        v-model="quickColumns"
        :mode="quickMode"
        :items="columns"
        item-value="id"
        item-label="label"
        item-disabled="required"
        available-label="Hidden columns"
        chosen-label="Shown columns"
        searchable
        reorderable
      />
      <p class="text-sm text-muted">
        Model: <code>{{ quickColumns }}</code>
      </p>
    </section>
    <!-- calendar picker -->
    <section class="flex flex-col gap-3">
      <h2 class="text-xl font-bold">
        Calendar Settings
      </h2>
      <TransferList
        v-model="myCalendars"
        :items="calendars"
        item-value="id"
        item-label="name"
        :item-keywords="(c: Calendar) => [c.owner]"
        available-label="Other calendars"
        chosen-label="My calendars"
        searchable
        indicator="tick"
      >
        <!-- Each list has its own row. Both rows are one line high. -->
        <template #available-item="{ item, label }">
          <span class="flex items-center gap-2">
            <span>{{ label }}</span>
            <span class="text-xs text-muted">{{ item.owner }}</span>
          </span>
        </template>
        <template #chosen-item="{ item, label }">
          <span class="flex items-center gap-2">
            <span class="inline-block size-3 shrink-0 rounded-full" :style="{ backgroundColor: hashColor(item.name) }" />
            <span class="font-medium">{{ label }}</span>
            <span class="rounded-full border border-elevated px-1.5 text-xs leading-tight text-muted">{{ item.owner }}</span>
          </span>
        </template>
        <template #empty="{ list, query }">
          <span v-if="query">No calendar matches "{{ query }}"</span>
          <span v-else-if="list === 'chosen'">Move calendars here to show them</span>
          <span v-else>Every calendar is shown</span>
        </template>
      </TransferList>
      <p class="text-sm text-muted">
        Model: <code>{{ myCalendars }}</code>
      </p>
    </section>
    <!-- grouped users -->
    <section class="flex flex-col gap-3">
      <h2 class="text-xl font-bold">
        Team members
      </h2>
      <TransferList
        v-model="members"
        :items="users"
        item-value="id"
        item-label="name"
        :item-description="(u: User) => groupName(u.groupId)"
        :filter="(u: User, list: TransferListSide) => !groupFilter[list] || u.groupId === groupFilter[list]"
        available-label="Other users"
        chosen-label="Members"
      >
        <template #filter="{ list, query, setQuery, fieldProps }">
          <div class="flex gap-2">
            <Select
              v-model="groupFilter[list]"
              :items="groups"
              item-label="name"
              item-value="id"
              placeholder="All groups"
              clearable
              class="w-40 shrink-0"
              :aria-label="`Group of ${list === 'chosen' ? 'Members' : 'Other users'}`"
            />
            <input
              v-bind="fieldProps"
              type="search"
              class="inputtext min-w-0 flex-1"
              placeholder="Search"
              :aria-label="`Search ${list === 'chosen' ? 'Members' : 'Other users'}`"
              :value="query"
              @input="setQuery(($event.target as HTMLInputElement).value)"
            >
          </div>
        </template>
      </TransferList>
      <p class="text-sm text-muted">
        Model: <code>{{ members }}</code>
      </p>
    </section>
    <!-- bulk edit -->
    <section class="flex flex-col gap-3">
      <div class="flex items-center gap-2">
        <h2 class="text-xl font-bold">
          Share with a permission
        </h2>
        <Dialog
          title="Share with a permission"
          :pt="{ panel: { class: 'flex h-[70vh] w-full flex-col sm:w-[900px]' } }"
        >
          <template #trigger>
            <DialogTrigger class="btn-outline-primary">
              Open dialog
            </DialogTrigger>
          </template>
          <template #default="{ setClose }">
            <TransferList
              v-model="sharedWith"
              v-model:checked="sharedChecked"
              mode="click"
              chosen-checkable
              :items="users"
              item-value="id"
              item-label="name"
              :item-keywords="(u: User) => [groupName(u.groupId)]"
              available-label="Users"
              chosen-label="Shared with"
              searchable
              class="flex-1 p-3"
            >
              <template #chosen-item="{ item, label }">
                <span class="flex items-center gap-2">
                  <span class="min-w-0 flex-1 truncate font-medium">{{ label }}</span>
                  <!--
              The wrapper stops the events, so a press on the Select does not check the row or move
              the focus to the list. See the Gotchas in the TransferList README.
            -->
                  <span class="shrink-0" @mousedown.stop @click.stop @keydown.stop>
                    <Select
                      :model-value="permissionOf(item.id)"
                      :items="permissionOptions"
                      item-label="label"
                      item-value="value"
                      class="w-32"
                      :pt="{ trigger: 'py-1 text-sm' }"
                      :aria-label="`Permission of ${label}`"
                      @update:model-value="(value: Permission) => setPermission(item.id, value)"
                    />
                  </span>
                </span>
              </template>
            </TransferList>

            <div class="flex flex-center gap-2 border-t border-elevated p-4">
              <button type="button" class="btn btn-primary min-w-btn" @click="setClose()">
                Confirm
              </button>
            </div>
          </template>
        </Dialog>
      </div>
      <p class="text-sm text-muted">
        Click a user to share with them. Check rows in the Chosen List with their checkboxes, then
        set the permission of all of them at one time. A change to the Select of a checked row
        also changes every checked row.
      </p>
      <!-- This Select changes every checked row. The Select of a checked row does the same. -->
      <div class="flex items-center gap-3">
        <span class="text-sm">Set permission of {{ checkedShared.length }} checked users</span>
        <Select
          :model-value="null"
          :items="permissionOptions"
          item-label="label"
          item-value="value"
          placeholder="Permission"
          class="w-36"
          :disabled="!checkedShared.length"
          :aria-label="`Set permission of ${checkedShared.length} checked users`"
          @update:model-value="(value: Permission) => setCheckedPermission(value)"
        />
      </div>
      <TransferList
        v-model="sharedWith"
        v-model:checked="sharedChecked"
        mode="click"
        chosen-checkable
        :items="users"
        item-value="id"
        item-label="name"
        :item-keywords="(u: User) => [groupName(u.groupId)]"
        available-label="Users"
        chosen-label="Shared with"
        searchable
      >
        <template #chosen-item="{ item, label }">
          <span class="flex items-center gap-2">
            <span class="min-w-0 flex-1 truncate font-medium">{{ label }}</span>
            <!--
              The wrapper stops the events, so a press on the Select does not check the row or move
              the focus to the list. See the Gotchas in the TransferList README.
            -->
            <span class="shrink-0" @mousedown.stop @click.stop @keydown.stop>
              <Select
                :model-value="permissionOf(item.id)"
                :items="permissionOptions"
                item-label="label"
                item-value="value"
                class="w-32"
                :pt="{ trigger: 'py-1 text-sm' }"
                :aria-label="`Permission of ${label}`"
                @update:model-value="(value: Permission) => setPermission(item.id, value)"
              />
            </span>
          </span>
        </template>
      </TransferList>
      <p class="text-sm text-muted">
        Model: <code>{{ sharedWith.map(id => `${id}:${permissionOf(id)}`) }}</code>
      </p>
    </section>
    <!-- virtual lists -->
    <section class="flex flex-col gap-3">
      <h2 class="text-xl font-bold">
        Virtual lists (10,000 products)
      </h2>
      <TransferList
        v-model="chosenProducts"
        :items="products"
        item-value="id"
        item-label="name"
        :item-keywords="(p: Product) => [p.sku]"
        available-label="Catalog"
        chosen-label="Chosen products"
        searchable
        virtual
        reorderable
      />
      <p class="text-sm text-muted">
        Chosen: {{ chosenProducts.length }}
      </p>
      <TransferList
        v-model="chosenSkus"
        :items="products"
        item-value="id"
        item-label="name"
        :item-description="(p: Product) => p.sku"
        available-label="Catalog with SKUs"
        chosen-label="Chosen products"
        searchable
        :virtual="{ optionHeight: { available: 46, chosen: 32 } }"
      >
        <!-- The Chosen List shows one line, so its rows are 32px high, and the rows of the Available List 46px. -->
        <template #chosen-item="{ label, description }">
          <span class="flex items-center gap-2">
            <span class="font-medium">{{ label }}</span>
            <span class="text-xs text-muted">{{ description }}</span>
          </span>
        </template>
      </TransferList>
      <p class="text-sm text-muted">
        Chosen: {{ chosenSkus.length }}
      </p>
    </section>
  </main>
</template>
