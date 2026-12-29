import type { State } from '@wellbeing/api/types'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { addDays, addMonths, formatDate, monthGrid } from './dates'
import { describeDay, hasRating, levelOf, QUESTIONS, scaleOf } from './describe'
import { Ratings } from './Ratings'
import { levelFeel } from './shape'
import { DayShape } from './DayShape'

/** The calendar shows one measure at a time. A shape with all four at once is too small to read here. */
export function History({ state, today, onDate }: { state: State; today: string; onDate: (date: string) => void }) {
  const [month, setMonth] = useState(today.slice(0, 7))
  const [measure, setMeasure] = useState(QUESTIONS[0])
  const [picked, setPicked] = useState<string | null>(null)

  const preview = useRef<HTMLElement>(null)
  // On a phone the card can sit behind the tab bar, so bring it into view after a tap on a day.
  useEffect(() => {
    if (!picked) return
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    preview.current?.scrollIntoView({ block: 'nearest', behavior: still ? 'auto' : 'smooth' })
  }, [picked])

  const byDate = new Map(state.days.map((d) => [d.date, d]))
  const days = state.days.filter((d) => d.date.startsWith(month)).sort((a, b) => b.date.localeCompare(a.date))
  const entries = days.filter((d) => d.note.trim())
  const count = days.filter(hasRating).length
  const levelAt = (date: string) => {
    const value = byDate.get(date)?.[measure.key] ?? null
    return value === null ? null : levelOf(measure.key, value)
  }
  const levels = days.map((d) => levelAt(d.date))
  const selected = picked?.startsWith(month) ? picked : days.find(hasRating)?.date
  const selectedDay = selected ? byDate.get(selected) : undefined

  return (
    <div className="history">
      <header className="view-header">
        <div>
          <h1>{formatDate(`${month}-01`, { month: 'long' })}</h1>
          <p className="secondary">
            {month.slice(0, 4)} · {count === 1 ? '1 check-in' : `${count} check-ins`}
          </p>
        </div>
        <div className="row">
          <button className="icon" aria-label="Previous month" onClick={() => setMonth(addMonths(month, -1))}>
            <ChevronLeft aria-hidden />
          </button>
          <button className="icon" aria-label="Next month" disabled={month >= today.slice(0, 7)} onClick={() => setMonth(addMonths(month, 1))}>
            <ChevronRight aria-hidden />
          </button>
        </div>
      </header>

      <div className="history-grid">
        <div>
          <div className="segments measures" role="group" aria-label="Show in the calendar">
            {QUESTIONS.map((q) => (
              <button key={q.key} aria-pressed={q === measure} onClick={() => setMeasure(q)}>
                {q.key === 'sleepQuality' ? 'Sleep' : q.label}
              </button>
            ))}
          </div>

          <ul className="scale" aria-label={`${measure.label} this month`}>
            {scaleOf(measure).map((word, i) => {
              const total = levels.filter((l) => l === i + 1).length
              return (
                <li key={word}>
                  <DayShape feel={levelFeel(i + 1)} size={40} />
                  <span>{word}</span>
                  <span className="hint">{total === 1 ? '1 day' : `${total} days`}</span>
                </li>
              )
            })}
          </ul>

          <div className="calendar weekdays" aria-hidden>
            {/* 5 January 2026 is a Monday. */}
            {Array.from({ length: 7 }, (_, i) => (
              <span key={i}>{formatDate(addDays('2026-01-05', i), { weekday: 'short' }).slice(0, 3)}</span>
            ))}
          </div>
          <div className="calendar">
            {monthGrid(month).map((date, i) => {
              if (!date) return <span key={`empty-${i}`} />
              const level = levelAt(date)
              return (
                <button
                  key={date}
                  disabled={date > today}
                  aria-pressed={date === selected}
                  aria-label={`${formatDate(date, { day: 'numeric', month: 'long' })}. ${measure.label}: ${level ? scaleOf(measure)[level - 1] : 'no answer'}`}
                  onClick={() => setPicked(date)}
                >
                  {level ? <DayShape feel={levelFeel(level)} size={44} /> : <span className="no-shape" aria-hidden />}
                  <span className={date === today ? 'is-today' : ''} aria-hidden>
                    {Number(date.slice(8))}
                  </span>
                </button>
              )
            })}
          </div>
        </div>

        <div>
          {selected && (
            <section ref={preview} className="card preview" aria-live="polite">
              <p className="hint">{formatDate(selected, { weekday: 'long', day: 'numeric', month: 'long' })}</p>
              <h2>{selectedDay && hasRating(selectedDay) ? describeDay(selectedDay) : 'No check-in for this day'}</h2>
              {selectedDay && hasRating(selectedDay) && <Ratings day={selectedDay} />}
              <button className="soft wide" onClick={() => onDate(selected)}>
                Open this day
              </button>
            </section>
          )}
          <section aria-labelledby="notes-title" className="notes">
            <h2 id="notes-title">Notes</h2>
            {entries.length ? (
              <ul>
                {entries.map((d) => (
                  <li key={d.date}>
                    <button className="card entry" onClick={() => onDate(d.date)}>
                      <span className="hint">{formatDate(d.date, { weekday: 'long', day: 'numeric', month: 'long' })}</span>
                      <span className="entry-note">{d.note}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="secondary">The notes that you write this month appear here.</p>
            )}
          </section>
        </div>
      </div>
    </div>
  )
}
