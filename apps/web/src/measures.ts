import type { Day, HealthType } from '@wellbeing/api/types'
import { formatMinutes } from './duration'

const NBSP = '\u00a0'
const whole = (v: number) => new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 }).format(v)

export interface Measure {
  type: HealthType
  label: string
  get: (day: Day) => number | null
  format: (value: number) => string
}

const MINUTES: Measure[] = [
  { type: 'sleep', label: 'Sleep', get: (d) => d.sleepMinutes, format: formatMinutes },
  { type: 'exercise', label: 'Exercise', get: (d) => d.exerciseMinutes, format: formatMinutes },
]

export const BODY: Measure[] = [
  { type: 'steps', label: 'Steps', get: (d) => d.steps, format: whole },
  { type: 'activeCalories', label: 'Active calories', get: (d) => d.activeCalories, format: (v) => `${whole(v)}${NBSP}kcal` },
  { type: 'restingHeartRate', label: 'Resting heart rate', get: (d) => d.restingHeartRate, format: (v) => `${whole(v)}${NBSP}bpm` },
  { type: 'heartRateVariability', label: 'Heart rate variability', get: (d) => d.heartRateVariability, format: (v) => `${whole(v)}${NBSP}ms` },
]

/** Everything that Apple Health sends, in the order of the screens. */
export const MEASURES = [...MINUTES, ...BODY]
