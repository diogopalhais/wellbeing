/** Dates are local calendar days written as YYYY-MM-DD. The maths uses UTC, so clock changes have no effect. */

export function today(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10)
}

/** The `count` days that end on `end`, oldest first. */
export function lastDays(end: string, count: number): string[] {
  return Array.from({ length: count }, (_, i) => addDays(end, i - count + 1))
}

export function formatDate(date: string, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(undefined, { ...options, timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`))
}

/** The days of a month (YYYY-MM) in weeks that start on Monday, with null for the cells before day 1. */
export function monthGrid(month: string): (string | null)[] {
  const first = `${month}-01`
  const offset = (new Date(`${first}T00:00:00Z`).getUTCDay() + 6) % 7
  const cells: (string | null)[] = Array.from({ length: offset }, () => null)
  for (let date = first; date.startsWith(month); date = addDays(date, 1)) cells.push(date)
  return cells
}

export function addMonths(month: string, count: number): string {
  const [y, m] = month.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1 + count, 1)).toISOString().slice(0, 7)
}
