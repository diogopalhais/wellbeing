const NBSP = '\u00a0'

export function formatMinutes(minutes: number): string {
  const total = Math.round(minutes)
  const h = Math.floor(total / 60)
  const m = total % 60
  if (!h) return `${m}${NBSP}min`
  return m ? `${h}${NBSP}h ${m}${NBSP}min` : `${h}${NBSP}h`
}
