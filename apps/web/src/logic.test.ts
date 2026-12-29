import { routePath, speedOf, summarise, weekOf } from './activity'
import type { State } from '@wellbeing/api/types'
import { describe, expect, it } from 'vitest'
import { addDays, lastDays, monthGrid } from './dates'
import { describeDay, levelOf, QUESTIONS, scaleOf } from './describe'
import { formatMinutes } from './duration'
import { findInsights, usual } from './insights'
import { emptyDay } from './store'

const dates = lastDays('2026-12-28', 12)
const state = (over: Partial<State> = {}): State => ({
  workouts: [],
  days: dates.map((date, i) => ({ ...emptyDay(date), mood: i % 2 ? 4 : 2, sleepMinutes: i % 2 ? 450 : 360 })),
  habits: [],
  marks: [],
  lastHealthSync: null,
  ...over,
})

it('moves across months', () => {
  expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
  expect(lastDays('2026-03-30', 3)).toEqual(['2026-03-28', '2026-03-29', '2026-03-30'])
})
it('starts a month on Monday', () => {
  const grid = monthGrid('2026-12')
  expect(grid.slice(0, 2)).toEqual([null, '2026-12-01'])
  expect(grid.filter(Boolean)).toHaveLength(31)
  expect(monthGrid('2026-02')[6]).toBe('2026-02-01')
})
it('formats durations without 60 minutes', () => {
  expect(formatMinutes(439.7).replaceAll('\u00a0', ' ')).toBe('7 h 20 min')
  expect(formatMinutes(59.6).replaceAll('\u00a0', ' ')).toBe('1 h')
})
it('describes a day', () => {
  expect(describeDay({ ...emptyDay('2026-12-28'), mood: 4, stress: 1, energy: 5 })).toBe('A good day, calm and full of energy')
  expect(describeDay({ ...emptyDay('2026-12-28'), stress: 5 })).toBe('A day, under pressure')
})
it('puts every measure on a scale from hard to good', () => {
  const stress = QUESTIONS.find((q) => q.key === 'stress')!
  for (const q of QUESTIONS) for (const v of [1, 2, 3, 4, 5]) expect(scaleOf(q)[levelOf(q.key, v) - 1]).toBe(q.words[v - 1])
  expect(scaleOf(stress)).toEqual(['Heavy', 'High', 'Some', 'Little', 'None'])
})
it('finds a pattern only with enough days and a real difference', () => {
  expect(findInsights(state(), dates)).toMatchObject([{ id: 'sleep', groups: [{ average: 4, days: 6 }, { average: 2, days: 6 }] }])
  expect(findInsights(state(), dates.slice(-8))).toEqual([])
  expect(findInsights(state({ days: state().days.map((d) => ({ ...d, mood: 3 })) }), dates)).toEqual([])
})
it('does not count days before a habit started', () => {
  const s = state({ habits: [{ id: 'h', name: 'Read', archived: false }], marks: dates.slice(-5).map((date) => ({ habitId: 'h', date })) })
  expect(findInsights(s, dates).map((i) => i.id)).toEqual(['sleep'])
})
it('needs five days to know what is usual', () => {
  const get = (d: { sleepMinutes: number | null }) => d.sleepMinutes
  expect(usual(state().days, '2026-12-28', '2026-11-28', get)).toBeCloseTo(400.9, 1)
  expect(usual(state().days, dates[4], '2026-11-28', get)).toBeNull()
})

describe('workouts', () => {
  const workout = { id: '1', type: 'Running', date: '2026-03-02', time: '08:00', minutes: 30, distanceKm: 6, calories: null, averageHeartRate: null, maxHeartRate: null, climbM: null, indoor: false, zones: null, hasRoute: false }
  it('starts a week on Monday', () => {
    expect(['2026-12-28', '2026-12-29', '2027-01-03'].map(weekOf)).toEqual(Array(3).fill('2026-12-28'))
    expect(weekOf('2026-12-27')).toBe('2026-12-21')
  })
  it('adds up a week, with the longest type first', () => {
    const week = summarise([workout, { ...workout, type: 'Cycling', minutes: 90, distanceKm: 30 }, { ...workout, distanceKm: null }])
    expect(week).toMatchObject({ count: 3, minutes: 150, km: 36, types: [{ type: 'Cycling' }, { type: 'Running', count: 2, minutes: 60 }] })
  })
  it('gives pace or speed', () => {
    expect(speedOf(workout)?.value).toBe('5:00\u00a0/km')
    expect(speedOf({ ...workout, type: 'Cycling' })?.value).toMatch(/^12\u00a0km/)
    expect(speedOf({ ...workout, type: 'Yoga' })).toBeNull()
  })
  it('draws a route with north at the top', () => {
    const { start, end } = routePath([[10, 20], [10.01, 20]], 100, 100, 10)
    expect([start, end]).toEqual([[50, 90], [50, 10]])
  })
})
