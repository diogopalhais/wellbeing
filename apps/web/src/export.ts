import { parseHealth, parseTotals } from '@wellbeing/api/health'
import type { HealthType, Workout } from '@wellbeing/api/types'

/**
 * Reads the file that the Health app creates with “Export All Health Data”. The file can hold more than 1 GB of text,
 * so this reads it in parts. It takes workouts, GPS routes and the types in RECORDS, and nothing else.
 */

export type ImportedWorkout = Omit<Workout, 'hasRoute'> & { route?: [number, number][] }
export interface HealthExport {
  days: { type: HealthType; days: [string, number][] }[]
  workouts: ImportedWorkout[]
}
export class ExportError extends Error {}

const RECORDS: Record<string, HealthType> = {
  HKCategoryTypeIdentifierSleepAnalysis: 'sleep',
  HKQuantityTypeIdentifierAppleExerciseTime: 'exercise',
  HKQuantityTypeIdentifierStepCount: 'steps',
  HKQuantityTypeIdentifierActiveEnergyBurned: 'activeCalories',
  HKQuantityTypeIdentifierRestingHeartRate: 'restingHeartRate',
  HKQuantityTypeIdentifierHeartRateVariabilitySDNN: 'heartRateVariability',
}

interface Entry {
  name: string
  method: number
  packed: number
  size: number
  offset: number
}

const viewOf = async (file: Blob, from: number, to: number) => new DataView(await file.slice(Math.max(0, from), to).arrayBuffer())

/** The list of files at the end of a zip. Browsers can unpack the data, but they cannot read this list. */
async function listFiles(file: Blob): Promise<Entry[]> {
  const noZip = () => new ExportError('This is not the zip file that the Health app creates.')
  const tail = await viewOf(file, file.size - 65_557, file.size)
  let at = tail.byteLength - 22
  while (at >= 0 && tail.getUint32(at, true) !== 0x06054b50) at--
  if (at < 0) throw noZip()
  let [length, offset] = [tail.getUint32(at + 12, true), tail.getUint32(at + 16, true)]
  const big = (view: DataView, i: number) => Number(view.getBigUint64(i, true))
  if (offset === 0xffffffff && at >= 20) {
    // Files of 4 GB or more use a second format for the sizes.
    const position = big(tail, at - 20 + 8)
    const more = await viewOf(file, position, position + 56)
    ;[length, offset] = [big(more, 40), big(more, 48)]
  }
  const list = await viewOf(file, offset, offset + length)
  const files: Entry[] = []
  for (let i = 0; i + 46 <= list.byteLength; ) {
    if (list.getUint32(i, true) !== 0x02014b50) throw noZip()
    const [nameLength, extraLength, commentLength] = [28, 30, 32].map((n) => list.getUint16(i + n, true))
    const entry: Entry = {
      name: new TextDecoder().decode(new Uint8Array(list.buffer, i + 46, nameLength)),
      method: list.getUint16(i + 10, true),
      packed: list.getUint32(i + 20, true),
      size: list.getUint32(i + 24, true),
      offset: list.getUint32(i + 42, true),
    }
    const extraEnd = i + 46 + nameLength + extraLength
    for (let e = i + 46 + nameLength; e + 4 <= extraEnd; e += 4 + list.getUint16(e + 2, true)) {
      if (list.getUint16(e, true) !== 1) continue
      let value = e + 4
      for (const key of ['size', 'packed', 'offset'] as const) {
        if (entry[key] !== 0xffffffff) continue
        entry[key] = big(list, value)
        value += 8
      }
    }
    files.push(entry)
    i = extraEnd + commentLength
  }
  return files
}

async function open(file: Blob, { offset, packed, method }: Entry): Promise<ReadableStream<Uint8Array<ArrayBuffer>>> {
  const head = await viewOf(file, offset, offset + 30)
  const start = offset + 30 + head.getUint16(26, true) + head.getUint16(28, true)
  const data = file.slice(start, start + packed).stream()
  return method === 0 ? data : data.pipeThrough(new DecompressionStream('deflate-raw'))
}

async function readLines(stream: ReadableStream<Uint8Array<ArrayBuffer>>, onLine: (line: string) => void, onBytes: (count: number) => void) {
  const reader = stream.getReader()
  const decoder = new TextDecoder()
  let rest = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    const lines = (rest + decoder.decode(value, { stream: true })).split('\n')
    rest = lines.pop()!
    lines.forEach(onLine)
    onBytes(value.length)
  }
  if (rest) onLine(rest)
}

const attribute = (xml: string, name: string) => new RegExp(`\\s${name}="([^"]*)"`).exec(xml)?.[1]
const number = (text: string | undefined) => (text === undefined || Number.isNaN(Number.parseFloat(text)) ? null : Number.parseFloat(text))
const rounded = (v: number | null, digits = 0) => (v === null ? null : Number(v.toFixed(digits)))
const KM: Record<string, number> = { km: 1, m: 0.001, mi: 1.609344, yd: 0.0009144, ft: 0.0003048 }

const instantOf = (time: string) => new Date(time.replace(' ', 'T').replace(/ ([+-]\d{2})(\d{2})$/, '$1:$2'))
const pad = (n: number) => String(n).padStart(2, '0')
/** The export writes every time with the offset of the day of the export, also in the other half of the year. This gives the real one. */
function localTime(time: string) {
  const date = instantOf(time)
  const offset = -date.getTimezoneOffset()
  const zone = `${offset < 0 ? '-' : '+'}${pad(Math.floor(Math.abs(offset) / 60))}:${pad(Math.abs(offset) % 60)}`
  return new Date(date.getTime() + offset * 60_000).toISOString().slice(0, 19) + zone
}

function parseWorkout(lines: string[]): { workout: ImportedWorkout; routeFile: string | undefined } {
  const [head] = lines
  const start = instantOf(attribute(head, 'startDate')!)
  const statistic = (type: string) => lines.find((l) => l.startsWith('<WorkoutStatistics') && l.includes(`type="HKQuantityTypeIdentifier${type}`)) ?? ''
  const metadata = (key: string) => attribute(lines.find((l) => l.startsWith('<MetadataEntry') && l.includes(`key="${key}"`)) ?? '', 'value')
  // The date and the time are those of the place where the workout was.
  const local = new Intl.DateTimeFormat('sv', { timeZone: metadata('HKTimeZone'), dateStyle: 'short', timeStyle: 'short' }).format(start)
  const [distance, energy, heart] = [statistic('Distance'), statistic('ActiveEnergyBurned'), statistic('HeartRate"')]
  const [km, kcal] = [number(attribute(distance, 'sum')), number(attribute(energy, 'sum'))]
  const climb = /^([\d.]+) (\w+)$/.exec(metadata('HKElevationAscended') ?? '')
  const zones = lines.filter((l) => l.startsWith('<WorkoutZone ')).map((l) => rounded(number(attribute(l, 'duration')), 1) ?? 0)
  return {
    workout: {
      id: start.toISOString().replace(/[-:]|\.\d+/g, ''),
      type: attribute(head, 'workoutActivityType')!.replace('HKWorkoutActivityType', ''),
      date: local.slice(0, 10),
      time: local.slice(11, 16),
      minutes: rounded(number(attribute(head, 'duration')), 1) ?? 0,
      distanceKm: rounded(km && km * (KM[attribute(distance, 'unit') ?? ''] ?? 1), 2),
      calories: rounded(kcal && kcal / (attribute(energy, 'unit') === 'kJ' ? 4.184 : 1)),
      averageHeartRate: rounded(number(attribute(heart, 'average'))),
      maxHeartRate: rounded(number(attribute(heart, 'maximum'))),
      climbM: climb ? rounded(Number(climb[1]) * 1000 * (climb[2] === 'cm' ? 0.00001 : (KM[climb[2]] ?? 0))) : null,
      indoor: metadata('HKIndoorWorkout') === '1',
      zones: zones.length ? zones : null,
    },
    routeFile: attribute(lines.find((l) => l.startsWith('<FileReference')) ?? '', 'path'),
  }
}

const METRES = 111_320
/** Removes the points that change the line by less than 4 metres (Douglas-Peucker). */
export function simplify(points: [number, number][]): [number, number][] {
  if (points.length < 3) return points
  const scale = Math.cos((points[0][0] * Math.PI) / 180)
  const flat = points.map(([lat, lon]) => [lon * scale * METRES, lat * METRES])
  const keep = new Set([0, points.length - 1])
  const parts = [[0, points.length - 1]]
  while (parts.length) {
    const [from, to] = parts.pop()!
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

/** `onProgress` receives a number from 0 to 1. */
export async function readExport(file: Blob, onProgress: (done: number) => void = () => {}): Promise<HealthExport> {
  const files = await listFiles(file)
  // The name of the main file depends on the language of the iPhone. The other XML file is a copy in another format.
  const main = files.filter((f) => /^[^/]+\/[^/]+\.xml$/.test(f.name) && !f.name.endsWith('export_cda.xml')).sort((a, b) => b.size - a.size)[0]
  if (!main) throw new ExportError('This zip file does not hold a Health export.')

  const samples = new Map<HealthType, string[]>(Object.values(RECORDS).map((type) => [type, []]))
  const found: ReturnType<typeof parseWorkout>[] = []
  let block: string[] | null = null
  let read = 0
  let shown = 0
  await readLines(
    await open(file, main),
    (line) => {
      const text = line.trimStart()
      if (block === null && text.startsWith('<Workout ')) block = []
      if (block === null) {
        if (!text.startsWith('<Record type="')) return
        const type = RECORDS[text.slice(14, text.indexOf('"', 14))]
        if (!type) return
        const value = attribute(text, 'value')?.replace('HKCategoryValueSleepAnalysis', '')
        samples.get(type)!.push(`${value}|${localTime(attribute(text, 'startDate')!)}|${localTime(attribute(text, 'endDate')!)}||${attribute(text, 'unit') ?? ''}`)
        return
      }
      block.push(text)
      if (text.startsWith('</Workout>') || (block.length === 1 && text.trimEnd().endsWith('/>'))) {
        found.push(parseWorkout(block))
        block = null
      }
    },
    (count) => {
      read += count
      if (read / main.size - shown < 0.01) return
      shown = read / main.size
      onProgress(Math.min(0.95, shown * 0.95))
    },
  )

  const days: HealthExport['days'] = []
  for (const [type, lines] of samples) {
    const text = lines.join('\n')
    samples.set(type, [])
    // An iPhone and a Watch can both record the same exercise, so it needs the same care as steps.
    const values = [...(type === 'exercise' ? parseTotals(text) : parseHealth(type, text))].sort()
    if (values.length) days.push({ type, days: values })
  }

  const workouts: ImportedWorkout[] = []
  for (const { workout, routeFile } of found) {
    const entry = routeFile && files.find((f) => f.name.endsWith(routeFile))
    if (entry) {
      const gpx = await new Response(await open(file, entry)).text()
      const points = [...gpx.matchAll(/<trkpt [^>]*>/g)].map(([p]): [number, number] => [Number(attribute(p, 'lat')), Number(attribute(p, 'lon'))])
      workout.route = simplify(points).map(([lat, lon]) => [Number(lat.toFixed(5)), Number(lon.toFixed(5))])
    }
    workouts.push(workout)
  }
  if (!days.length && !workouts.length) throw new ExportError('This export holds no data that the app can use.')
  onProgress(1)
  return { days, workouts }
}
