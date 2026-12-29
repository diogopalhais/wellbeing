/**
 * Turns the text that the iPhone Shortcut sends into one value per day.
 * Each line is one Health sample: `value|start|end|source|unit`, with ISO 8601 times that include the UTC offset.
 * The source is only shown to the person.
 */

import type { HealthReceipt, HealthType, Workout } from './types.ts'

export class HealthFormatError extends Error {}

const TIME = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?)(Z|[+-]\d{2}:?\d{2})$/
const HOUR = 3_600_000
const DAY = 24 * HOUR

function parseTime(text: string, line: string) {
  const m = TIME.exec(text)
  if (m) {
    const offset = m[2] === 'Z' ? 'Z' : `${m[2].slice(0, 3)}:${m[2].slice(-2)}`
    const instant = Date.parse(m[1] + offset)
    // The clock time on the phone, kept as if it were UTC, so its date is the person's own date.
    const wall = Date.parse(`${m[1]}Z`)
    if (!Number.isNaN(instant) && !Number.isNaN(wall)) return { instant, wall }
  }
  throw new HealthFormatError(`Expected an ISO 8601 time with an offset, but got "${text}" in the line "${line}"`)
}

const dateOf = (wall: number) => new Date(wall).toISOString().slice(0, 10)

const splitLines = (text: string) =>
  text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)

/**
 * The Shortcut sends columns (`@@value`, `@@start`, `@@end`, `@@source`, `@@unit`, each followed by one line for each sample),
 * because reading all samples at once is much faster on the iPhone. This turns them into the lines described above.
 */
export function toLines(text: string): string {
  if (!text.trimStart().startsWith('@@')) return text
  const columns: Record<string, string[]> = { value: [], start: [], end: [], source: [], unit: [] }
  let current: string[] = []
  for (const line of splitLines(text)) {
    if (line.startsWith('@@')) current = columns[line.slice(2)] ??= []
    else current.push(line.replaceAll('|', ' '))
  }
  const { value, start, end, source, unit } = columns
  if (value.length !== start.length || value.length !== end.length) {
    throw new HealthFormatError(`The columns have different lengths: ${value.length} values, ${start.length} starts and ${end.length} ends`)
  }
  // Health does not always give a source or a unit, so these columns can be empty.
  const optional = (column: string[], i: number) => (column.length === value.length ? column[i] : '')
  return value.map((v, i) => [v, start[i], end[i], optional(source, i), optional(unit, i)].join('|')).join('\n')
}

/** Shortcuts sends the names of the sleep stages in the language of the iPhone: English or Portuguese here. */
export function sleepKind(value: string): 'asleep' | 'awake' | 'unknown' {
  if (/awake|in ?bed|acordad|na cama|sem dormir/i.test(value)) return 'awake'
  if (/asleep|core|deep|rem|a dormir|dormindo|essencial|profundo/i.test(value)) return 'asleep'
  return 'unknown'
}

/**
 * Sleep counts towards the day the person woke up: a night runs from 18:00 to 18:00.
 * An iPhone and a Watch can record the same night, so overlapping samples count once.
 */
export function parseSleep(sent: string): { minutes: Map<string, number>; ignored: string[] } {
  const text = toLines(sent)
  const nights = new Map<string, [number, number][]>()
  const ignored = new Set<string>()
  for (const line of splitLines(text)) {
    const [value = '', startText = '', endText = ''] = line.split('|').map((p) => p.trim())
    const start = parseTime(startText, line)
    const end = parseTime(endText, line)
    if (end.instant < start.instant) throw new HealthFormatError(`The end is before the start in the line "${line}"`)
    const kind = sleepKind(value)
    if (kind === 'unknown') ignored.add(value)
    if (kind !== 'asleep') continue
    const date = dateOf(end.wall + 6 * HOUR)
    nights.set(date, [...(nights.get(date) ?? []), [start.instant, end.instant]])
  }

  const minutes = new Map<string, number>()
  for (const [date, spans] of nights) {
    spans.sort((a, b) => a[0] - b[0])
    let total = 0
    let covered = -Infinity
    for (const [start, end] of spans) {
      total += Math.max(0, end - Math.max(start, covered))
      covered = Math.max(covered, end)
    }
    minutes.set(date, Math.round(total / 60_000))
  }
  return { minutes, ignored: [...ignored] }
}

/** Exercise minutes are added up per day. The end time is optional. */
export function parseExercise(sent: string): Map<string, number> {
  const text = toLines(sent)
  const totals = new Map<string, number>()
  for (const line of splitLines(text)) {
    const [value = '', startText = ''] = line.split('|').map((p) => p.trim())
    const date = dateOf(parseTime(startText, line).wall)
    totals.set(date, (totals.get(date) ?? 0) + parseAmount(value, line))
  }
  return round(totals)
}

/** `whole` values can have separators between the thousands. */
function parseAmount(value: string, line: string, whole = false): number {
  if (whole && /^\d{1,3}(?:[.,\s]\d{3})+$/.test(value)) return Number(value.replace(/\D/g, ''))
  const amount = /^\d+(?:[.,]\d+)?/.exec(value)
  if (!amount) throw new HealthFormatError(`Expected a number in the line "${line}"`)
  return Number(amount[0].replace(',', '.'))
}

const round = (days: Map<string, number>) => new Map([...days].map(([date, v]) => [date, Math.round(v)]))

/**
 * Adds up steps or calories per day. An iPhone and a Watch both count the same walk, and Health does not
 * always name the device. One device never overlaps itself, so where samples overlap, only the highest one counts.
 */
export function parseTotals(sent: string, whole = false): Map<string, number> {
  const totals = new Map<string, number>()
  const add = (wall: number, amount: number) => totals.set(dateOf(wall), (totals.get(dateOf(wall)) ?? 0) + amount)
  type Span = { start: number; end: number; rate: number; offset: number }
  const spans: Span[] = []
  for (const line of splitLines(toLines(sent))) {
    const [value = '', startText = '', endText = '', , unit = ''] = line.split('|').map((p) => p.trim())
    const start = parseTime(startText, line)
    const end = parseTime(endText, line)
    if (end.instant < start.instant) throw new HealthFormatError(`The end is before the start in the line "${line}"`)
    const amount = parseAmount(value, line, whole) / (/^kj$/i.test(unit) ? 4.184 : 1)
    if (end.instant === start.instant) add(start.wall, amount)
    else spans.push({ start: start.instant, end: end.instant, rate: amount / (end.instant - start.instant), offset: start.wall - start.instant })
  }
  spans.sort((a, b) => a.start - b.start)
  // A sample that passes midnight counts for both days.
  const midnights = (s: Span) => {
    const found: number[] = []
    for (let t = Math.ceil((s.start + s.offset) / DAY) * DAY - s.offset; t < s.end; t += DAY) found.push(t)
    return found
  }
  const times = [...new Set(spans.flatMap((s) => [s.start, ...midnights(s), s.end]))].sort((a, b) => a - b)
  let open: Span[] = []
  let next = 0
  times.forEach((time, i) => {
    open = open.filter((s) => s.end > time)
    while (next < spans.length && spans[next].start === time) open.push(spans[next++])
    if (!open.length) return
    const top = open.reduce((a, b) => (b.rate > a.rate ? b : a))
    add(time + top.offset, top.rate * (times[i + 1] - time))
  })
  return round(totals)
}

/** The average of the samples of each day, for heart values. */
export function parseAverages(sent: string, scale = (v: number) => v): Map<string, number> {
  const days = new Map<string, number[]>()
  for (const line of splitLines(toLines(sent))) {
    const [value = '', startText = ''] = line.split('|').map((p) => p.trim())
    const date = dateOf(parseTime(startText, line).wall)
    days.set(date, [...(days.get(date) ?? []), scale(parseAmount(value, line))])
  }
  return round(new Map([...days].map(([date, all]) => [date, all.reduce((a, b) => a + b, 0) / all.length])))
}

const PARSERS: Record<HealthType, (sent: string) => Map<string, number>> = {
  sleep: (sent) => parseSleep(sent).minutes,
  exercise: parseExercise,
  steps: (sent) => parseTotals(sent, true),
  activeCalories: (sent) => parseTotals(sent),
  restingHeartRate: (sent) => parseAverages(sent),
  // The iPhone sends seconds, such as 0.067. A variability below 1 millisecond does not exist.
  heartRateVariability: (sent) => parseAverages(sent, (v) => (v < 1 ? v * 1000 : v)),
}
export const parseHealth = (type: HealthType, sent: string) => PARSERS[type](sent)

const SHOWN = 300

/** What arrived, for the person to check. It never throws, because it also has to show text that is wrong. */
export function describeSamples(type: HealthType, sent: string): Omit<HealthReceipt, 'at'> {
  let text = sent
  try {
    text = toLines(sent)
  } catch {
    // The columns do not match, so show the text as it is. The error below says why.
  }
  const all = splitLines(text).map((line) => {
    const [value = '', start = '', end = '', source = ''] = line.split('|').map((p) => p.trim())
    return { value, start, end, source, counted: type !== 'sleep' || sleepKind(value) === 'asleep' }
  })
  const receipt = { count: all.length, skipped: all.filter((s) => !s.counted).length, samples: all.slice(0, SHOWN) }
  try {
    return { ...receipt, days: Object.fromEntries(parseHealth(type, sent)), error: null }
  } catch (e) {
    return { ...receipt, days: {}, error: e instanceof HealthFormatError ? e.message : String(e) }
  }
}

/** Names that differ from those in the Health export, in English and Portuguese. The first match counts. */
const WORKOUT_NAMES: [RegExp, string][] = [
  [/functional|funcional/i, 'FunctionalStrengthTraining'],
  [/strength|forca|musculacao/i, 'TraditionalStrengthTraining'],
  [/\brun\b|running|corrida|correr/i, 'Running'],
  [/\bwalk\b|walking|caminhada|caminhar/i, 'Walking'],
  [/hike|hiking|trilho|montanhismo/i, 'Hiking'],
  [/cycl|\bbike\b|ciclismo|bicicleta/i, 'Cycling'],
  [/swim|natacao/i, 'Swimming'],
  [/\brow(ing|er)?\b|remo/i, 'Rowing'],
]

/** Apple's name for a workout, such as TraditionalStrengthTraining for “Traditional Strength Training”. */
export function workoutType(name: string): string {
  const plain = name.normalize('NFD').replace(/\p{M}/gu, '').replace(/^HKWorkoutActivityType/, '').replace(/(?<=[a-z])(?=[A-Z])/g, ' ')
  const known = WORKOUT_NAMES.find(([pattern]) => pattern.test(plain))
  if (known) return known[1]
  const words = plain.match(/[A-Za-z]+/g) ?? ['Other']
  return words.map((w) => w[0].toUpperCase() + w.slice(1)).join('').slice(0, 60)
}

const KM: Record<string, number> = { km: 1, m: 0.001, mi: 1.609344, yd: 0.0009144, ft: 0.0003048 }

/** Kilometres. Without a unit, a value that would mean more than 150 km/h is in metres. */
function parseDistance(text: string, minutes: number, line: string): number | null {
  if (!text) return null
  const amount = parseAmount(text.replace(/(?<=\d)[\s\u00a0](?=\d)/g, ''), line)
  const unit = /[a-z]+/i.exec(text)?.[0].toLowerCase()
  const km = unit ? amount * (KM[unit] ?? 1) : amount > (minutes / 60) * 150 ? amount / 1000 : amount
  return km > 0 ? Number(km.toFixed(2)) : null
}

/** One workout on each line, from the Actions app: start, end, type, source, calories and distance, with tabs between them. */
export function parseWorkouts(text: string): Omit<Workout, 'hasRoute'>[] {
  return splitLines(text).map((line) => {
    const [startText = '', endText = '', name = '', , calories = '', distance = ''] = line.split('\t').map((p) => p.trim())
    const start = parseTime(startText, line)
    const end = parseTime(endText, line)
    if (end.instant < start.instant) throw new HealthFormatError(`The end is before the start in the line "${line}"`)
    const minutes = Number(((end.instant - start.instant) / 60_000).toFixed(1))
    const wall = new Date(start.wall).toISOString()
    return {
      id: new Date(start.instant).toISOString().replace(/[-:]|\.\d+/g, ''),
      type: workoutType(name),
      date: wall.slice(0, 10),
      time: wall.slice(11, 16),
      minutes,
      distanceKm: parseDistance(distance, minutes, line),
      calories: calories ? Math.round(parseAmount(calories, line) / (/kj/i.test(calories) ? 4.184 : 1)) || null : null,
      averageHeartRate: null,
      maxHeartRate: null,
      climbM: null,
      indoor: /indoor|interior/i.test(name),
      zones: null,
    }
  })
}

/** Like describeSamples, for workouts. */
export function describeWorkouts(text: string): Omit<HealthReceipt, 'at'> {
  const all = splitLines(text).map((line) => {
    const [start = '', end = '', value = '', source = '', ...rest] = line.split('\t').map((p) => p.trim())
    return { value: [value, ...rest].filter(Boolean).join(', '), start, end, source, counted: true }
  })
  const receipt = { count: all.length, skipped: 0, samples: all.slice(0, SHOWN), days: {} }
  try {
    parseWorkouts(text)
    return { ...receipt, error: null }
  } catch (e) {
    return { ...receipt, error: e instanceof HealthFormatError ? e.message : String(e) }
  }
}
