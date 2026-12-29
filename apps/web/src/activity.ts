import type { Workout } from '@wellbeing/api/types'
import { Activity, Bike, Dumbbell, Footprints, MountainSnow, PersonStanding, Waves, type LucideIcon } from 'lucide-react'
import { addDays } from './dates'

const NBSP = '\u00a0'

interface Kind {
  name: string
  /** For sentences, such as “Mostly running”. */
  activity: string
  Icon: LucideIcon
  /** The same on every screen. */
  colour: string
  speed?: 'pace' | 'speed' | 'swim'
}

const KINDS: Record<string, Kind> = {
  Running: { name: 'Run', activity: 'running', Icon: Footprints, colour: 'var(--orange)', speed: 'pace' },
  Walking: { name: 'Walk', activity: 'walking', Icon: PersonStanding, colour: 'var(--green)', speed: 'pace' },
  Hiking: { name: 'Hike', activity: 'hiking', Icon: PersonStanding, colour: 'var(--green)', speed: 'pace' },
  Cycling: { name: 'Ride', activity: 'cycling', Icon: Bike, colour: 'var(--blue)', speed: 'speed' },
  Swimming: { name: 'Swim', activity: 'swimming', Icon: Waves, colour: 'var(--teal)', speed: 'swim' },
  Rowing: { name: 'Row', activity: 'rowing', Icon: Waves, colour: 'var(--teal)' },
  Snowboarding: { name: 'Snowboard', activity: 'snowboarding', Icon: MountainSnow, colour: 'var(--violet)' },
  TraditionalStrengthTraining: { name: 'Strength', activity: 'strength training', Icon: Dumbbell, colour: 'var(--pink)' },
  FunctionalStrengthTraining: { name: 'Functional strength', activity: 'functional strength', Icon: Dumbbell, colour: 'var(--yellow)' },
}

/** Apple has about 80 types. A type without an entry above gets its name from Apple, such as “Table Tennis”. */
export function kindOf(type: string): Kind {
  const name = type.replace(/(?<=[a-z])(?=[A-Z])/g, ' ')
  return KINDS[type] ?? { name, activity: name.toLowerCase(), Icon: Activity, colour: 'var(--violet)' }
}

const decimal = (v: number, digits = 1) => new Intl.NumberFormat(undefined, { maximumFractionDigits: digits }).format(v)
export const formatDistance = (km: number) => (km < 1 ? `${Math.round(km * 1000)}${NBSP}m` : `${decimal(km)}${NBSP}km`)

/** Pace for a run or a walk, speed for a ride. */
export function speedOf(w: Workout): { label: string; value: string } | null {
  const { speed } = kindOf(w.type)
  if (!speed || !w.distanceKm || !w.minutes) return null
  if (speed === 'speed') return { label: 'Average speed', value: `${decimal(w.distanceKm / (w.minutes / 60))}${NBSP}km/h` }
  const seconds = Math.round((w.minutes * 60) / (speed === 'swim' ? w.distanceKm * 10 : w.distanceKm))
  return { label: 'Average pace', value: `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}${NBSP}/${speed === 'swim' ? `100${NBSP}m` : 'km'}` }
}

/** The Monday of the week. */
export const weekOf = (date: string) => addDays(date, -((new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7))

export interface Summary {
  count: number
  minutes: number
  km: number
  /** The type with the most time comes first. */
  types: { type: string; count: number; minutes: number; km: number }[]
}

export function summarise(workouts: Workout[]): Summary {
  const types = new Map<string, Summary['types'][number]>()
  for (const w of workouts) {
    const t = types.get(w.type) ?? { type: w.type, count: 0, minutes: 0, km: 0 }
    types.set(w.type, { ...t, count: t.count + 1, minutes: t.minutes + w.minutes, km: t.km + (w.distanceKm ?? 0) })
  }
  const all = [...types.values()].sort((a, b) => b.minutes - a.minutes)
  const sum = (key: 'count' | 'minutes' | 'km') => all.reduce((total, t) => total + t[key], 0)
  return { count: sum('count'), minutes: sum('minutes'), km: sum('km'), types: all }
}

/** The types of a few workouts, each one once, with the longest first. */
export const typesOf = (workouts: Workout[]) => summarise(workouts).types.map((t) => t.type)

/** An SVG path that fits the route in a box, with north at the top. */
export function routePath(route: [number, number][], width: number, height: number, pad: number) {
  const scale = Math.cos((route[0][0] * Math.PI) / 180)
  const flat = route.map(([lat, lon]) => [lon * scale, -lat])
  const [xs, ys] = [flat.map((p) => p[0]), flat.map((p) => p[1])]
  const [left, top] = [Math.min(...xs), Math.min(...ys)]
  const [w, h] = [Math.max(...xs) - left, Math.max(...ys) - top]
  const zoom = Math.min((width - 2 * pad) / (w || 1e-9), (height - 2 * pad) / (h || 1e-9))
  const points = flat.map(([x, y]) => [(width - w * zoom) / 2 + (x - left) * zoom, (height - h * zoom) / 2 + (y - top) * zoom].map((v) => Number(v.toFixed(1))))
  // How far along the line each point is, from 0 to 1.
  const along = [0]
  for (let i = 1; i < points.length; i++) along.push(along[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]))
  const length = along.at(-1) || 1
  return { points, along: along.map((v) => v / length), d: `M${points.map((p) => p.join(' ')).join('L')}`, start: points[0], end: points.at(-1)! }
}
