<script setup lang="ts">
import { FormContextKey } from 'vee-validate'
import { injectProductsRootContext } from '../index.vue'
import { injectChangeStatusAnswerContext } from './ChangeStatusAnswerDialog.vue'

const props = defineProps<{ category: string }>()

const formContext = inject(FormContextKey)!
const { t } = useI18n()

const {
  searchFormCodes,
} = injectProductsRootContext()

const {
  formId,
  maxlength,
  activeTab,
  statusOptions,
} = injectChangeStatusAnswerContext()

const detailStatusOptions = computed(() => {
  if (!searchFormCodes.value) {
    return []
  }

  const selectedStatus = searchFormCodes.value.reportStatuses.find(i => i.code === formContext.values[activeTab.value]?.status)

  // status does not have detail status
  if (!selectedStatus?.statusDetails?.length) {
    return []
  }

  // detail status is not related to report type
  if (!selectedStatus.statusDetails[0]?.reportTypeId) {
    return selectedStatus.statusDetails
  }

  // filter detail status by report type
  return selectedStatus.statusDetails.filter(i => i.reportTypeId === props.category)
})

watch(detailStatusOptions, (newValue, oldValue) => {
  // init detail status on first mounted
  if (!oldValue) {
    if (!formContext.values[activeTab.value]?.detailStatus) {
      formContext.values[activeTab.value].detailStatus = newValue[0]?.code || ''
    }
  } else if (newValue) {
    // auto select first option when option list changed
    formContext.values[activeTab.value].detailStatus = newValue[0]?.code || ''
  }
}, { immediate: true })
</script>

<template>
  <h2 class="mt-4 font-medium">
    {{ t('report_inquiry_management_list.change_status_dialog.change_status') }}
  </h2>
  <div class="grid-table with-label mt-2 rounded-md">
    <!-- section status, detail status -->
    <div class="w-45">
      <Label required>
        {{ t('report_inquiry_management_list.change_status_dialog.status_detail_status') }}
      </Label>
    </div>
    <div class="flex gap-4">
      <!-- status -->
      <Select
        :id="`status-${formId}`"
        v-model="formContext.values[activeTab].status"
        :aria-label="t('report_inquiry_management_list.search_form.status')"
        class="w-60"
        item-label="name"
        item-value="code"
        :placeholder="t('game_dialog.placeholder_select')"
        :items="statusOptions"
        :searchable="statusOptions.length > 6"
      />
      <!-- detail status -->
      <Select
        :id="`detailStatus-${formId}`"
        v-model="formContext.values[activeTab].detailStatus"
        :aria-label="t('report_inquiry_management_list.search_form.detail_status')"
        class="w-60"
        item-label="name"
        item-value="code"
        :placeholder="detailStatusOptions.length === 0 ? '-' : t('game_dialog.placeholder_select')"
        :items="detailStatusOptions"
        :searchable="detailStatusOptions.length > 6"
      />
    </div>
    <!-- section memo -->
    <div>
      <Label :for="`memo-${formId}`">
        {{ t('report_inquiry_management_list.assign_dialog.memo') }}
      </Label>
    </div>
    <div>
      <div class="flex items-end gap-2">
        <div class="relative w-full">
          <Field
            :id="`memo__${formId}`"
            rows="3"
            :name="`${activeTab}.memo`" as="textarea"
            class="textarea max-w-4xl pr-7"
            :class="[!!formContext.errors.value[`${activeTab}.memo`] && 'invalid']"
            @blur="formContext.values[activeTab].memo = formContext.values[activeTab].memo.trim().slice(0, maxlength.memo)"
          />
          <button
            v-if="formContext.values[activeTab].memo.length > 0"
            class="absolute inset-y-0 right-0 inline-flex items-center p-0 pr-2"
            @click="formContext.values[activeTab].memo = ''"
          >
            <Icon name="ph:x-circle" size="18" />
          </button>
        </div>
        <!-- characters counter -->
        <CharacterCounter :value="formContext.values[activeTab].memo" :max-length="maxlength.memo" />
      </div>
      <!-- memo description -->
      <ul class="list-bullet mt-2">
        <li class="mt-1 text-description">
          {{ t('report_inquiry_management_list.change_status_dialog.memo_description') }}
        </li>
      </ul>
    </div>
  </div>
</template>
