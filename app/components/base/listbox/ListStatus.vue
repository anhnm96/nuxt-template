<script lang="ts">
/** What a list has to say about. Getters, so a host does not read them in its own template. */
export interface ListStatusSource {
  /** The user is in the list: its popup is open, or a list in the page has the focus. */
  isInUse: () => boolean
  /** The Search Query. Empty when the text is not a search, such as the Label of the Selected Option. */
  query: () => string
  /** The number of Options that the search matches, with no Row that is not an Option. */
  count: () => number
  loading: () => boolean
  emptyText: () => string
}
</script>

<script setup lang="ts">
/**
 * The live region of a list. The focus stays in the field during a search, so without it a screen
 * reader says nothing about the matches (WCAG 4.1.3).
 *
 * It says that the list loads, that it is empty, or how many Options a search matches. It says
 * nothing about a list that has Options and no search, because the list itself gives its size.
 *
 * Mount it with the control and not with the popup: a region that arrives together with its text may
 * stay silent. See DESIGN.md, "The status region".
 */
const props = defineProps<{ source: ListStatusSource }>()

/** The time after the last change. A shorter one would announce a count for each keystroke. */
const SETTLE_TIME = 500

const { t } = useI18n()
const { announcement, announce } = useAnnouncement()

const isInUse = () => props.source.isInUse()
const query = () => props.source.query().trim()

const status = computed(() => {
  const { loading, count, emptyText } = props.source
  if (!isInUse()) return ''
  if (loading()) return t('listbox.loading')
  if (count() === 0) return emptyText()
  return query() ? t('listbox.results', count()) : ''
})

// It watches the query too: a new search with the same count is news.
watchDebounced([status, query], ([text]) => announce(text), { debounce: SETTLE_TIME })
// At once, so a later open does not start with an old text in the region.
watch(isInUse, inUse => !inUse && announce(''))
</script>

<template>
  <span role="status" class="sr-only" data-slot="list-status">{{ announcement }}</span>
</template>
