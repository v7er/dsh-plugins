/**
 * Fixed-position geometry for the background-job popover: pinned inside the
 * viewport above the clicked status-bar trigger.
 */
export function jobPanelPlacement(rect: { right: number; top: number }, viewport: { width: number; height: number }) {
  return {
    right: Math.max(12, viewport.width - rect.right),
    bottom: Math.max(12, viewport.height - rect.top + 8),
  }
}
