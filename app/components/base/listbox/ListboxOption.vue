<script setup lang="ts" generic="T">
import type { ListboxIndicator } from './ListboxView.vue'
import type { ListOption } from '~/composables/list/useOptionList'
import { injectListboxContext, REORDER_HANDLE } from './context'

/**
 * One row of the listbox.
 *
 * One signal per concept: the tick means Selected, the tint means Active. `aria-selected`
 * already carries the meaning, so the tick is decorative and `aria-hidden` — but its slot
 * keeps a fixed width even when empty, or the first selection would shift every label.
 */
const props = defineProps<{
  option: ListOption<T>
  /** Index within Visible Options, so hovering can move the Active Option. */
  index: number
  /** See the `indicator` prop of `ListboxView`. */
  indicator?: ListboxIndicator
  /** See the `checkArea` prop of `ListboxView`. */
  checkArea?: boolean
  /** The Row is in the `DragList` of a `reorderable` ListboxView. */
  reorderable?: boolean
}>()

const { activeDescendantId, isSelected: isOptionSelected, setActiveIndex, onOptionSelect, checkedState, isDisabled, onOptionPress } = injectListboxContext()

const checked = computed(() => checkedState?.(props.option))
const isSelected = computed(() => checked.value === undefined ? isOptionSelected(props.option) : checked.value === true)
const isActive = computed(() => activeDescendantId.value === props.option.id)
const isUnselectable = computed(() => props.option.disabled || !!isDisabled?.())

const checkEl = useTemplateRef('checkEl')

/**
 * A press on the drag handle of a reorderable Row keeps its default, because a cancelled
 * `mousedown` starts no drag. The press still makes the Row the Active Option, also in a Row that
 * cannot be selected: a move does not depend on selection.
 */
function onMousedown(event: MouseEvent) {
  const onHandle = props.reorderable && !!(event.target as Element).closest(REORDER_HANDLE)
  if (!onHandle) event.preventDefault()
  if (onHandle || !isUnselectable.value) onOptionPress?.(props.index)
}

/**
 * WebKit also sends the event when the list scrolls under a pointer that rests. An arrow key would then
 * lose its Option to the pointer.
 */
function onMousemove(event: MouseEvent) {
  if (!event.movementX && !event.movementY) return
  if (!isUnselectable.value && !isActive.value) setActiveIndex(props.index)
}

function onClick(event: MouseEvent) {
  if (isUnselectable.value) return
  const inCheckArea = props.checkArea && checkEl.value?.contains(event.target as Node)
  onOptionSelect(props.option, event, inCheckArea ? 'check' : 'row')
}
</script>

<template>
  <!--
    The cancelled `mousedown` keeps the focus in the search field of a list in the page. The popups of
    Select and Autocomplete cancel each press themselves.
  -->
  <div
    :id="option.id"
    role="option"
    class="select-option"
    :aria-selected="indicator === 'none' ? undefined : isSelected"
    :aria-checked="checked"
    :aria-disabled="isUnselectable || undefined"
    :data-active="isActive || undefined"
    :data-disabled="isUnselectable || undefined"
    :data-check-area="checkArea || undefined"
    data-slot="option"
    @mousemove="onMousemove"
    @mousedown="onMousedown"
    @click="onClick"
  >
    <span v-if="indicator !== 'none'" ref="checkEl" class="select-option-check" aria-hidden="true">
      <!-- A picture of the state: it takes no focus and no pointer events, so a click reaches the Row. -->
      <input
        v-if="indicator === 'checkbox'"
        type="checkbox"
        tabindex="-1"
        class="pointer-events-none"
        :checked="isSelected"
        :indeterminate="checked === 'mixed'"
        :disabled="isUnselectable"
      >
      <Icon v-else-if="checked === 'mixed'" size="14" name="ph:minus-bold" />
      <Icon v-else-if="isSelected" size="14" name="ph:check-bold" />
    </span>
    <!-- A checkbox Row has no Item, so the `#option` slot of the consumer does not draw it. -->
    <span v-if="checked !== undefined" class="truncate">{{ option.label }}</span>
    <slot v-else :option="option" :selected="isSelected" :active="isActive">
      <span class="truncate" :title="option.label">{{ option.label }}</span>
    </slot>
  </div>
</template>
