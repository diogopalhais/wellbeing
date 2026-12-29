import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import type { Database } from './db.ts'
import { describeSamples, HealthFormatError, parseHealth, parseSleep } from './health.ts'
import { HEALTH_TYPES, type Day, type HealthLog, type HealthReceipt, type HealthType, type State, type Workout } from './types.ts'

export interface Env {
  DB: Database
  /** Full access, used by the web app. */
  APP_TOKEN?: string
  /** Can only send Apple Health data, so the token stored in the Shortcut cannot read anything. */
  HEALTH_TOKEN?: string
}

const COLUMNS = {
  mood: 'mood',
  energy: 'energy',
  stress: 'stress',
  sleepQuality: 'sleep_quality',
  note: 'note',
} as const
type Field = keyof typeof COLUMNS

const HEALTH_COLUMNS: Record<HealthType, string> = {
  sleep: 'health_sleep_minutes',
  exercise: 'health_exercise_minutes',
  steps: 'steps',
  activeCalories: 'active_calories',
  restingHeartRate: 'resting_heart_rate',
  heartRateVariability: 'heart_rate_variability',
}

const NOTE_MAX = 10_000
const DAY_MINUTES = 24 * 60

const bad = (message: string, status: 400 | 404 | 422 = 400) => new HTTPException(status, { message })

async function sameToken(a: string, b: string): Promise<boolean> {
  const enc = new TextEncoder()
  const [ha, hb] = await Promise.all([a, b].map(async (t) => new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(t)))))
  let diff = 0
  for (let i = 0; i < ha.length; i++) diff |= ha[i] ^ hb[i]
  return diff === 0
}

function validDate(date: string): string {
  const time = Date.parse(`${date}T00:00:00Z`)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(time) || new Date(time).toISOString().slice(0, 10) !== date) {
    throw bad(`"${date}" is not a date in the form YYYY-MM-DD`)
  }
  return date
}

function validField(field: Field, value: unknown): string | number | null {
  if (field === 'note') {
    if (typeof value !== 'string' || value.length > NOTE_MAX) throw bad(`note must be text of at most ${NOTE_MAX} characters`, 422)
    return value
  }
  if (value === null) return null
  if (!Number.isInteger(value) || (value as number) < 1 || (value as number) > 5) {
    throw bad(`${field} must be a whole number from 1 to 5, or null`, 422)
  }
  return value as number
}

function validName(name: unknown): string {
  const trimmed = typeof name === 'string' ? name.trim() : ''
  if (!trimmed || trimmed.length > 80) throw bad('A habit name needs 1 to 80 characters', 422)
  return trimmed
}

async function readObject(req: { json(): Promise<unknown> }): Promise<Record<string, unknown>> {
  const body = await req.json().catch(() => null)
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw bad('Expected a JSON object')
  return body as Record<string, unknown>
}

export const api = new Hono<{ Bindings: Env }>().basePath('/api')

api.use('*', async (c, next) => {
  const isHealth = c.req.method === 'POST' && ['/api/health-samples', '/api/health-days', '/api/workouts'].includes(c.req.path)
  const expected = isHealth ? c.env.HEALTH_TOKEN : c.env.APP_TOKEN
  if (!expected) throw new HTTPException(503, { message: `${isHealth ? 'HEALTH_TOKEN' : 'APP_TOKEN'} is not set on the server` })
  const header = c.req.header('Authorization') ?? ''
  const token = header.startsWith('Bearer ') ? header.slice(7) : ''
  if (!token || !(await sameToken(token, expected))) throw new HTTPException(401, { message: 'Invalid or missing token' })
  await next()
  c.header('Cache-Control', 'no-store')
})

api.get('/state', async (c) => {
  const { DB } = c.env
  const habits = DB.prepare('SELECT id, name, archived FROM habits ORDER BY created_at, id').all<{ id: string; name: string; archived: number }>()
  const workouts = DB.prepare('SELECT data, route IS NOT NULL AS hasRoute FROM workouts ORDER BY id DESC').all<{ data: string; hasRoute: number }>()
  const state: State = {
    days: DB.prepare(
      `SELECT date, mood, energy, stress, sleep_quality AS sleepQuality,
              health_sleep_minutes AS sleepMinutes, health_exercise_minutes AS exerciseMinutes,
              steps, active_calories AS activeCalories, resting_heart_rate AS restingHeartRate,
              heart_rate_variability AS heartRateVariability, note
       FROM days ORDER BY date`,
    ).all<Day>(),
    workouts: workouts.map((w) => ({ ...JSON.parse(w.data), hasRoute: w.hasRoute === 1 })),
    habits: habits.map((h) => ({ ...h, archived: h.archived === 1 })),
    marks: DB.prepare('SELECT habit_id AS habitId, date FROM habit_marks ORDER BY date').all<State['marks'][number]>(),
    lastHealthSync: DB.prepare("SELECT value FROM meta WHERE key = 'last_health_sync'").first<{ value: string }>()?.value ?? null,
  }
  return c.json(state)
})

api.patch('/days/:date', async (c) => {
  const date = validDate(c.req.param('date'))
  const body = await readObject(c.req)
  const fields = Object.keys(body)
  if (!fields.length) throw bad('Nothing to change')
  const unknown = fields.find((f) => !Object.hasOwn(COLUMNS, f))
  if (unknown) throw bad(`Unknown field "${unknown}"`, 422)
  const columns = (fields as Field[]).map((f) => COLUMNS[f])
  const values = (fields as Field[]).map((f) => validField(f, body[f]))
  c.env.DB.prepare(
    `INSERT INTO days (date, ${columns.join(', ')}) VALUES (?${', ?'.repeat(columns.length)})
     ON CONFLICT (date) DO UPDATE SET ${columns.map((col) => `${col} = excluded.${col}`).join(', ')}`,
  )
    .bind(date, ...values)
    .run()
  return c.json({ ok: true })
})

function requireHabit(db: Database, id: string) {
  if (!(db.prepare('SELECT 1 FROM habits WHERE id = ?').bind(id).first())) throw bad('No such habit', 404)
}

api.put('/days/:date/habits/:id', async (c) => {
  const date = validDate(c.req.param('date'))
  requireHabit(c.env.DB, c.req.param('id'))
  c.env.DB.prepare('INSERT OR IGNORE INTO habit_marks (habit_id, date) VALUES (?, ?)').bind(c.req.param('id'), date).run()
  return c.json({ ok: true })
})

api.delete('/days/:date/habits/:id', async (c) => {
  const date = validDate(c.req.param('date'))
  c.env.DB.prepare('DELETE FROM habit_marks WHERE habit_id = ? AND date = ?').bind(c.req.param('id'), date).run()
  return c.json({ ok: true })
})

api.post('/habits', async (c) => {
  const name = validName((await readObject(c.req)).name)
  const id = crypto.randomUUID()
  c.env.DB.prepare('INSERT INTO habits (id, name, created_at) VALUES (?, ?, ?)').bind(id, name, new Date().toISOString()).run()
  return c.json({ id, name, archived: false }, 201)
})

/** Archiving hides a habit and keeps its history. */
api.patch('/habits/:id', async (c) => {
  const { archived } = await readObject(c.req)
  if (typeof archived !== 'boolean') throw bad('archived must be true or false', 422)
  requireHabit(c.env.DB, c.req.param('id'))
  c.env.DB.prepare('UPDATE habits SET archived = ? WHERE id = ?').bind(archived ? 1 : 0, c.req.param('id')).run()
  return c.json({ ok: true })
})

const SAMPLES_MAX = 1_000_000

/**
 * Apple Health data from the iPhone Shortcut. It sends several days each time, so a missed run repairs itself.
 * Each type can arrive in its own request. A type that is not in the request does not change.
 */
api.post('/health-samples', async (c) => {
  const body = await readObject(c.req)
  const sent = HEALTH_TYPES.filter((type) => type in body).map((type) => {
    const value = body[type]
    if (typeof value !== 'string' || value.length > SAMPLES_MAX) throw bad(`${type} must be text with one sample on each line`, 422)
    return { type, text: value.trim() }
  })
  if (!sent.length) throw bad(`Send at least one of ${HEALTH_TYPES.join(', ')}`, 422)
  const setMeta = (key: string, value: string) =>
    c.env.DB.prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value').bind(key, value)
  const at = new Date().toISOString()
  // Store what arrived before the values, so the app can also show data that it cannot read.
  c.env.DB.batch(sent.map(({ type, text }) => setMeta(`health_receipt_${type}`, JSON.stringify({ at, ...describeSamples(type, text) } satisfies HealthReceipt))))

  const read = sent.map(({ type, text }) => ({ type, days: parseHealth(type, text) }))
  c.env.DB.batch([...read.flatMap(({ type, days }) => replaceDays(c.env.DB, type, days)), setMeta('last_health_sync', at)])
  const ignored = parseSleep(sent.find((s) => s.type === 'sleep')?.text ?? '').ignored
  const count = (days: number) => (days === 0 ? 'Health sent nothing' : days === 1 ? '1 day received' : `${days} days received`)
  return c.json({
    message: [
      ...read.map(({ type, days }) => `${HEALTH_NAMES[type]}: ${count(days.size)}.`),
      ...(ignored.length ? [`Sleep names not recognised: ${ignored.join(', ')}.`] : []),
    ].join(' '),
    days: Object.fromEntries(read.map(({ type, days }) => [type, Object.fromEntries(days)])),
    ignoredSleepValues: ignored,
  })
})

const HEALTH_NAMES: Record<HealthType, string> = {
  sleep: 'Sleep',
  exercise: 'Exercise',
  steps: 'Steps',
  activeCalories: 'Active calories',
  restingHeartRate: 'Resting heart rate',
  heartRateVariability: 'Heart rate variability',
}

/** SQL for a day that can be cut short: a total is only replaced by a larger one, and an average stays. */
function mergeIncomplete(type: HealthType) {
  const column = HEALTH_COLUMNS[type]
  const isAverage = type === 'restingHeartRate' || type === 'heartRateVariability'
  return isAverage ? `COALESCE(${column}, excluded.${column})` : `MAX(COALESCE(${column}, 0), excluded.${column})`
}

/**
 * Apple Health is the source, so its values replace the stored ones, and a day that Health skips becomes empty.
 * The oldest day in a request can be cut short.
 */
function replaceDays(db: Database, type: HealthType, days: Map<string, number>) {
  const column = HEALTH_COLUMNS[type]
  const dates = [...days.keys()].sort()
  if (!dates.length) return []
  const [oldest, newest] = [dates[0], dates[dates.length - 1]]
  const limit = type === 'sleep' || type === 'exercise' ? DAY_MINUTES : Infinity
  return [
    db.prepare(`UPDATE days SET ${column} = NULL WHERE date > ? AND date < ?`).bind(oldest, newest),
    ...dates.map((date) =>
      db
        .prepare(`INSERT INTO days (date, ${column}) VALUES (?, ?) ON CONFLICT (date) DO UPDATE SET ${column} = ${date === oldest ? mergeIncomplete(type) : `excluded.${column}`}`)
        .bind(date, Math.min(days.get(date)!, limit)),
    ),
  ]
}

/**
 * One type as finished daily values, from the Health export. They replace the stored ones, except on the newest day,
 * which can be cut short.
 */
api.post('/health-days', async (c) => {
  const { type, days } = await readObject(c.req)
  if (!HEALTH_TYPES.includes(type as HealthType)) throw bad(`type must be one of ${HEALTH_TYPES.join(', ')}`, 422)
  const entries = typeof days === 'object' && days !== null ? Object.entries(days).sort() : []
  if (!entries.length || entries.length > 500) throw bad('days must hold 1 to 500 dates', 422)
  const column = HEALTH_COLUMNS[type as HealthType]
  const newest = entries.at(-1)![0]
  c.env.DB.batch(
    entries.map(([date, value]) => {
      if (!isNumber(value, 1_000_000)) throw bad(`The value of ${date} is not valid`, 422)
      return c.env.DB.prepare(
        `INSERT INTO days (date, ${column}) VALUES (?, ?) ON CONFLICT (date) DO UPDATE SET ${column} = ${date === newest ? mergeIncomplete(type as HealthType) : `excluded.${column}`}`,
      ).bind(validDate(date), Math.round(value))
    }),
  )
  return c.json({ ok: true })
})

/** The latest Apple Health data as it arrived. */
api.get('/health-log', async (c) => {
  const results = c.env.DB.prepare("SELECT key, value FROM meta WHERE key LIKE 'health_receipt_%'").all<{ key: string; value: string }>()
  const read = (type: HealthType): HealthReceipt | null => {
    const row = results.find((r) => r.key === `health_receipt_${type}`)
    return row ? JSON.parse(row.value) : null
  }
  return c.json(Object.fromEntries(HEALTH_TYPES.map((type) => [type, read(type)])) as HealthLog)
})

const isNumber = (v: unknown, max: number): v is number => typeof v === 'number' && v >= 0 && v <= max

/** Checks one workout and keeps only the known fields. */
function validWorkout(input: unknown): { workout: Omit<Workout, 'hasRoute'>; route: string | null } {
  const w = (typeof input === 'object' && input !== null ? input : {}) as Record<string, unknown>
  const fail = (field: string) => bad(`Workout ${String(w.id)}: ${field} is not valid`, 422)
  const match = (field: string, pattern: RegExp) => {
    const v = w[field]
    if (typeof v !== 'string' || !pattern.test(v)) throw fail(field)
    return v
  }
  const optional = (field: string, max: number) => {
    const v = w[field] ?? null
    if (v !== null && !isNumber(v, max)) throw fail(field)
    return v
  }
  if (!isNumber(w.minutes, 7 * DAY_MINUTES)) throw fail('minutes')
  const zones = w.zones ?? null
  if (zones !== null && !(Array.isArray(zones) && zones.length <= 10 && zones.every((z) => isNumber(z, 7 * DAY_MINUTES)))) throw fail('zones')
  const route = w.route ?? null
  const isPoint = (p: unknown) => Array.isArray(p) && p.length === 2 && isNumber(Math.abs(p[0]), 90) && isNumber(Math.abs(p[1]), 180)
  if (route !== null && !(Array.isArray(route) && route.length <= 20_000 && route.every(isPoint))) throw fail('route')
  return {
    workout: {
      id: match('id', /^\d{8}T\d{6}Z$/),
      type: match('type', /^[A-Za-z]{1,60}$/),
      date: validDate(match('date', /^/)),
      time: match('time', /^\d{2}:\d{2}$/),
      minutes: w.minutes,
      distanceKm: optional('distanceKm', 10_000),
      calories: optional('calories', 100_000),
      averageHeartRate: optional('averageHeartRate', 300),
      maxHeartRate: optional('maxHeartRate', 300),
      climbM: optional('climbM', 100_000),
      indoor: w.indoor === true,
      zones: zones as number[] | null,
    },
    route: route && (route as unknown[]).length > 1 ? JSON.stringify(route) : null,
  }
}

/** Workouts from the Health export. The same workout can arrive again: it replaces the stored one, but a missing route does not delete a stored route. */
api.post('/workouts', async (c) => {
  const { workouts } = await readObject(c.req)
  if (!Array.isArray(workouts) || !workouts.length || workouts.length > 50) throw bad('workouts must be a list of 1 to 50 workouts', 422)
  c.env.DB.batch(
    workouts.map(validWorkout).map(({ workout, route }) =>
      c.env.DB.prepare(
        `INSERT INTO workouts (id, date, data, route) VALUES (?, ?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET date = excluded.date, data = excluded.data, route = COALESCE(excluded.route, route)`,
      ).bind(workout.id, workout.date, JSON.stringify(workout), route),
    ),
  )
  return c.json({ ok: true })
})

/** Points as [latitude, longitude]. */
api.get('/workouts/:id/route', async (c) => {
  const row = c.env.DB.prepare('SELECT route FROM workouts WHERE id = ?').bind(c.req.param('id')).first<{ route: string | null }>()
  if (!row?.route) throw bad('No route for this workout', 404)
  return c.json(JSON.parse(row.route))
})

api.onError((err, c) => {
  if (err instanceof HTTPException) return c.json({ error: err.message }, err.status)
  if (err instanceof HealthFormatError) return c.json({ error: err.message }, 422)
  console.error(err)
  return c.json({ error: 'Internal error' }, 500)
})

api.notFound((c) => c.json({ error: 'Not found' }, 404))
