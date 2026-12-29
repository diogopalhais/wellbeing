import type { State, Workout } from '@wellbeing/api/types'
import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { kindOf, summarise, typesOf } from './activity'
import { Badge, SportBadge } from './Badge'
import { addDays, addMonths, formatDate, monthGrid } from './dates'
import { DayMark, listNames } from './DayMark'
import { DayShape } from './DayShape'
import { describeDay, hasRating, levelOf, QUESTIONS, scaleOf } from './describe'
import { formatMinutes } from './duration'
import { MINUTES } from './measures'
import { Ratings } from './Ratings'
import { levelFeel } from './shape'

/** The calendar shows one answer at a time, because a shape with all four is too small to read here, and always the workouts. */
export function History({ state, today, onDate }: { state: State; today: string; onDate: (date: string) => void }) {
  const [month, setMonth] = useState(today.slice(0, 7))
  const [measure, setMeasure] = useState(QUESTIONS[0])
  const [picked, setPicked] = useState<string | null>(null)
  /** A level from 1 to 5, or a type of workout. The calendar then shows only these days clearly. */
  const [focus, setFocus] = useState<number | string | null>(null)

  const preview = useRef<HTMLElement>(null)
  // On a phone the card can sit behind the tab bar, so bring it into view after a tap on a day.
  useEffect(() => {
    if (!picked) return
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    preview.current?.scrollIntoView({ block: 'nearest', behavior: still ? 'auto' : 'smooth' })
  }, [picked])

  const workoutsOn = useMemo(() => {
    const groups = new Map<string, Workout[]>()
    for (const w of state.workouts) groups.set(w.date, [w, ...(groups.get(w.date) ?? [])])
    return (date: string) => groups.get(date) ?? []
  }, [state.workouts])
  const byDate = new Map(state.days.map((d) => [d.date, d]))
  const days = state.days.filter((d) => d.date.startsWith(month)).sort((a, b) => b.date.localeCompare(a.date))
  const entries = days.filter((d) => d.note.trim())
  const sports = summarise(state.workouts.filter((w) => w.date.startsWith(month))).types.sort((a, b) => b.count - a.count)
  const levelAt = (date: string) => {
    const value = byDate.get(date)?.[measure.key] ?? null
    return value === null ? null : levelOf(measure.key, value)
  }
  const levels = days.map((d) => levelAt(d.date))
  const isFaded = (date: string) => focus !== null && (typeof focus === 'number' ? levelAt(date) !== focus : !workoutsOn(date).some((w) => w.type === focus))
  const latest = [days.find(hasRating)?.date, state.workouts.find((w) => w.date.startsWith(month))?.date].filter((d) => d !== undefined).sort().at(-1)
  const selected = picked?.startsWith(month) ? picked : latest
  const selectedDay = selected ? byDate.get(selected) : undefined
  const toggle = (next: number | string) => setFocus(focus === next ? null : next)
  const showMonth = (count: number) => {
    setMonth(addMonths(month, count))
    setFocus(null)
  }

  return (
    <div className="history">
      <header className="view-header">
        <div>
          <h1>{formatDate(`${month}-01`, { month: 'long' })}</h1>
          <p className="secondary">{month.slice(0, 4)}</p>
        </div>
        <div className="row">
          <button className="icon" aria-label="Previous month" onClick={() => showMonth(-1)}>
            <ChevronLeft aria-hidden />
          </button>
          <button className="icon" aria-label="Next month" disabled={month >= today.slice(0, 7)} onClick={() => showMonth(1)}>
            <ChevronRight aria-hidden />
          </button>
        </div>
      </header>

      <div className="history-grid">
        <div>
          <div className="segments measures" role="group" aria-label="Show in the calendar">
            {QUESTIONS.map((q) => (
              <button
                key={q.key}
                aria-pressed={q === measure}
                onClick={() => {
                  setMeasure(q)
                  if (typeof focus === 'number') setFocus(null)
                }}
              >
                {q.key === 'sleepQuality' ? 'Sleep' : q.label}
              </button>
            ))}
          </div>

          <div className="filters">
            <ul className="scale" aria-label={`Highlight days by ${measure.label.toLowerCase()}`}>
              {scaleOf(measure).map((word, i) => {
                const total = levels.filter((l) => l === i + 1).length
                return (
                  <li key={word}>
                    <button aria-pressed={focus === i + 1} aria-label={`${word}: ${total === 1 ? '1 day' : `${total} days`}`} onClick={() => toggle(i + 1)}>
                      <DayShape feel={levelFeel(i + 1)} size={40} />
                      <span>{word}</span>
                      {total > 0 && <span className="count">{total}</span>}
                    </button>
                  </li>
                )
              })}
            </ul>
            {sports.length > 0 && (
              <ul className="sports" aria-label="Highlight days by workout">
                {sports.map((s) => (
                  <li key={s.type}>
                    <button aria-pressed={focus === s.type} aria-label={`${kindOf(s.type).name}: ${s.count}`} onClick={() => toggle(s.type)}>
                      <SportBadge type={s.type} size={28} />
                      {focus === s.type && <span>{kindOf(s.type).name}</span>}
                      <span className="count">{s.count}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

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
              const workouts = workoutsOn(date)
              const label = [
                `${formatDate(date, { day: 'numeric', month: 'long' })}.`,
                workouts.length ? `${listNames(typesOf(workouts).map((t) => kindOf(t).name))}.` : '',
                `${measure.label}: ${level ? scaleOf(measure)[level - 1] : 'no answer'}`,
              ]
              return (
                <button
                  key={date}
                  disabled={date > today}
                  className={isFaded(date) ? 'faded' : undefined}
                  aria-pressed={date === selected}
                  aria-label={label.filter(Boolean).join(' ')}
                  onClick={() => setPicked(date)}
                >
                  <DayMark level={level} workouts={workouts} size={44} />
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
              <header className="card-header">
                <h2>{formatDate(selected, { weekday: 'long', day: 'numeric', month: 'long' })}</h2>
                <button className="icon" aria-label="Open this day" onClick={() => onDate(selected)}>
                  <ArrowRight aria-hidden />
                </button>
              </header>
              {selectedDay && hasRating(selectedDay) && (
                <>
                  <p className="secondary">{describeDay(selectedDay)}</p>
                  <Ratings day={selectedDay} />
                </>
              )}
              <ul className="day-facts">
                {workoutsOn(selected).map((w) => (
                  <li key={w.id}>
                    <a href={`#workout/${w.id}`}>
                      <SportBadge type={w.type} size={24} />
                      <span className="visually-hidden">{kindOf(w.type).name}</span>
                      {formatMinutes(w.minutes)}
                    </a>
                  </li>
                ))}
                {selectedDay?.sleepMinutes != null && (
                  <li>
                    <SleepFact minutes={selectedDay.sleepMinutes} />
                  </li>
                )}
              </ul>
            </section>
          )}
          {entries.length > 0 && (
            <section aria-labelledby="notes-title" className="notes">
              <h2 id="notes-title">Notes</h2>
              <ul>
                {entries.map((d) => (
                  <li key={d.date}>
                    <button className="card entry" onClick={() => onDate(d.date)}>
                      <span className="hint">{formatDate(d.date, { weekday: 'short', day: 'numeric' })}</span>
                      <span className="entry-note">{d.note}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
    </div>
  )
}

function SleepFact({ minutes }: { minutes: number }) {
  const [{ Icon, colour, label }] = MINUTES
  return (
    <span className="day-fact">
      <Badge Icon={Icon} colour={colour} size={24} />
      <span className="visually-hidden">{label}</span>
      {formatMinutes(minutes)}
    </span>
  )
}
