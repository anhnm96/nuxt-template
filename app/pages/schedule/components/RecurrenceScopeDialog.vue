<script setup lang="ts">
import type { EditScope } from '~/services/schedule'
import Dialog from '~/components/dialog/Dialog.vue'
import { EDIT_SCOPE } from '~/services/schedule'

const props = withDefaults(defineProps<{
  action: 'edit' | 'delete'
  /** False when the edit changes the rule: a rule cannot apply to one occurrence. */
  allowThis?: boolean
}>(), { allowThis: true })

const emit = defineEmits<{
  afterLeave: []
  close: [value?: EditScope]
}>()

const { t } = useI18n()
const dialogRef = useTemplateRef('dialogRef')
const scopes = computed(() => Object.values(EDIT_SCOPE).filter(s => props.allowThis || s !== EDIT_SCOPE.THIS))
const scope = ref<EditScope>(scopes.value[0]!)

function onConfirm() {
  emit('close', scope.value)
  dialogRef.value?.setClose()
}
</script>

<template>
  <Dialog
    ref="dialogRef"
    v-slot="{ setClose }"
    :title="t(`schedule.scope_dialog.${action}_title`)"
    :pt="{ panel: { class: 'sm:max-w-sm sm:w-full' } }"
    @after-leave="$emit('afterLeave')"
  >
    <!-- scopes -->
    <div class="flex flex-col gap-3 px-6 py-4">
      <Radio
        v-for="value in scopes"
        :key="value"
        v-model="scope"
        name="edit-scope"
        :value
        :label="t(`schedule.scope_dialog.${value}`)"
      />
    </div>
    <!-- actions -->
    <div class="flex justify-end gap-2 border-t border-elevated p-4">
      <button type="button" class="btn btn-text min-w-btn" @click="setClose()">
        {{ t('schedule.cancel') }}
      </button>
      <button type="button" class="btn btn-primary min-w-btn" @click="onConfirm">
        {{ t('schedule.ok') }}
      </button>
    </div>
  </Dialog>
</template>
