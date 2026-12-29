import type { State, Workout } from '@wellbeing/api/types'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { addDays, formatDate } from './dates'
import { formatMinutes } from './duration'
import { MOOD_COLOURS } from './shape'
import type { Store } from './store'
import { formatDistance, kindOf, routePath, speedOf, summarise, weekOf } from './activity'

const WEEKS = 12
const PAGE = 30
const shortDay = (date: string) => formatDate(date, { day: 'numeric', month: 'short' })

export function Workouts({ state, today }: { state: State; today: string }) {
  const thisWeek = weekOf(today)
  const [week, setWeek] = useState(thisWeek)
  const [type, setType] = useState('')
  const [shown, setShown] = useState(PAGE)
  const types = useMemo(() => summarise(state.workouts).types, [state.workouts])
  const list = type ? state.workouts.filter((w) => w.type === type) : state.workouts

  if (!state.workouts.length) {
    return (
      <div className="workouts">
        <h1>Workouts</h1>
        <p className="secondary">Your workouts appear here after you import them. In the Health app, tap your picture, then Export All Health Data.</p>
      </div>
    )
  }
  return (
    <div className="workouts">
      <h1>Workouts</h1>
      <Week workouts={state.workouts} week={week} thisWeek={thisWeek} onWeek={setWeek} />
      <section className="card" aria-labelledby="all-title">
        <header className="card-header">
          <h2 id="all-title">All workouts</h2>
          <select
            aria-label="Type of workout"
            value={type}
            onChange={(e) => {
              setType(e.target.value)
              setShown(PAGE)
            }}
          >
            <option value="">All types</option>
            {types.map((t) => (
              <option key={t.type} value={t.type}>
                {kindOf(t.type).name} ({t.count})
              </option>
            ))}
          </select>
        </header>
        <WorkoutList workouts={list.slice(0, shown)} withDate />
        {list.length > shown && (
          <button className="soft wide" onClick={() => setShown(shown + PAGE)}>
            Show more
          </button>
        )}
      </section>
    </div>
  )
}

interface WeekProps {
  workouts: Workout[]
  week: string
  thisWeek: string
  onWeek: (week: string) => void
}

/** The weekly summary. The bars show the time of each week, and select it. */
function Week({ workouts, week, thisWeek, onWeek }: WeekProps) {
  const weeks = Array.from({ length: WEEKS }, (_, i) => addDays(thisWeek, (i - WEEKS + 1) * 7))
  const summaries = useMemo(() => {
    const groups = new Map<string, Workout[]>()
    for (const w of workouts) groups.set(weekOf(w.date), [...(groups.get(weekOf(w.date)) ?? []), w])
    return (start: string) => summarise(groups.get(start) ?? [])
  }, [workouts])
  const current = summaries(week)
  const before = summaries(addDays(week, -7))
  const longest = Math.max(1, ...weeks.map((w) => summaries(w).minutes))
  const title = week === thisWeek ? 'This week' : week === addDays(thisWeek, -7) ? 'Last week' : `${shortDay(week)} – ${shortDay(addDays(week, 6))}`
  const difference = Math.round(current.minutes - before.minutes)
  const [main] = current.types

  return (
    <section className="card week-summary" aria-labelledby="week-title">
      <h2 id="week-title">{title}</h2>
      <div aria-live="polite">
        <p className="week-total">{current.count ? formatMinutes(current.minutes) : 'No workouts'}</p>
        <p className="secondary">
          {current.count > 0 && `${current.count === 1 ? '1 workout' : `${current.count} workouts`}${current.types.length > 1 ? `, mostly ${kindOf(main.type).activity}` : ''}. `}
          {Math.abs(difference) < 10 ? 'About the same time as the week before.' : `${formatMinutes(Math.abs(difference))} ${difference > 0 ? 'more' : 'less'} than ${week === thisWeek ? 'last week' : 'the week before'}.`}
        </p>
      </div>
      <div className="week-bars" role="group" aria-label="Week">
        {weeks.map((w) => {
          const s = summaries(w)
          return (
            <button key={w} aria-pressed={w === week} aria-label={`Week from ${formatDate(w, { day: 'numeric', month: 'long' })}: ${s.count ? formatMinutes(s.minutes) : 'no workouts'}`} onClick={() => onWeek(w)}>
              <span style={{ height: `${(s.minutes / longest) * 100}%` }} />
            </button>
          )
        })}
      </div>
      <div className="x-axis" aria-hidden>
        <span>{shortDay(weeks[0])}</span>
        <span>This week</span>
      </div>
      {current.count > 0 && (
        <ul className="week-types">
          {current.types.map((t) => {
            const { name, Icon } = kindOf(t.type)
            return (
              <li key={t.type}>
                <Icon aria-hidden />
                <span>
                  {name}
                  {t.count > 1 && <span className="hint"> × {t.count}</span>}
                </span>
                <span className="hint">{t.km > 0 && formatDistance(t.km)}</span>
                <span>{formatMinutes(t.minutes)}</span>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

export function WorkoutList({ workouts, withDate }: { workouts: Workout[]; withDate?: boolean }) {
  return (
    <ul className="workout-list">
      {workouts.map((w) => {
        const { name, Icon } = kindOf(w.type)
        return (
          <li key={w.id}>
            <a href={`#workout/${w.id}`}>
              <Icon aria-hidden />
              <span>
                {name}
                <span className="hint">{withDate ? formatDate(w.date, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) : w.time}</span>
              </span>
              <span>
                {formatMinutes(w.minutes)}
                <span className="hint">{w.distanceKm ? formatDistance(w.distanceKm) : w.averageHeartRate && `${w.averageHeartRate}\u00a0bpm`}</span>
              </span>
              <ChevronRight aria-hidden />
            </a>
          </li>
        )
      })}
    </ul>
  )
}

export function WorkoutPage({ store, state, id }: { store: Store; state: State; id: string }) {
  const workout = state.workouts.find((w) => w.id === id)
  if (!workout) {
    return (
      <div className="workouts">
        <h1>Workout not found</h1>
        <a className="quiet" href="#workouts">
          See all workouts
        </a>
      </div>
    )
  }
  const { name } = kindOf(workout.type)
  const mood = state.days.find((d) => d.date === workout.date)?.mood ?? null
  const facts = [
    ['Time', formatMinutes(workout.minutes)],
    ['Distance', workout.distanceKm && formatDistance(workout.distanceKm)],
    [speedOf(workout)?.label, speedOf(workout)?.value],
    ['Average heart rate', workout.averageHeartRate && `${workout.averageHeartRate}\u00a0bpm`],
    ['Highest heart rate', workout.maxHeartRate && `${workout.maxHeartRate}\u00a0bpm`],
    ['Active calories', workout.calories && `${new Intl.NumberFormat().format(workout.calories)}\u00a0kcal`],
    ['Climb', workout.climbM && `${workout.climbM}\u00a0m`],
  ].filter((f): f is [string, string] => Boolean(f[0] && f[1]))

  return (
    <div className="workouts">
      <header className="view-header">
        <div>
          <h1>{name}</h1>
          <p className="secondary">
            {formatDate(workout.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}, {workout.time}
            {workout.indoor && ' · Indoor'}
          </p>
        </div>
        <a className="icon" href="#workouts" aria-label="Back to workouts">
          <ChevronLeft aria-hidden />
        </a>
      </header>
      {workout.hasRoute && <Route key={id} store={store} id={id} name={name} mood={mood} />}
      <section className="card facts" aria-label="Figures">
        <dl>
          {facts.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </section>
      {workout.zones && <Zones zones={workout.zones} />}
      <a className="quiet" href={`#day/${workout.date}`}>
        See this day
      </a>
    </div>
  )
}

const BOX = { width: 640, height: 480 }

/** The route as a line, without a street map, so no map company receives the location. */
function Route({ store, id, name, mood }: { store: Store; id: string; name: string; mood: number | null }) {
  const { workoutRoute } = store
  const [route, setRoute] = useState<[number, number][] | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let active = true
    workoutRoute(id).then(
      (r) => active && setRoute(r),
      () => active && setFailed(true),
    )
    return () => {
      active = false
    }
  }, [workoutRoute, id])
  const line = useMemo(() => (route && route.length > 1 ? routePath(route, BOX.width, BOX.height, 48) : null), [route])

  // On a loop the two marks would cover each other, so it gets one.
  const isLoop = line !== null && Math.hypot(line.end[0] - line.start[0], line.end[1] - line.start[1]) < 24
  const marks = isLoop ? 'The dot is the start and the end.' : 'The ring is the start, the dot is the end.'

  return (
    <figure className="card route" style={mood === null ? undefined : { color: MOOD_COLOURS[mood - 1] }}>
      <svg viewBox={`0 0 ${BOX.width} ${BOX.height}`} role="img" aria-label={`Route of the ${name.toLowerCase()}, north at the top`}>
        {line && (
          <>
            <path d={line.d} pathLength={1} />
            {!isLoop && <circle className="route-start" cx={line.start[0]} cy={line.start[1]} r={9} />}
            <circle className="route-end" cx={line.end[0]} cy={line.end[1]} r={9} />
          </>
        )}
      </svg>
      <figcaption className="hint">
        {failed ? 'The route did not load. Open this page again to try once more.' : `${marks}${mood === null ? '' : ' The colour is your mood that day.'}`}
      </figcaption>
    </figure>
  )
}

const ZONES = ['Easy', 'Light', 'Moderate', 'Hard', 'Very hard']

function Zones({ zones }: { zones: number[] }) {
  const longest = Math.max(1, ...zones)
  return (
    <section className="card zones" aria-labelledby="zones-title">
      <h2 id="zones-title">Heart rate zones</h2>
      <ul>
        {zones.map((minutes, i) => (
          <li key={i}>
            <span>{zones.length === ZONES.length ? ZONES[i] : `Zone ${i + 1}`}</span>
            <span className="meter" aria-hidden>
              <span style={{ width: `${(minutes / longest) * 100}%` }} />
            </span>
            <span>{formatMinutes(minutes)}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}
