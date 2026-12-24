export function useFullViewMode() {
  const isFullViewMode = ref(false)

  function handleKeyboardShortcuts(event: KeyboardEvent) {
    if (event.altKey && event.key === 'Enter' && !isFullViewMode.value) toggleFullViewMode(true)
  }
  useEventListener('keydown', handleKeyboardShortcuts)
  // A dialog that opens in full view is above it, and an editor in full view is above its dialog.
  useEscapeLayer(isFullViewMode, () => toggleFullViewMode(false))

  const { show } = useToast()
  function toggleFullViewMode(value?: boolean) {
    isFullViewMode.value = value ?? !isFullViewMode.value

    if (isFullViewMode.value) {
      show({
        severity: 'info',
        description: 'Press the ESC key to exit full screen mode.',
        duration: 3000,
      })
    }
  }

  return {
    isFullViewMode,
    toggleFullViewMode,
  }
}
