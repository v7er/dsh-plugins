/** Serializable workspace state shared by the Knowledge restore and save paths. */
export interface SavedDraft {
  content: string
  savedContent: string
}

export interface OpeningState {
  paths: string[]
  active: string
  collapsed: string[]
  query: string
  chatOpen: boolean | undefined
  drafts: Record<string, SavedDraft>
}

export function parseOpening(raw: string | null): OpeningState {
  let value: unknown = {}
  try {
    value = raw === null ? {} : JSON.parse(raw) as unknown
  } catch {
    value = {}
  }
  const record = typeof value === 'object' && value !== null ? value as Record<string, unknown> : {}
  const paths = Array.isArray(record.paths)
    ? record.paths.filter((item): item is string => typeof item === 'string')
    : []
  const collapsed = Array.isArray(record.collapsed)
    ? record.collapsed.filter((item): item is string => typeof item === 'string')
    : []
  const drafts: Record<string, SavedDraft> = {}
  if (typeof record.drafts === 'object' && record.drafts !== null) {
    for (const [path, item] of Object.entries(record.drafts as Record<string, unknown>)) {
      if (typeof item !== 'object' || item === null) continue
      const draft = item as { content?: unknown; savedContent?: unknown }
      if (typeof draft.content === 'string' && typeof draft.savedContent === 'string') {
        drafts[path] = { content: draft.content, savedContent: draft.savedContent }
      }
    }
  }
  return {
    paths,
    active: typeof record.active === 'string' ? record.active : '',
    collapsed,
    query: typeof record.query === 'string' ? record.query : '',
    chatOpen: typeof record.chatOpen === 'boolean' ? record.chatOpen : undefined,
    drafts,
  }
}

export function buildOpening(input: {
  tabs: ReadonlyArray<{ path: string; content: string; savedContent: string; loading: boolean }>
  active: string
  collapsed: Iterable<string>
  query: string
  chatOpen: boolean
}): OpeningState {
  const drafts: Record<string, SavedDraft> = {}
  for (const tab of input.tabs) {
    if (tab.loading || tab.content === tab.savedContent) continue
    drafts[tab.path] = { content: tab.content, savedContent: tab.savedContent }
  }
  return {
    paths: input.tabs.map(tab => tab.path),
    active: input.active,
    collapsed: [...input.collapsed],
    query: input.query,
    chatOpen: input.chatOpen,
    drafts,
  }
}
