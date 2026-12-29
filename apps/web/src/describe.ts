import type { Day } from '@wellbeing/api/types'

export type RatingKey = 'mood' | 'energy' | 'stress' | 'sleepQuality'

export interface Question {
  key: RatingKey
  label: string
  ask: string
  /** The answers for 1 to 5. */
  words: [string, string, string, string, string]
}

export const QUESTIONS: Question[] = [
  { key: 'mood', label: 'Mood', ask: 'How do you feel?', words: ['Awful', 'Low', 'Okay', 'Good', 'Great'] },
  { key: 'energy', label: 'Energy', ask: 'How much energy do you have?', words: ['Drained', 'Low', 'Okay', 'Good', 'High'] },
  { key: 'stress', label: 'Stress', ask: 'How much stress is there?', words: ['None', 'Little', 'Some', 'High', 'Heavy'] },
  { key: 'sleepQuality', label: 'Sleep quality', ask: 'How well did you sleep?', words: ['Badly', 'Poorly', 'Okay', 'Well', 'Deeply'] },
]

/**
 * How good an answer is, from 1 (hard) to 5 (good). Stress counts the other way round,
 * so a high level always means a better day.
 */
export const levelOf = (key: RatingKey, value: number) => (key === 'stress' ? 6 - value : value)

/** The answers in order of level, from hard to good. */
export const scaleOf = (q: Question) => (q.key === 'stress' ? [...q.words].reverse() : q.words)

export const hasRating = (day: Day) => QUESTIONS.some((q) => day[q.key] !== null)

const MOOD = ['A hard day', 'A low day', 'An even day', 'A good day', 'A great day']

/** One line about the day, such as "A good day, calm and full of energy". */
export function describeDay(day: Day): string {
  const parts: string[] = []
  if (day.stress !== null && day.stress <= 2) parts.push('calm')
  if (day.stress !== null && day.stress >= 4) parts.push('under pressure')
  if (day.energy !== null && day.energy <= 2) parts.push('low on energy')
  if (day.energy !== null && day.energy >= 4) parts.push('full of energy')
  const start = day.mood === null ? 'A day' : MOOD[day.mood - 1]
  return parts.length ? `${start}, ${parts.join(' and ')}` : day.mood === null ? 'A day in progress' : start
}
