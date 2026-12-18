/**
 * Pinned models sort first inside their own provider group, so the pin is easy
 * to reach in the composer picker and in `/model`.
 */
export interface PinnedModel {
  id: string
  name: string
}

/** Keep only non-empty `provider/model` strings, once each. */
export function normalizePins(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const out: string[] = []
  for (const item of value) {
    if (typeof item !== 'string') continue
    const pin = item.trim()
    if (pin === '' || !pin.includes('/') || out.includes(pin)) continue
    out.push(pin)
  }
  return out.slice(0, 200)
}

/** Stable reorder: pinned models first, every other model keeps adapter order. */
export function orderPinnedModels<T extends PinnedModel>(
  models: readonly T[],
  provider: string,
  pins: readonly string[],
): T[] {
  const rank = new Map<string, number>()
  for (const [index, pin] of pins.entries()) {
    if (!rank.has(pin)) rank.set(pin, index)
  }
  const rankOf = (model: T): number => rank.get(provider + '/' + model.id) ?? Number.MAX_SAFE_INTEGER
  return [...models].sort((left, right) => rankOf(left) - rankOf(right))
}
