import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { api, type Env } from '../src/index'
import type { State } from '../src/types'
import { memoryDatabase } from './memory'

// Runs the API against a real, in-memory database.
const env: Env = { DB: await memoryDatabase(), APP_TOKEN: 'app', HEALTH_TOKEN: 'health' }
afterAll(() => env.DB.close())
beforeEach(async () => {
  await env.DB.script('DELETE FROM habit_marks; DELETE FROM habits; DELETE FROM days; DELETE FROM meta; DELETE FROM workouts')
})

const call = (method: string, path: string, body?: unknown, token = 'app') =>
  api.request(`/api${path}`, { method, headers: { Authorization: `Bearer ${token}` }, body: body === undefined ? undefined : JSON.stringify(body) }, env)
const state = async () => (await (await call('GET', '/state')).json()) as State

describe('access', () => {
  it('rejects a missing or wrong token', async () => {
    expect((await api.request('/api/state', {}, env)).status).toBe(401)
    expect((await call('GET', '/state', undefined, 'nope')).status).toBe(401)
  })
  it('does not let the Shortcut token read or change entries', async () => {
    expect((await call('GET', '/state', undefined, 'health')).status).toBe(401)
    expect((await call('PATCH', '/days/2026-12-28', { mood: 1 }, 'health')).status).toBe(401)
  })
  it('fails closed when a token is not set', async () => {
    expect((await api.request('/api/state', { headers: { Authorization: 'Bearer ' } }, { DB: env.DB })).status).toBe(503)
  })
})

describe('days', () => {
  it('changes only the fields it receives', async () => {
    await call('PATCH', '/days/2026-12-28', { mood: 4, note: 'Good walk' })
    await call('PATCH', '/days/2026-12-28', { mood: null, stress: 2 })
    expect((await state()).days).toMatchObject([{ date: '2026-12-28', mood: null, stress: 2, note: 'Good walk' }])
  })
  it('rejects invalid input', async () => {
    expect((await call('PATCH', '/days/2026-02-30', { mood: 3 })).status).toBe(400)
    expect((await call('PATCH', '/days/2026-12-28', { mood: 6 })).status).toBe(422)
    expect((await call('PATCH', '/days/2026-12-28', { sleepMinutes: 400 })).status).toBe(422)
    expect((await call('PATCH', '/days/2026-12-28', { constructor: 1 })).status).toBe(422)
    expect((await state()).days).toEqual([])
  })
})

describe('habits', () => {
  it('marks, clears and archives, and keeps the history', async () => {
    const { id } = (await (await call('POST', '/habits', { name: ' Read ' })).json()) as { id: string }
    await call('PUT', `/days/2026-12-27/habits/${id}`)
    await call('PUT', `/days/2026-12-28/habits/${id}`)
    await call('PUT', `/days/2026-12-28/habits/${id}`)
    await call('DELETE', `/days/2026-12-27/habits/${id}`)
    await call('PATCH', `/habits/${id}`, { archived: true })
    expect(await state()).toMatchObject({ habits: [{ id, name: 'Read', archived: true }], marks: [{ habitId: id, date: '2026-12-28' }] })
    expect((await call('PUT', '/days/2026-12-28/habits/none')).status).toBe(404)
  })
})

describe('Apple Health', () => {
  const send = (sleep: string, exercise?: string) => call('POST', '/health-samples', { sleep, exercise }, 'health')

  const health = async () => Object.fromEntries((await state()).days.map((d) => [d.date, [d.sleepMinutes, d.exerciseMinutes]]))
  const night = (day: number, hours: number) => `Core|2026-12-${day}T00:00:00Z|2026-12-${day}T0${hours}:00:00Z|Watch`

  it('stores samples without touching the check-in', async () => {
    await call('PATCH', '/days/2026-12-28', { mood: 3 })
    const res = await send(night(28, 7), '25|2026-12-28T10:00:00Z')
    expect(await res.json()).toMatchObject({ days: { sleep: { '2026-12-28': 420 }, exercise: { '2026-12-28': 25 } }, ignoredSleepValues: [], message: 'Exercise: 1 day received. Sleep: 1 day received.' })
    const s = await state()
    expect(s.days).toMatchObject([{ mood: 3, sleepMinutes: 420, exerciseMinutes: 25 }])
    expect(s.lastHealthSync).toBeTruthy()
  })
  it('replaces stored values, except on the oldest day, which can be cut short', async () => {
    await send([night(25, 8), night(26, 8), night(27, 8), night(28, 8)].join('\n'), '30|2026-12-26T00:00:00Z')
    await send([night(25, 2), night(26, 6), night(28, 9)].join('\n'))
    expect(await health()).toEqual({ '2026-12-25': [480, null], '2026-12-26': [360, 30], '2026-12-27': [null, null], '2026-12-28': [540, null] })
  })
  it('shows what arrived, also when it cannot be read', async () => {
    await send(`${night(28, 7)}\nAcordado|2026-12-28T07:00:00Z|2026-12-28T07:10:00Z|Watch`)
    expect((await call('POST', '/health-samples', { exercise: 'many|2026-12-28T00:00:00Z' }, 'health')).status).toBe(422)
    expect(await (await call('GET', '/health-log')).json()).toMatchObject({
      sleep: { error: null, days: { '2026-12-28': 420 }, count: 2, skipped: 1, samples: [{ value: 'Core', source: 'Watch', counted: true }, { value: 'Acordado', counted: false }] },
      exercise: { error: expect.stringContaining('many'), samples: [{ value: 'many' }] },
    })
    expect((await call('GET', '/health-log', undefined, 'health')).status).toBe(401)
  })
  it('says when Health sent nothing, and keeps the stored values', async () => {
    await send(night(28, 7))
    const res = await call('POST', '/health-samples', { sleep: '@@value\n\n@@start\n\n@@end\n\n@@source\n' }, 'health')
    expect(await res.json()).toMatchObject({ message: 'Sleep: Health sent nothing.' })
    expect(await (await call('GET', '/health-log')).json()).toMatchObject({ sleep: { samples: [], error: null } })
    expect(await health()).toEqual({ '2026-12-28': [420, null] })
  })
  it('stores body values, and keeps an average on the oldest day', async () => {
    const at = (day: number, value: number) => `${value}|2026-12-${day}T08:00:00Z|2026-12-${day}T08:10:00Z`
    const body = (restingHeartRate: string) => call('POST', '/health-samples', { restingHeartRate, heartRateVariability: at(28, 41.6), steps: at(28, 900), activeCalories: at(28, 80.4) }, 'health')
    await body(`${at(27, 52)}\n${at(28, 54)}`)
    await body(`${at(27, 60)}\n${at(28, 56)}`)
    expect((await state()).days).toMatchObject([{ restingHeartRate: 52, steps: null }, { restingHeartRate: 56, heartRateVariability: 42, steps: 900, activeCalories: 80 }])
    expect((await call('PATCH', '/days/2026-12-28', { steps: 1 })).status).toBe(422)
    expect((await call('POST', '/health-samples', {}, 'health')).status).toBe(422)
  })
  it('stores daily values from an export, and keeps the newest day', async () => {
    const send = (type: string, days: object) => call('POST', '/health-days', { type, days }, 'health')
    await call('PATCH', '/days/2026-12-27', { mood: 4 })
    await send('steps', { '2026-12-27': 100, '2026-12-28': 200 })
    expect((await send('steps', { '2026-12-28': 5, '2026-12-27': 150 })).status).toBe(200)
    expect((await state()).days).toMatchObject([{ mood: 4, steps: 150 }, { steps: 200 }])
    expect((await send('mood', { '2026-12-27': 1 })).status).toBe(422)
    expect((await send('steps', { '2026-12-27': -1 })).status).toBe(422)
    expect((await send('steps', {})).status).toBe(422)
  })
  it('explains a bad line and stores nothing', async () => {
    const res = await send('Core|yesterday|today')
    expect(res.status).toBe(422)
    expect((await state()).days).toEqual([])
  })
})

describe('workouts', () => {
  const run = { id: '20260302T080000Z', type: 'Running', date: '2026-03-02', time: '08:00', minutes: 30.5, distanceKm: 5.5, zones: [1, 2, 3, 4, 5] }
  const send = (workout: object, token = 'health') => call('POST', '/workouts', { workouts: [workout] }, token)

  it('stores a workout once, and keeps its route', async () => {
    expect((await send({ ...run, route: [[10.1, 20.1], [10.2, 20.2]] })).status).toBe(200)
    await send({ ...run, minutes: 33, unknown: 'x' })
    const { workouts } = await state()
    expect(workouts).toEqual([{ ...run, minutes: 33, calories: null, averageHeartRate: null, maxHeartRate: null, climbM: null, indoor: false, hasRoute: true }])
    expect(await (await call('GET', `/workouts/${run.id}/route`)).json()).toEqual([[10.1, 20.1], [10.2, 20.2]])
  })
  it('refuses bad workouts, and does not let the Health token read a route', async () => {
    for (const change of [{ id: 'x' }, { date: '2026-02-30' }, { minutes: -1 }, { route: [[100, 0]] }, { zones: ['a'] }]) expect((await send({ ...run, ...change })).status).toBeGreaterThanOrEqual(400)
    expect((await state()).workouts).toEqual([])
    expect((await send(run, 'nope')).status).toBe(401)
    expect((await call('GET', `/workouts/${run.id}/route`, undefined, 'health')).status).toBe(401)
    expect((await call('GET', `/workouts/${run.id}/route`)).status).toBe(404)
  })
  it('adds new workouts from the Shortcut, and keeps what only the export knows', async () => {
    await send({ ...run, averageHeartRate: 150, calories: null, route: [[10.1, 20.1], [10.2, 20.2]] })
    const lines = ['2026-03-02T09:00:01+01:00\t2026-03-02T09:35:00+01:00\tRunning\tWatch\t400 kcal\t5,6 km', '2026-03-03T19:00:00+01:00\t2026-03-03T19:45:00+01:00\tTraditional Strength Training\tWatch\t250,4 kcal\t']
    const res = await call('POST', '/health-samples', { workouts: lines.join('\n') }, 'health')
    expect(await res.json()).toMatchObject({ message: 'Workouts: 2 workouts received.' })
    expect((await state()).workouts).toMatchObject([
      { id: '20260303T180000Z', type: 'TraditionalStrengthTraining', date: '2026-03-03', time: '19:00', minutes: 45, calories: 250, distanceKm: null, hasRoute: false },
      { id: run.id, minutes: 30.5, distanceKm: 5.5, averageHeartRate: 150, calories: 400, zones: run.zones, hasRoute: true },
    ])
    expect(await (await call('GET', '/health-log')).json()).toMatchObject({ workouts: { count: 2, error: null } })
    expect((await call('POST', '/health-samples', { workouts: 'yesterday\ttoday\tRunning' }, 'health')).status).toBe(422)
  })
})
