import type { Day, Habit, State } from '@wellbeing/api/types'
import { Check, Settings2, X } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { kindOf, typesOf } from './activity'
import { Badge } from './Badge'
import { CheckIn } from './CheckIn'
import { DayMark, listNames } from './DayMark'
import { addDays, formatDate, lastDays } from './dates'
import { describeDay, hasRating } from './describe'
import { Ratings } from './Ratings'
import { feelOf } from './shape'
import { usual } from './insights'
import { MEASURES, MINUTES, type Measure } from './measures'
import { Sheet } from './Sheet'
import { DayShape } from './DayShape'
import { emptyDay, type Store } from './store'
import { WorkoutList } from './Workouts'

interface Props {
  store: Store
  state: State
  date: string
  today: string
  onDate: (date: string) => void
  onSettings: () => void
}

type Panel = 'checkin' | 'habits' | null

export function Today({ store, state, date, today, onDate, onSettings }: Props) {
  const [panel, setPanel] = useState<Panel>(null)
  const byDate = new Map(state.days.map((d) => [d.date, d]))
  const day = byDate.get(date) ?? emptyDay(date)
  const rated = hasRating(day)
  const workouts = state.workouts.filter((w) => w.date === date).reverse()
  const isToday = date === today
  const title = isToday ? 'Today' : date === addDays(today, -1) ? 'Yesterday' : formatDate(date, { weekday: 'long' })
  const after = addDays(date, 3)
  const week = lastDays(date > addDays(today, -7) || after > today ? today : after, 7)
  const close = () => setPanel(null)

  return (
    <div className="today">
      <header className="view-header">
        <div>
          <h1>{title}</h1>
          <p className="secondary">{formatDate(date, { day: 'numeric', month: 'long', ...(isToday ? { weekday: 'long' } : { year: 'numeric' }) })}</p>
        </div>
        <button className="icon settings-button" aria-label="Settings" onClick={onSettings}>
          <Settings2 aria-hidden />
        </button>
      </header>

      <nav className="week" aria-label="Days">
        {week.map((d) => {
          const entry = byDate.get(d)
          const moves = state.workouts.filter((w) => w.date === d)
          return (
            <button
              key={d}
              aria-current={d === date ? 'date' : undefined}
              aria-label={`${formatDate(d, { weekday: 'long', day: 'numeric', month: 'long' })}. ${entry && hasRating(entry) ? describeDay(entry) : 'No check-in'}${moves.length ? `. ${listNames(typesOf(moves).map((t) => kindOf(t).name))}` : ''}`}
              onClick={() => onDate(d)}
            >
              <span aria-hidden>{formatDate(d, { weekday: 'short' }).slice(0, 3)}</span>
              <DayMark level={entry?.mood ?? null} workouts={moves} size={40} />
            </button>
          )
        })}
      </nav>

      <section className="hero" aria-label="Check-in">
        <button className="hero-shape" aria-label={rated ? 'Edit check-in' : 'Start check-in'} onClick={() => setPanel('checkin')}>
          <DayShape feel={feelOf(day)} size={264} live paused={panel === 'checkin'} />
        </button>
        <p className="hero-line">{rated ? describeDay(day) : isToday ? 'How is your day?' : 'How was it?'}</p>
        {rated && <Ratings day={day} />}
        <button className={rated ? 'soft' : 'primary'} onClick={() => setPanel('checkin')}>
          {rated ? 'Edit check-in' : 'Start check-in'}
        </button>
      </section>

      <div className="cards">
        <div className="tiles">
          {MEASURES.filter((m) => MINUTES.includes(m) || state.days.some((d) => m.get(d) !== null)).map((m) => (
            <Tile key={m.type} measure={m} days={state.days} day={day} />
          ))}
        </div>
        {workouts.length > 0 && (
          <section className="card" aria-labelledby="workouts-title">
            <h2 id="workouts-title">Workouts</h2>
            <WorkoutList workouts={workouts} />
          </section>
        )}
        <HabitCard store={store} state={state} date={date} onEdit={() => setPanel('habits')} />
        <section className="card note">
          <label htmlFor="note">Note</label>
          <textarea
            id="note"
            rows={3}
            maxLength={10_000}
            placeholder="Anything to remember?"
            value={day.note}
            onChange={(e) => store.editDay(date, { note: e.target.value })}
          />
        </section>
      </div>

      <Sheet title="Check-in" open={panel === 'checkin'} onClose={close} full>
        {panel === 'checkin' && <CheckIn day={day} store={store} onClose={close} />}
      </Sheet>
      <Sheet title="Your habits" open={panel === 'habits'} onClose={close}>
        {panel === 'habits' && <HabitEditor store={store} habits={state.habits.filter((h) => !h.archived)} />}
      </Sheet>
    </div>
  )
}

/** One value from Apple Health with its last seven days. The dashed line is what is usual. Opens the chart. */
function Tile({ measure, days, day }: { measure: Measure; days: Day[]; day: Day }) {
  const { label, get, format, Icon, colour, fromZero } = measure
  const value = get(day)
  const normal = usual(days, day.date, addDays(day.date, -30), get)
  const byDate = new Map(days.map((d) => [d.date, get(d)]))
  const week = lastDays(day.date, 7).map((date) => byDate.get(date) ?? null)
  const known = [...week, normal].filter((v) => v !== null)
  const [low, high] = [fromZero ? 0 : Math.min(...known) * 0.9, Math.max(...known)]
  const share = (v: number) => (high > low ? ((v - low) / (high - low)) * 100 : 50)
  return (
    <a className="card tile" href={`#trends/${measure.type}`} aria-label={`${label}: ${value === null ? 'no data' : format(value)}${value !== null && normal !== null ? `, ${compareWithUsual(value, normal)}` : ''}`} style={{ color: colour }}>
      <span className="tile-label">
        <Badge Icon={Icon} colour={colour} size={26} />
        {label}
      </span>
      <span className="tile-value">{value === null ? '–' : <Figure text={format(value)} />}</span>
      <span className="spark">
        {week.map((v, i) => (
          <span key={i} style={{ height: v === null ? 0 : `${Math.max(5, share(v))}%` }} />
        ))}
        {normal !== null && <i style={{ bottom: `${share(normal)}%` }} />}
      </span>
    </a>
  )
}

function compareWithUsual(value: number, normal: number) {
  if (Math.abs(value - normal) < normal * 0.1) return 'as usual'
  return value > normal ? 'above usual' : 'below usual'
}

/** Large numbers with small units. */
function Figure({ text }: { text: string }) {
  return text.split(/([a-z]+)/).map((part, i) => (/[a-z]/.test(part) ? <small key={i}>{part}</small> : part))
}

function HabitCard({ store, state, date, onEdit }: { store: Store; state: State; date: string; onEdit: () => void }) {
  const habits = state.habits.filter((h) => !h.archived)
  const week = lastDays(date, 7)
  return (
    <section className="card" aria-labelledby="habits-title">
      <header className="card-header">
        <h2 id="habits-title">Habits</h2>
        <button className="quiet" onClick={onEdit}>
          {habits.length ? 'Edit' : 'Add a habit'}
        </button>
      </header>
      {habits.length ? (
        <ul className="habits">
          {habits.map((h) => {
            const done = new Set(state.marks.filter((m) => m.habitId === h.id).map((m) => m.date))
            const count = week.filter((d) => done.has(d)).length
            return (
              <li key={h.id}>
                <label className="habit">
                  <input type="checkbox" checked={done.has(date)} onChange={(e) => store.markHabit(h.id, date, e.target.checked)} />
                  <span className="box" aria-hidden>
                    <Check strokeWidth={3} />
                  </span>
                  <span className="habit-name">{h.name}</span>
                  <span className="dots" role="img" aria-label={`${count} of the last 7 days`} title={`${count} of the last 7 days`}>
                    {week.map((d) => (
                      <span key={d} className={done.has(d) ? 'on' : ''} />
                    ))}
                  </span>
                </label>
              </li>
            )
          })}
        </ul>
      ) : (
        <p className="secondary">Small things, done often.</p>
      )}
    </section>
  )
}

function HabitEditor({ store, habits }: { store: Store; habits: Habit[] }) {
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const [removed, setRemoved] = useState<Habit | null>(null)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (pending) return
    if (!name.trim()) return setError('Enter a name for the habit.')
    setPending(true)
    try {
      await store.addHabit(name)
      setName('')
    } catch {
      setError('The habit was not added. Check your connection and try again.')
    } finally {
      setPending(false)
    }
  }
  return (
    <div className="habit-editor">
      {habits.length > 0 && (
        <ul className="habits">
          {habits.map((h) => (
            <li key={h.id}>
              <span className="habit-name">{h.name}</span>
              <button
                className="icon"
                aria-label={`Remove ${h.name}`}
                onClick={() => {
                  store.archiveHabit(h.id, true)
                  setRemoved(h)
                }}
              >
                <X aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      <form className="stack" onSubmit={submit}>
        <label htmlFor="new-habit">New habit</label>
        <div className="add-habit">
          <input
            id="new-habit"
            value={name}
            maxLength={80}
            placeholder="Stretch for 5 minutes"
            autoComplete="off"
            aria-invalid={!!error}
            aria-describedby="new-habit-hint"
            onChange={(e) => {
              setName(e.target.value)
              setError('')
            }}
          />
          <button className="primary">{pending ? 'Adding…' : 'Add'}</button>
        </div>
        <p id="new-habit-hint" className={error ? 'error' : 'hint'}>
          {error || 'If you remove a habit, its history stays.'}
        </p>
      </form>
      {removed && (
        <Toast
          key={removed.id}
          message={`Removed “${removed.name}”`}
          onUndo={() => {
            store.archiveHabit(removed.id, false)
            setRemoved(null)
          }}
          onClose={() => setRemoved(null)}
        />
      )}
    </div>
  )
}

function Toast({ message, onUndo, onClose }: { message: string; onUndo: () => void; onClose: () => void }) {
  const [paused, setPaused] = useState(false)
  const [hidden, setHidden] = useState(document.hidden)
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    const update = () => setHidden(document.hidden)
    document.addEventListener('visibilitychange', update)
    return () => document.removeEventListener('visibilitychange', update)
  }, [])
  useEffect(() => {
    if (paused || hidden) return
    const id = setTimeout(() => close.current(), 5000)
    return () => clearTimeout(id)
  }, [paused, hidden])
  return (
    <div
      className="toast"
      role="status"
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <span>{message}</span>
      <button className="quiet" onClick={onUndo}>
        Undo
      </button>
    </div>
  )
}

