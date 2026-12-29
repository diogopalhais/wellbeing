import { kindOf } from './activity'
import type { Day, State } from '@wellbeing/api/types'

export interface Insight {
  id: string
  title: string
  groups: { label: string; average: number; days: number }[]
}

const MIN_DAYS = 5
const MIN_DIFFERENCE = 0.3

const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length

function compare(
  id: string,
  title: string,
  labels: [string, string],
  days: Day[],
  rating: (d: Day) => number | null,
  test: (d: Day) => boolean | null,
): Insight | null {
  const groups: [number[], number[]] = [[], []]
  for (const day of days) {
    const value = rating(day)
    const matches = test(day)
    if (value !== null && matches !== null) groups[matches ? 0 : 1].push(value)
  }
  if (groups.some((g) => g.length < MIN_DAYS)) return null
  if (Math.abs(mean(groups[0]) - mean(groups[1])) < MIN_DIFFERENCE) return null
  return { id, title, groups: groups.map((g, i) => ({ label: labels[i], average: mean(g), days: g.length })) }
}

const atLeast = (value: number | null, limit: number) => (value === null ? null : value >= limit)

/** The clearest differences in the period. Each side needs enough days, so one odd day does not make a pattern. */
export function findInsights(state: State, dates: string[]): Insight[] {
  const period = new Set(dates)
  const days = state.days.filter((d) => period.has(d.date))
  const found = [
    compare('sleep', 'Mood and sleep', ['7 hours or more', 'Less than 7 hours'], days, (d) => d.mood, (d) => atLeast(d.sleepMinutes, 420)),
    compare('exercise', 'Energy and exercise', ['20 minutes or more', 'Less than 20 minutes'], days, (d) => d.energy, (d) => atLeast(d.exerciseMinutes, 20)),
    ...[...new Set(state.workouts.map((w) => w.type))].map((type) => {
      const dates = new Set(state.workouts.filter((w) => w.type === type).map((w) => w.date))
      return compare(type, `Energy and ${kindOf(type).activity}`, ['Days with it', 'Days without it'], days, (d) => d.energy, (d) => dates.has(d.date))
    }),
    ...state.habits
      .filter((h) => !h.archived)
      .map((h) => {
        const done = new Set(state.marks.filter((m) => m.habitId === h.id).map((m) => m.date))
        const first = [...done].sort()[0]
        // Days before the first mark say nothing about the habit.
        return compare(h.id, `Mood and “${h.name}”`, ['Days with it', 'Days without it'], days, (d) => d.mood, (d) =>
          first && d.date >= first ? done.has(d.date) : null,
        )
      }),
  ].filter((i) => i !== null)
  const difference = (i: Insight) => Math.abs(i.groups[0].average - i.groups[1].average)
  return found.sort((a, b) => difference(b) - difference(a)).slice(0, 3)
}

/** The average of the 30 days before `date`, or null when there are too few days to call it usual. */
export function usual(days: Day[], date: string, start: string, get: (d: Day) => number | null): number | null {
  const values = days.filter((d) => d.date >= start && d.date < date).map(get).filter((v) => v !== null)
  return values.length >= MIN_DAYS ? mean(values) : null
}
