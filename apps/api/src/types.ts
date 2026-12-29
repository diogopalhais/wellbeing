/** What the person enters. */
export interface DayEntry {
  mood: number | null
  energy: number | null
  stress: number | null
  sleepQuality: number | null
  note: string
}

export interface Day extends DayEntry {
  /** Local calendar date, YYYY-MM-DD. */
  date: string
  /** From Apple Health only, like the exercise. The app cannot change them. */
  sleepMinutes: number | null
  exerciseMinutes: number | null
  steps: number | null
  activeCalories: number | null
  /** Beats per minute. */
  restingHeartRate: number | null
  /** Milliseconds. */
  heartRateVariability: number | null
}

export interface Habit {
  id: string
  name: string
  archived: boolean
}

/** One workout from Apple Health. A value that the Watch did not record is null. */
export interface Workout {
  /** The start in UTC, such as 20260302T080000Z. */
  id: string
  /** Apple's name, such as Running or TraditionalStrengthTraining. */
  type: string
  /** The date and the time at the place of the workout. */
  date: string
  time: string
  /** Without the pauses. */
  minutes: number
  distanceKm: number | null
  calories: number | null
  averageHeartRate: number | null
  maxHeartRate: number | null
  climbM: number | null
  indoor: boolean
  /** Minutes in each heart rate zone, from easy to hard. */
  zones: number[] | null
  hasRoute: boolean
}

export interface State {
  days: Day[]
  /** The newest first. */
  workouts: Workout[]
  habits: Habit[]
  marks: { habitId: string; date: string }[]
  /** When Apple Health data last arrived, as an ISO time. */
  lastHealthSync: string | null
}

/** What the Shortcut can send, in the order it sends it. */
export const HEALTH_TYPES = ['exercise', 'sleep', 'restingHeartRate', 'heartRateVariability', 'steps', 'activeCalories'] as const
export type HealthType = (typeof HEALTH_TYPES)[number]

/** Workouts have their own table, but arrive in the same way. */
export const SENT_TYPES = [...HEALTH_TYPES, 'workouts'] as const
export type SentType = (typeof SENT_TYPES)[number]

/** The latest Apple Health data of one type, as it arrived. */
export interface HealthReceipt {
  /** ISO time. */
  at: string
  /** All lines that arrived, and how many of them do not count. */
  count: number
  skipped: number
  /** The first lines. */
  samples: { value: string; start: string; end: string; source: string; counted: boolean }[]
  /** The value of each date. */
  days: Record<string, number>
  /** Why the data was not stored. */
  error: string | null
}

export type HealthLog = Record<SentType, HealthReceipt | null>
