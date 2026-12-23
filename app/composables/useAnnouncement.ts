/**
 * The text of a live region. The host keeps the region in the document, because a screen reader
 * may not read a region that arrives together with its text.
 */
export function useAnnouncement() {
  const announcement = ref('')

  function announce(text: string) {
    // Empty the region first. A screen reader may not read the same text again.
    announcement.value = ''
    nextTick(() => {
      announcement.value = text
    })
  }

  return { announcement: readonly(announcement), announce }
}
