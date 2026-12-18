export const CHATBAR_MIN_WIDTH = 280
export const CHATBAR_DEFAULT_WIDTH = 380
export const CHATBAR_MAX_WIDTH = 720
export const CHATBAR_MAIN_MIN_WIDTH = 420

/** Clamp the chat width while leaving the main editor a usable minimum. */
export function clampChatbarWidth(width: number, shellWidth: number): number {
  const container = Number.isFinite(shellWidth) ? shellWidth : Number.POSITIVE_INFINITY
  const max = Math.max(CHATBAR_MIN_WIDTH, Math.min(CHATBAR_MAX_WIDTH, container - CHATBAR_MAIN_MIN_WIDTH))
  const wanted = Number.isFinite(width) ? width : CHATBAR_DEFAULT_WIDTH
  return Math.round(Math.max(CHATBAR_MIN_WIDTH, Math.min(max, wanted)))
}

/** Parse a stored width without letting an old value push the editor off screen. */
export function storedChatbarWidth(raw: string | null): number {
  return clampChatbarWidth(raw === null ? Number.NaN : Number(raw), Number.POSITIVE_INFINITY)
}
