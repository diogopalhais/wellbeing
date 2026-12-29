import type { Day, Habit, State } from '@wellbeing/api/types'
import { Check, Dumbbell, Moon, Settings2, X } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { CheckIn } from './CheckIn'
import { addDays, formatDate, lastDays } from './dates'
import { describeDay, hasRating } from './describe'
import { Ratings } from './Ratings'
import { feelOf, levelFeel } from './shape'
import { formatMinutes } from './duration'
import { usual } from './insights'
import { BODY } from './measures'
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
          const mood = entry?.mood ?? null
          return (
            <button
              key={d}
              aria-current={d === date ? 'date' : undefined}
              aria-label={`${formatDate(d, { weekday: 'long', day: 'numeric', month: 'long' })}. ${entry && hasRating(entry) ? describeDay(entry) : 'No check-in'}`}
              onClick={() => onDate(d)}
            >
              <span aria-hidden>{formatDate(d, { weekday: 'short' }).slice(0, 3)}</span>
              {mood !== null ? <DayShape feel={levelFeel(mood)} size={36} /> : <span className="no-shape" aria-hidden />}
            </button>
          )
        })}
      </nav>

      <section className="hero" aria-label="Check-in">
        <button className="hero-shape" aria-label={rated ? 'Edit check-in' : 'Start check-in'} onClick={() => setPanel('checkin')}>
          <DayShape feel={feelOf(day)} size={264} live paused={panel === 'checkin'} />
        </button>
        <p className="hero-line">{rated ? describeDay(day) : isToday ? 'How is your day?' : 'No check-in for this day'}</p>
        {rated && <Ratings day={day} />}
        <button className={rated ? 'soft' : 'primary'} onClick={() => setPanel('checkin')}>
          {rated ? 'Edit check-in' : 'Start check-in'}
        </button>
      </section>

      <div className="cards">
        <div className="tiles">
          <Tile
            icon={<Moon aria-hidden />}
            label="Sleep"
            href="#health"
            minutes={day.sleepMinutes}
            normal={usual(state.days, date, addDays(date, -30), (d) => d.sleepMinutes)}
          />
          <Tile
            icon={<Dumbbell aria-hidden />}
            label="Exercise"
            href={state.workouts.length ? '#workouts' : '#health'}
            minutes={day.exerciseMinutes}
            normal={usual(state.days, date, addDays(date, -30), (d) => d.exerciseMinutes)}
          />
        </div>
        {workouts.length > 0 && (
          <section className="card" aria-labelledby="workouts-title">
            <h2 id="workouts-title">Workouts</h2>
            <WorkoutList workouts={workouts} />
          </section>
        )}
        <BodyCard days={state.days} day={day} />
        <HabitCard store={store} state={state} date={date} onEdit={() => setPanel('habits')} />
        <section className="card note">
          <label htmlFor="note">Note</label>
          <textarea
            id="note"
            rows={3}
            maxLength={10_000}
            placeholder="Write something about the day"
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

interface TileProps {
  icon: ReactNode
  label: string
  href: string
  minutes: number | null
  normal: number | null
}

/** Opens a page with more detail, because the value cannot be changed here. */
function Tile({ icon, label, href, minutes, normal }: TileProps) {
  let hint = 'No data from Apple Health'
  if (minutes !== null) {
    const difference = normal === null ? null : Math.round(minutes - normal)
    if (difference === null) hint = 'Recorded'
    else if (Math.abs(difference) < 10) hint = 'As usual'
    else hint = `${formatMinutes(Math.abs(difference))} ${difference > 0 ? 'above' : 'below'} usual`
  }
  return (
    <a className="card tile" href={href}>
      <span className="tile-label">
        {icon}
        {label}
      </span>
      <span className="tile-value">{minutes === null ? '–' : <Figure minutes={minutes} />}</span>
      <span className="hint">{hint}</span>
    </a>
  )
}

/** Values from Apple Health that need no action. A day without any has no card. */
function BodyCard({ days, day }: { days: Day[]; day: Day }) {
  if (BODY.every((m) => m.get(day) === null)) return null
  return (
    <section className="card body" aria-labelledby="body-title">
      <header className="card-header">
        <h2 id="body-title">Body</h2>
        <a className="quiet" href="#health">
          Details
        </a>
      </header>
      <dl>
        {BODY.map((m) => {
          const value = m.get(day)
          const normal = usual(days, day.date, addDays(day.date, -30), m.get)
          return (
            <div key={m.type}>
              <dt>{m.label}</dt>
              <dd>{value === null ? '–' : m.format(value)}</dd>
              <dd className="hint">{value !== null && normal !== null && compareWithUsual(value, normal)}</dd>
            </div>
          )
        })}
      </dl>
    </section>
  )
}

function compareWithUsual(value: number, normal: number) {
  if (Math.abs(value - normal) < normal * 0.1) return 'As usual'
  return value > normal ? 'Above usual' : 'Below usual'
}

/** A duration with large numbers and small units. */
function Figure({ minutes }: { minutes: number }) {
  return formatMinutes(minutes)
    .split(/([a-z]+)/)
    .map((part, i) => (/[a-z]/.test(part) ? <small key={i}>{part}</small> : part))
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
        <p className="secondary">Small things that you want to do often. They appear here each day.</p>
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

