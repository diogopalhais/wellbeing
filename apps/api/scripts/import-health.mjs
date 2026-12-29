// Imports Apple Health history from the file that the Health app creates with “Export All Health Data”.
// Usage: pnpm import-health <export.zip>. It reads workouts, GPS routes and the types in RECORDS, and nothing else.
// You can run it again: it replaces values and adds no copies. Days follow the time zone of this Mac.
// API_URL and HEALTH_TOKEN select another server. The default is the app on this Mac.
import { execFile, spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { promisify } from 'node:util'
import { parseHealth, parseTotals } from '../src/health.ts'

const file = resolve(process.env.INIT_CWD ?? '.', process.argv[2] ?? '')
if (!process.argv[2] || !existsSync(file)) throw new Error('Usage: pnpm import-health <export.zip>')
const API = process.env.API_URL ?? 'http://127.0.0.1:8788'
const token = process.env.HEALTH_TOKEN ?? 'dev-health'

const attribute = (xml, name) => new RegExp(`\\s${name}="([^"]*)"`).exec(xml)?.[1]
const number = (text) => (text === undefined || Number.isNaN(Number.parseFloat(text)) ? null : Number.parseFloat(text))
const rounded = (v, digits = 0) => (v === null ? null : Number(v.toFixed(digits)))
const KM = { km: 1, m: 0.001, mi: 1.609344, yd: 0.0009144, ft: 0.0003048 }

const RECORDS = {
  HKCategoryTypeIdentifierSleepAnalysis: 'sleep',
  HKQuantityTypeIdentifierAppleExerciseTime: 'exercise',
  HKQuantityTypeIdentifierStepCount: 'steps',
  HKQuantityTypeIdentifierActiveEnergyBurned: 'activeCalories',
  HKQuantityTypeIdentifierRestingHeartRate: 'restingHeartRate',
  HKQuantityTypeIdentifierHeartRateVariabilitySDNN: 'heartRateVariability',
}
const samples = Object.fromEntries(Object.values(RECORDS).map((type) => [type, []]))

const instantOf = (time) => new Date(time.replace(' ', 'T').replace(/ ([+-]\d{2})(\d{2})$/, '$1:$2'))
/** The export writes every time with the offset of the day of the export, also in the other half of the year. This gives the real one. */
function localTime(time) {
  const date = instantOf(time)
  const offset = -date.getTimezoneOffset()
  const pad = (n) => String(n).padStart(2, '0')
  const zone = `${offset < 0 ? '-' : '+'}${pad(Math.floor(Math.abs(offset) / 60))}:${pad(Math.abs(offset) % 60)}`
  return new Date(date.getTime() + offset * 60_000).toISOString().slice(0, 19) + zone
}
function readSample(line) {
  const type = RECORDS[line.slice(14, line.indexOf('"', 14))]
  if (!type) return
  const value = attribute(line, 'value').replace('HKCategoryValueSleepAnalysis', '')
  samples[type].push(`${value}|${localTime(attribute(line, 'startDate'))}|${localTime(attribute(line, 'endDate'))}||${attribute(line, 'unit') ?? ''}`)
}

/** The export file is large, so this reads it line by line. It returns the workouts and fills `samples`. */
async function readExport() {
  // The name of the main file depends on the language of the iPhone. The other XML file is a copy in another format.
  const unzip = spawn('unzip', ['-p', file, 'apple_health_export/*.xml', '-x', '*export_cda.xml'], { stdio: ['ignore', 'pipe', 'inherit'] })
  const found = []
  let block = null
  for await (const line of createInterface({ input: unzip.stdout })) {
    const text = line.trimStart()
    if (block === null && text.startsWith('<Workout ')) block = []
    if (block === null) {
      if (text.startsWith('<Record type="')) readSample(text)
      continue
    }
    block.push(text)
    if (text.startsWith('</Workout>') || (block.length === 1 && text.endsWith('/>'))) {
      found.push(block)
      block = null
    }
  }
  return found
}

function parse(lines) {
  const [head] = lines
  const start = instantOf(attribute(head, 'startDate'))
  const statistic = (type) => lines.find((l) => l.startsWith('<WorkoutStatistics') && new RegExp(`type="HKQuantityTypeIdentifier${type}`).test(l)) ?? ''
  const metadata = (key) => attribute(lines.find((l) => l.startsWith('<MetadataEntry') && l.includes(`key="${key}"`)) ?? '', 'value')
  // The date and the time are those of the place where the workout was.
  const local = new Intl.DateTimeFormat('sv', { timeZone: metadata('HKTimeZone'), dateStyle: 'short', timeStyle: 'short' }).format(start)
  const distance = statistic('Distance')
  const energy = statistic('ActiveEnergyBurned')
  const heart = statistic('HeartRate"')
  const climb = /^([\d.]+) (\w+)$/.exec(metadata('HKElevationAscended') ?? '')
  const zones = lines.filter((l) => l.startsWith('<WorkoutZone ')).map((l) => rounded(number(attribute(l, 'duration')), 1))
  return {
    id: start.toISOString().replace(/[-:]|\.\d+/g, ''),
    type: attribute(head, 'workoutActivityType').replace('HKWorkoutActivityType', ''),
    date: local.slice(0, 10),
    time: local.slice(11, 16),
    minutes: rounded(number(attribute(head, 'duration')), 1),
    distanceKm: distance ? rounded(number(attribute(distance, 'sum')) * (KM[attribute(distance, 'unit')] ?? 1), 2) : null,
    calories: energy ? rounded(number(attribute(energy, 'sum')) / (attribute(energy, 'unit') === 'kJ' ? 4.184 : 1)) : null,
    averageHeartRate: rounded(number(attribute(heart, 'average'))),
    maxHeartRate: rounded(number(attribute(heart, 'maximum'))),
    climbM: climb ? rounded(Number(climb[1]) * 1000 * (climb[2] === 'cm' ? 0.00001 : (KM[climb[2]] ?? 0))) : null,
    indoor: metadata('HKIndoorWorkout') === '1',
    zones: zones.length ? zones : null,
    routeFile: attribute(lines.find((l) => l.startsWith('<FileReference')) ?? '', 'path'),
  }
}

const METRES = 111_320
/** Removes the points that change the line by less than 4 metres (Douglas-Peucker). */
function simplify(points) {
  if (points.length < 3) return points
  const scale = Math.cos((points[0][0] * Math.PI) / 180)
  const flat = points.map(([lat, lon]) => [lon * scale * METRES, lat * METRES])
  const keep = new Set([0, points.length - 1])
  const parts = [[0, points.length - 1]]
  while (parts.length) {
    const [from, to] = parts.pop()
    const [[ax, ay], [bx, by]] = [flat[from], flat[to]]
    const length = (bx - ax) ** 2 + (by - ay) ** 2
    let [far, at] = [4, -1]
    for (let i = from + 1; i < to; i++) {
      const [x, y] = flat[i]
      const t = length ? Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / length)) : 0
      const d = Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay))
      if (d > far) [far, at] = [d, i]
    }
    if (at > 0) {
      keep.add(at)
      parts.push([from, at], [at, to])
    }
  }
  return points.filter((_, i) => keep.has(i))
}

async function readRoute(path) {
  const { stdout } = await promisify(execFile)('unzip', ['-p', file, `apple_health_export${path}`], { maxBuffer: 100_000_000 })
  const points = [...stdout.matchAll(/<trkpt [^>]*>/g)].map(([p]) => [Number(attribute(p, 'lat')), Number(attribute(p, 'lon'))])
  return simplify(points).map((p) => p.map((v) => Number(v.toFixed(5))))
}

const workouts = (await readExport()).map(parse)
async function post(path, body) {
  const res = await fetch(`${API}/api/${path}`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(body) })
  if (!res.ok) throw new Error(`The server answered ${res.status}: ${await res.text()}`)
}

for (const [type, lines] of Object.entries(samples)) {
  const text = lines.join('\n')
  // An iPhone and a Watch can both record the same exercise, so it needs the same care as steps.
  const days = [...(type === 'exercise' ? parseTotals(text) : parseHealth(type, text))].sort()
  for (let i = 0; i < days.length; i += 500) await post('health-days', { type, days: Object.fromEntries(days.slice(i, i + 500)) })
  console.log(`${type}: ${days.length} days${days.length ? `, from ${days[0][0]}` : ''}`)
}
let routes = 0
for (let i = 0; i < workouts.length; i += 25) {
  const part = await Promise.all(
    workouts.slice(i, i + 25).map(async ({ routeFile, ...workout }) => {
      if (!routeFile) return workout
      routes++
      return { ...workout, route: await readRoute(routeFile) }
    }),
  )
  await post('workouts', { workouts: part })
}
console.log(`workouts: ${workouts.length}, ${routes} with a route`)
