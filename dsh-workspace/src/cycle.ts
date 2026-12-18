/** Cycle names are `YYMMWW`: week of the month, days 1-7 being week 01. */
export function cycleName(date: Date): string {
  const week = Math.ceil(date.getDate() / 7)
  return `${String(date.getFullYear()).slice(-2)}${String(date.getMonth() + 1).padStart(2, '0')}${String(week).padStart(2, '0')}`
}

export function cycleLabel(date: Date = new Date()): string {
  return `cycle:${cycleName(date)}`
}

/** The next `count` cycles, one week apart, for the issue's cycle picker. */
export function nextCycles(count: number, from: Date = new Date()): string[] {
  const names: string[] = []
  for (let offset = 1; offset <= count; offset += 1) {
    const date = new Date(from)
    date.setDate(date.getDate() + offset * 7)
    names.push(cycleName(date))
  }
  return names
}
