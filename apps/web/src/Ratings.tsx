import type { Day } from '@wellbeing/api/types'
import { DayShape } from './DayShape'
import { levelOf, QUESTIONS } from './describe'
import { levelFeel } from './shape'

/** The four answers of a day as faces. A happy face is always good, also for stress. */
export function Ratings({ day }: { day: Day }) {
  return (
    <dl className="ratings">
      {QUESTIONS.map((q) => {
        const value = day[q.key]
        return (
          <div key={q.key}>
            <dt>{q.key === 'sleepQuality' ? 'Sleep' : q.label}</dt>
            <dd>
              {value === null ? <span className="no-shape" aria-hidden /> : <DayShape feel={levelFeel(levelOf(q.key, value))} size={36} />}
              <span className="visually-hidden">{value === null ? 'No answer' : q.words[value - 1]}</span>
            </dd>
          </div>
        )
      })}
    </dl>
  )
}
