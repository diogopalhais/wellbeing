import type { Day, HealthType } from '@wellbeing/api/types'
import { Dumbbell, Flame, Footprints, Heart, HeartPulse, Moon, type LucideIcon } from 'lucide-react'
import { formatMinutes } from './duration'

const NBSP = '\u00a0'
const whole = (v: number) => new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 }).format(v)

export interface Measure {
  type: HealthType
  label: string
  get: (day: Day) => number | null
  format: (value: number) => string
  Icon: LucideIcon
  colour: string
  /** Steps and minutes start at 0. Heart values never come near it. */
  fromZero: boolean
}

export const MINUTES: Measure[] = [
  { type: 'sleep', label: 'Sleep', get: (d) => d.sleepMinutes, format: formatMinutes, Icon: Moon, colour: 'var(--violet)', fromZero: true },
  { type: 'exercise', label: 'Exercise', get: (d) => d.exerciseMinutes, format: formatMinutes, Icon: Dumbbell, colour: 'var(--orange)', fromZero: true },
]

export const BODY: Measure[] = [
  { type: 'steps', label: 'Steps', get: (d) => d.steps, format: whole, Icon: Footprints, colour: 'var(--green)', fromZero: true },
  { type: 'activeCalories', label: 'Calories', get: (d) => d.activeCalories, format: (v) => `${whole(v)}${NBSP}kcal`, Icon: Flame, colour: 'var(--yellow)', fromZero: true },
  { type: 'restingHeartRate', label: 'Resting heart', get: (d) => d.restingHeartRate, format: (v) => `${whole(v)}${NBSP}bpm`, Icon: Heart, colour: 'var(--pink)', fromZero: false },
  { type: 'heartRateVariability', label: 'Heart variability', get: (d) => d.heartRateVariability, format: (v) => `${whole(v)}${NBSP}ms`, Icon: HeartPulse, colour: 'var(--blue)', fromZero: false },
]

/** Everything that Apple Health sends, in the order of the screens. */
export const MEASURES = [...MINUTES, ...BODY]
