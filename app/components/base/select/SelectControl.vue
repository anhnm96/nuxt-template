<script setup lang="ts">
import type { ButtonHTMLAttributes } from 'vue'
import type { ListStatusSource } from '~/components/base/listbox/ListStatus.vue'
import { mergeProps } from 'vue'
import ListStatus from '~/components/base/listbox/ListStatus.vue'

/**
 * The control box: wrapper, trigger, clear button, chevron.
 *
 * The clear button is a *sibling* of the trigger, never a child — `Button.vue` renders a
 * real `<button>`, and a nested button is invalid HTML that the parser reparents.
 */
defineOptions({ inheritAttrs: false })

const props = defineProps<{
  id: string
  listboxId: string
  isOpen: boolean
  searchable?: boolean
  disabled?: boolean
  invalid?: boolean
  required?: boolean
  loading?: boolean
  /**
   * The popup cannot be opened right now (loading with nothing to show). Announced as
   * `aria-disabled`, never as the native `disabled` attribute — the control must stay
   * focusable so a keyboard user can land on it and hear that it is not ready.
   */
  blocked?: boolean
  /** Whether the clear button should be rendered at all. */
  canClear?: boolean
  /** A Value is set but its Item has not arrived yet. */
  resolving?: boolean
  activeDescendantId?: string
  clearLabel?: string
  statusSource: ListStatusSource
  /** Attributes for the trigger. `pt.trigger` loses to `$attrs`, and both lose to the attributes this component sets. */
  pt?: Pt<{ trigger: ButtonHTMLAttributes }>
}>()

/**
 * Deliberately no `toggle`: `Select.vue` already puts its one click handler on the trigger,
 * through `$attrs`. A second toggle from here closes the popover the instant it opens —
 * only under a real mouse gesture, which runs a microtask checkpoint between the two
 * listeners so Vue flushes in between. Scripted clicks never show it.
 */
const emit = defineEmits<{ clear: [] }>()

const attrs = useAttrs()

/**
 * The clear button is out of the Tab order on purpose: one stop per filled Select adds up
 * fast on a form with nine of them. `tabindex="-1"` keeps it in the accessibility tree, so a
 * screen reader still reaches it by virtual cursor — and `Delete`/`Backspace` on the closed
 * trigger is the keyboard path, which makes that shortcut load-bearing rather than a
 * convenience. This names it on hover, since the button is no longer reachable by Tab.
 */
const clearTitle = computed(() => `${props.clearLabel} (Delete)`)

/**
 * `class`/`style` describe the control's box; everything else (`id`, `aria-*`, `data-*`,
 * listeners) belongs on the focusable trigger. Vue cannot split these for us, and getting
 * it wrong fails silently — `aria-labelledby` on a div announces nothing.
 */
const wrapperAttrs = computed(() => {
  const { class: className, style } = attrs
  return { class: className, style }
})

const triggerAttrs = computed(() => {
  const { class: _class, style: _style, ...rest } = attrs
  // `mergeProps` adds the classes, the styles and the listeners together. `$attrs` wins on the rest.
  return mergeProps(getPtValue(props.pt, 'trigger') ?? {}, rest)
})

/**
 * Open is not enough: the popup swaps the listbox out for a spinner while it is blocked, and
 * `blocked` can arrive *after* opening — a refetch that empties `items` leaves the popover up,
 * because `Popover` only gates opening. An `aria-controls` pointing at an id that resolves to
 * nothing is worse than no relationship at all.
 */
const listboxIsRendered = computed(() => props.isOpen && !props.blocked)

/**
 * When searchable, the search field in the popup has the focus while it is open, so the field and
 * not the trigger names the Active Option. The trigger stays a combobox: a button would take its
 * name from the `<Label>` and hide the value. See DESIGN.md — "Typeahead vs Search".
 */
const namesActiveOption = computed(() => !props.searchable && listboxIsRendered.value)
</script>

<template>
  <div
    class="select-control"
    :class="[
      invalid && 'invalid',
      disabled && 'disabled',
      canClear && 'has-clear',
    ]"
    data-slot="select-control"
    v-bind="wrapperAttrs"
  >
    <!-- The attributes after `v-bind` win, so `pt` and `$attrs` cannot change the wiring of the trigger. -->
    <button
      v-bind="triggerAttrs"
      :id="id"
      type="button"
      class="select-trigger"
      :disabled="disabled"
      :aria-expanded="isOpen"
      :aria-invalid="invalid || undefined"
      :aria-required="required || undefined"
      :aria-busy="loading || undefined"
      :aria-disabled="blocked || undefined"
      :aria-keyshortcuts="canClear ? 'Delete' : undefined"
      role="combobox"
      aria-haspopup="listbox"
      :aria-controls="listboxIsRendered ? listboxId : undefined"
      :aria-activedescendant="namesActiveOption ? activeDescendantId : undefined"
      data-slot="select-trigger"
    >
      <span
        class="flex min-w-0 flex-1 items-center gap-1 truncate text-left"
        :class="[resolving && 'animate-pulse opacity-50']"
      >
        <slot />
      </span>
    </button>

    <button
      v-if="canClear"
      type="button"
      tabindex="-1"
      class="select-clear"
      :aria-label="clearLabel"
      :title="clearTitle"
      :disabled="disabled"
      data-slot="clear"
      @click.stop="emit('clear')"
    >
      <Icon class="shrink-0" size="16" name="ph:x-circle" />
    </button>

    <span class="select-indicator" aria-hidden="true">
      <Spinner v-if="loading" class="text-sm" />
      <Icon v-else size="16" name="mdi:chevron-down" class="select-chevron" :class="[isOpen && 'rotate-180']" />
    </span>

    <!-- status -->
    <ListStatus :source="statusSource" />
  </div>
</template>
