/** True while the tools modal covers the chat. The chat must stay silent then. */
let toolsOpen = false

export function getKaiToolsOpen(): boolean {
  return toolsOpen
}

export function setKaiToolsOpen(open: boolean): void {
  toolsOpen = open
}
