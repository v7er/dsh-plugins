/**
 * Read the workspace logos dsh-enhance stores in `badges.json`.
 * The route is optional: without dsh-enhance, every lookup stays empty.
 */
import React from 'react'

export interface ProjectLogoEntry {
  logo?: string
}

const BADGES_EVENT = 'dsh-enhance:badges'

export function useProjectLogos(): Record<string, ProjectLogoEntry> {
  const [logos, setLogos] = React.useState<Record<string, ProjectLogoEntry>>({})
  React.useEffect(() => {
    let live = true
    const load = () => {
      void fetch('/dsh-enhance/badges')
        .then((response) => response.ok ? response.json() : null)
        .then((data) => {
          const workspaces = data?.workspaces
          if (live) setLogos(workspaces !== null && typeof workspaces === 'object' ? workspaces : {})
        })
        .catch(() => {})
    }
    load()
    window.addEventListener(BADGES_EVENT, load)
    return () => {
      live = false
      window.removeEventListener(BADGES_EVENT, load)
    }
  }, [])
  return logos
}

/** Try the canonical path first, then the display name. */
export function logoOf(logos: Record<string, ProjectLogoEntry>, ...keys: Array<string | undefined>): string | undefined {
  for (const key of keys) {
    if (key !== undefined && logos[key]?.logo !== undefined) return logos[key].logo
  }
  return undefined
}
