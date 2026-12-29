import type { State, Workout } from '@wellbeing/api/types'
import { ChevronLeft, Flame, Gauge, Heart, HeartPulse, Mountain, Route as RouteIcon, Timer, type LucideIcon } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { Badge, SportBadge } from './Badge'
import { addDays, formatDate } from './dates'
import { formatMinutes } from './duration'
import type { Store } from './store'
import { formatDistance, kindOf, routePath, speedOf, summarise, weekOf } from './activity'
import { WorkoutPile } from './WorkoutPile'

const WEEKS = 12
const PAGE = 20
const shortDay = (date: string) => formatDate(date, { day: 'numeric', month: 'short' })

export function Workouts({ state, today }: { state: State; today: string }) {
  const thisWeek = weekOf(today)
  const [week, setWeek] = useState<string | null>(null)
  const [type, setType] = useState<string | null>(null)
  const [shown, setShown] = useState(PAGE)
  const types = useMemo(() => summarise(state.workouts).types.sort((a, b) => b.count - a.count), [state.workouts])
  const list = useMemo(
    () => state.workouts.filter((w) => (!type || w.type === type) && (!week || weekOf(w.date) === week)),
    [state.workouts, type, week],
  )
  const first = addDays(thisWeek, (1 - WEEKS) * 7)
  const piled = useMemo(() => list.filter((w) => w.date >= first), [list, first])

  if (!state.workouts.length) {
    return (
      <div className="workouts">
        <h1>Workouts</h1>
        <p className="secondary">No workouts yet.</p>
        <a className="soft wide" href="#health">
          Connect Apple Health
        </a>
      </div>
    )
  }
  return (
    <div className="workouts">
      <h1>Workouts</h1>
      <ul className="sports" aria-label="Type of workout">
        {types.map((t) => (
          <li key={t.type}>
            <button
              aria-pressed={type === t.type}
              aria-label={kindOf(t.type).name}
              onClick={() => {
                setType(type === t.type ? null : t.type)
                setShown(PAGE)
              }}
            >
              <SportBadge type={t.type} size={32} />
              {type === t.type && <span>{kindOf(t.type).name}</span>}
            </button>
          </li>
        ))}
      </ul>
      <section className="card pile-card" aria-labelledby="pile-title">
        <header aria-live="polite">
          <h2 id="pile-title">{week === null ? `${WEEKS} weeks` : week === thisWeek ? 'This week' : `${shortDay(week)} – ${shortDay(addDays(week, 6))}`}</h2>
          <p className="week-total">{formatMinutes(piled.reduce((sum, w) => sum + w.minutes, 0))}</p>
        </header>
        <WorkoutPile workouts={piled} />
        <WeekBars workouts={state.workouts} type={type} first={first} week={week} onWeek={(w) => { setWeek(w); setShown(PAGE) }} />
      </section>
      {list.length > 0 && (
        <section className="card" aria-label={week ? 'Workouts of this week' : 'All workouts'}>
          <WorkoutList workouts={list.slice(0, shown)} withDate />
          {list.length > shown && (
            <button className="soft wide" onClick={() => setShown(shown + PAGE)}>
              Show more
            </button>
          )}
        </section>
      )}
    </div>
  )
}

interface WeekBarsProps {
  workouts: Workout[]
  type: string | null
  first: string
  week: string | null
  onWeek: (week: string | null) => void
}

/** The time of each week in the colours of its sports. A tap shows one week, and a second tap shows all again. */
function WeekBars({ workouts, type, first, week, onWeek }: WeekBarsProps) {
  const weeks = useMemo(
    () =>
      Array.from({ length: WEEKS }, (_, i) => {
        const start = addDays(first, i * 7)
        return { start, ...summarise(workouts.filter((w) => weekOf(w.date) === start && (!type || w.type === type))) }
      }),
    [workouts, type, first],
  )
  const longest = Math.max(1, ...weeks.map((w) => w.minutes))
  return (
    <>
      <div className="week-bars" role="group" aria-label="Week">
        {weeks.map((w) => (
          <button
            key={w.start}
            aria-pressed={w.start === week}
            className={week && w.start !== week ? 'faded' : undefined}
            aria-label={`Week from ${formatDate(w.start, { day: 'numeric', month: 'long' })}: ${w.count ? formatMinutes(w.minutes) : 'no workouts'}`}
            onClick={() => onWeek(w.start === week ? null : w.start)}
          >
            <span style={{ height: `${(w.minutes / longest) * 100}%` }}>
              {w.types.map((t) => (
                <i key={t.type} style={{ flexGrow: t.minutes, background: kindOf(t.type).colour }} />
              ))}
            </span>
          </button>
        ))}
      </div>
      <div className="x-axis" aria-hidden>
        <span>{shortDay(first)}</span>
        <span>This week</span>
      </div>
    </>
  )
}

export function WorkoutList({ workouts, withDate }: { workouts: Workout[]; withDate?: boolean }) {
  return (
    <ul className="workout-list">
      {workouts.map((w) => {
        const { name } = kindOf(w.type)
        return (
          <li key={w.id}>
            <a href={`#workout/${w.id}`}>
              <SportBadge type={w.type} size={36} />
              <span>
                {name}
                <span className="hint">{withDate ? formatDate(w.date, { weekday: 'short', day: 'numeric', month: 'short', ...(w.date.slice(0, 4) !== String(new Date().getFullYear()) && { year: 'numeric' }) }) : w.time}</span>
              </span>
              <span>
                {formatMinutes(w.minutes)}
                <span className="hint">{w.distanceKm ? formatDistance(w.distanceKm) : w.averageHeartRate && `${w.averageHeartRate}\u00a0bpm`}</span>
              </span>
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
  const speed = speedOf(workout)
  const facts = [
    [Timer, 'Time', formatMinutes(workout.minutes), 'var(--violet)'],
    // With a route, the distance is under the route.
    [RouteIcon, 'Distance', !workout.hasRoute && workout.distanceKm && formatDistance(workout.distanceKm), 'var(--teal)'],
    [Gauge, speed?.label.replace('Average ', ''), speed?.value, 'var(--blue)'],
    [Heart, 'Average', workout.averageHeartRate && `${workout.averageHeartRate}\u00a0bpm`, 'var(--pink)'],
    [HeartPulse, 'Highest', workout.maxHeartRate && `${workout.maxHeartRate}\u00a0bpm`, 'var(--pink)'],
    [Flame, 'Calories', workout.calories && `${new Intl.NumberFormat().format(workout.calories)}\u00a0kcal`, 'var(--orange)'],
    [Mountain, 'Climb', workout.climbM && `${workout.climbM}\u00a0m`, 'var(--green)'],
  ].filter((f): f is [LucideIcon, string, string, string] => Boolean(f[1] && f[2]))

  return (
    <div className="workouts">
      <header className="view-header">
        <div>
          <h1>{name}</h1>
          <p className="secondary">
            {formatDate(workout.date, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}, {workout.time}
            {workout.indoor && ' · Indoor'}
          </p>
        </div>
        <a className="icon" href="#workouts" aria-label="Back to workouts">
          <ChevronLeft aria-hidden />
        </a>
      </header>
      {workout.hasRoute && <Route key={id} store={store} workout={workout} />}
      <dl className="facts" aria-label="Figures">
        {facts.map(([Icon, label, value, tint]) => (
          <div key={label} className="card">
            <Badge Icon={Icon} colour={tint} size={28} />
            <dd>{value}</dd>
            <dt>{label === 'Average' || label === 'Highest' ? <><span className="visually-hidden">Heart rate, </span>{label}</> : label[0].toUpperCase() + label.slice(1)}</dt>
          </div>
        ))}
      </dl>
      {workout.zones && <Zones zones={workout.zones} />}
      <a className="quiet" href={`#day/${workout.date}`}>
        See this day
      </a>
    </div>
  )
}

const BOX = { width: 640, height: 480 }

/**
 * The route as a line, without a street map, so no map company receives the location.
 * A sticker travels along it once, and then follows the finger.
 */
function Route({ store, workout }: { store: Store; workout: Workout }) {
  const { workoutRoute } = store
  const { id, type, distanceKm } = workout
  const { name, colour, Icon } = kindOf(type)
  const [route, setRoute] = useState<[number, number][] | null>(null)
  const [failed, setFailed] = useState(false)
  /** How far along the route, from 0 to 1. */
  const [at, setAt] = useState(0)
  const travel = useRef(0)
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

  useEffect(() => {
    if (!line) return
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return setAt(1)
    const start = performance.now()
    const tick = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start) / 1600))
      setAt(1 - (1 - t) ** 3)
      if (t < 1) travel.current = requestAnimationFrame(tick)
    }
    travel.current = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(travel.current)
  }, [line])

  const move = (next: number) => {
    cancelAnimationFrame(travel.current)
    setAt(Math.min(1, Math.max(0, next)))
  }
  const onPointer = (e: PointerEvent<SVGSVGElement>) => {
    if (!line || (e.type === 'pointermove' && e.pointerType === 'mouse' && !e.buttons)) return
    const box = e.currentTarget.getBoundingClientRect()
    const [x, y] = [((e.clientX - box.x) / box.width) * BOX.width, ((e.clientY - box.y) / box.height) * BOX.height]
    let best = 0
    let least = Infinity
    line.points.forEach(([px, py], i) => {
      const d = Math.hypot(px - x, py - y)
      if (d < least) [best, least] = [i, d]
    })
    move(line.along[best])
  }
  const onKey = (e: KeyboardEvent) => {
    const change = { ArrowLeft: -0.02, ArrowDown: -0.02, ArrowRight: 0.02, ArrowUp: 0.02, Home: -1, End: 1 }[e.key]
    if (change === undefined) return
    e.preventDefault()
    move(at + change)
  }
  const index = line ? Math.max(0, line.along.findIndex((v) => v >= at - 1e-9)) : 0
  const point = line?.points[index]
  const reading = distanceKm ? formatDistance(at * distanceKm) : `${Math.round(at * 100)}%`

  return (
    <figure className="card route" style={{ color: colour }}>
      <svg
        viewBox={`0 0 ${BOX.width} ${BOX.height}`}
        role="slider"
        tabIndex={0}
        aria-label={`Route of the ${name.toLowerCase()}, north at the top`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(at * 100)}
        aria-valuetext={reading}
        onPointerDown={onPointer}
        onPointerMove={onPointer}
        onKeyDown={onKey}
      >
        {line && point && (
          <>
            <path className="route-all" d={line.d} />
            <path d={line.d} pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - at} />
            <circle className="route-start" cx={line.start[0]} cy={line.start[1]} r={8} />
            <g className="rider" transform={`translate(${point[0]} ${point[1]})`}>
              <circle r={27} />
              <Icon x={-15} y={-15} width={30} height={30} />
            </g>
          </>
        )}
      </svg>
      <figcaption>{failed ? <span className="hint">The route did not load. Open this page again.</span> : line && reading}</figcaption>
    </figure>
  )
}

const ZONE_COLOURS = ['var(--blue)', 'var(--teal)', 'var(--green)', 'var(--yellow)', 'var(--orange)', 'var(--pink)']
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
              <span style={{ width: `${(minutes / longest) * 100}%`, background: ZONE_COLOURS[i] }} />
            </span>
            <span>{formatMinutes(minutes)}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}
