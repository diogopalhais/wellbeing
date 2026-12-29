import type { Day } from '@wellbeing/api/types'
import { QUESTIONS } from './describe'

/** The four answers of a day in words. */
export function Ratings({ day }: { day: Day }) {
  return (
    <dl className="ratings">
      {QUESTIONS.map((q) => {
        const value = day[q.key]
        return (
          <div key={q.key}>
            <dt>{q.key === 'sleepQuality' ? 'Slept' : q.label}</dt>
            <dd>{value === null ? '–' : q.words[value - 1]}</dd>
          </div>
        )
      })}
    </dl>
  )
}
