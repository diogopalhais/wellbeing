import type { Day, State } from '@wellbeing/api/types'
import { ArrowRight, BedDouble, CloudLightning, Smile, Zap, type LucideIcon } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { typesOf, weekOf } from './activity'
import { Badge, SportBadge } from './Badge'
import { addDays, formatDate, lastDays } from './dates'
import { DayShape } from './DayShape'
import { levelOf, QUESTIONS, type RatingKey } from './describe'
import { findInsights, type Insight } from './insights'
import { BODY, MINUTES } from './measures'
import { levelFeel, MOOD_COLOURS } from './shape'

interface Series {
  /** Also the address of the chart, such as #trends/steps. */
  id: string
  label: string
  kind: 'line' | 'bar'
  Icon: LucideIcon
  colour: string
  get: (day: Day) => number | null
  format: (value: number) => string
  /** For the small space under an icon. */
  short: (value: number) => string
  ticks: (max: number, min: number) => number[]
  tick: (value: number) => string
  /** Gives each point the colour of its value. */
  colours?: string[]
  rating?: RatingKey
}

const decimal = (v: number) => new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(v)
const kilo = (v: number) => (v >= 1000 ? `${decimal(v / 1000)}k` : String(Math.round(v)))
const clock = (v: number) => `${Math.floor(Math.round(v) / 60)}:${String(Math.round(v) % 60).padStart(2, '0')}`
const doubled = (steps: number[]) => (max: number) => {
  const step = steps.find((s) => s * 2 >= max) ?? Math.ceil(max / 2)
  return [0, step, step * 2]
}
/** Heart values never come near 0, so their axis starts just below the lowest one. */
const near = (max: number, min: number) => {
  const low = Math.floor(Math.min(min, max) / 10) * 10
  const half = Math.max(5, Math.ceil((max - low) / 10) * 5)
  return [low, low + half, low + 2 * half]
}

const RATING_LOOKS: Record<RatingKey, Pick<Series, 'Icon' | 'colour' | 'colours'>> = {
  mood: { Icon: Smile, colour: 'var(--yellow)', colours: MOOD_COLOURS },
  energy: { Icon: Zap, colour: 'var(--orange)' },
  stress: { Icon: CloudLightning, colour: 'var(--blue)' },
  sleepQuality: { Icon: BedDouble, colour: 'var(--violet)' },
}
const AXES: Record<string, Pick<Series, 'ticks' | 'tick' | 'short'>> = {
  sleep: { ticks: doubled([300, 480, 720]), tick: (v) => `${v / 60}\u00a0h`, short: clock },
  exercise: { ticks: doubled([30, 60, 120, 240, 480, 720]), tick: (v) => (v >= 120 ? `${v / 60}\u00a0h` : `${v}\u00a0min`), short: clock },
  steps: { ticks: doubled([2500, 5000, 10_000, 20_000]), tick: kilo, short: kilo },
  activeCalories: { ticks: doubled([250, 500, 1000, 2000]), tick: kilo, short: kilo },
  restingHeartRate: { ticks: near, tick: kilo, short: kilo },
  heartRateVariability: { ticks: near, tick: kilo, short: kilo },
}
const SERIES: Series[] = [
  ...[...MINUTES, ...BODY].map((m): Series => ({ ...m, ...AXES[m.type], id: m.type, kind: m.fromZero ? 'bar' : 'line' })),
  ...QUESTIONS.map((q): Series => ({
    ...RATING_LOOKS[q.key],
    id: q.key,
    label: q.label,
    kind: 'line',
    rating: q.key,
    get: (d) => d[q.key],
    format: (v) => (Number.isInteger(v) ? q.words[v - 1] : decimal(v)),
    short: decimal,
    ticks: () => [1, 3, 5],
    tick: String,
  })),
]

const RANGES = [
  { days: 30, label: '30 days' },
  { days: 90, label: '90 days' },
  { days: 364, label: '1 year' },
]
const mean = (values: number[]) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : null)

/** One chart at a time. The icons above it show the value of every measure on the day under the finger. */
export function Trends({ state, today, start }: { state: State; today: string; start: string }) {
  const [range, setRange] = useState(30)
  const [active, setActive] = useState<number | null>(null)
  const isWeekly = range > 90
  /** Each point is a day. A year has too many for a phone, so there each point is the average of a week. */
  const points = useMemo(() => {
    if (!isWeekly) return lastDays(today, range).map((date) => ({ date, dates: [date] }))
    return Array.from({ length: 52 }, (_, i) => {
      const date = addDays(weekOf(today), (i - 51) * 7)
      return { date, dates: lastDays(addDays(date, 6), 7) }
    })
  }, [today, range, isWeekly])
  const byDate = useMemo(() => new Map(state.days.map((d) => [d.date, d])), [state.days])
  // A body measure that has never arrived has no icon.
  const rows = useMemo(
    () =>
      SERIES.filter((s) => !BODY.some((m) => m.type === s.id) || state.days.some((d) => s.get(d) !== null)).map((series) => ({
        series,
        values: points.map((p) => mean(p.dates.map((date) => byDate.get(date)).flatMap((d) => (d ? (series.get(d) ?? []) : [])))),
      })),
    [state.days, points, byDate],
  )
  const [id, setId] = useState(start)
  const { series, values } = rows.find((r) => r.series.id === id) ?? rows[0]
  const insights = useMemo(() => findInsights(state, lastDays(today, range)), [state, today, range])
  const point = active === null ? null : points[active]
  const sports = useMemo(() => (point ? typesOf(state.workouts.filter((w) => point.dates.includes(w.date))) : []), [point, state.workouts])
  const shown = active === null ? mean(values.filter((v) => v !== null)) : values[active]
  const dayName = point && `${isWeekly ? 'Week of ' : ''}${formatDate(point.date, { ...(!isWeekly && { weekday: 'short' }), day: 'numeric', month: 'short' })}`

  return (
    <div className="trends">
      <h1>Trends</h1>
      <div className="segments ranges" role="group" aria-label="Period">
        {RANGES.map((r) => (
          <button
            key={r.days}
            aria-pressed={range === r.days}
            onClick={() => {
              setRange(r.days)
              setActive(null)
            }}
          >
            {r.label}
          </button>
        ))}
      </div>
      <div className="trends-grid">
        <ul className="measures-grid" aria-label="Measure">
          {rows.map((r) => {
            const value = active === null ? mean(r.values.filter((v) => v !== null)) : r.values[active]
            return (
              <li key={r.series.id}>
                <button aria-pressed={r.series === series} aria-label={r.series.label} title={r.series.label} onClick={() => setId(r.series.id)}>
                  <Badge Icon={r.series.Icon} colour={r.series.colour} size={40} />
                  <span aria-hidden>{value === null ? '–' : r.series.short(value)}</span>
                </button>
              </li>
            )
          })}
        </ul>
        <section className="card explorer" aria-labelledby="chart-title" style={{ color: series.colour }}>
          <header>
            <h2 id="chart-title">{series.label}</h2>
            <p className="week-total">{shown === null ? '–' : series.format(shown)}</p>
            <div className="explorer-day">
              <span className="hint">{dayName ?? 'Average'}</span>
              {sports.map((t) => (
                <SportBadge key={t} type={t} size={22} />
              ))}
              {point && !isWeekly && (
                <a className="icon" href={`#day/${point.date}`} aria-label={`Open ${formatDate(point.date, { day: 'numeric', month: 'long' })}`}>
                  <ArrowRight aria-hidden />
                </a>
              )}
            </div>
          </header>
          <Chart series={series} values={values} names={points.map((p) => formatDate(p.date, { day: 'numeric', month: 'long' }))} active={active} onActive={setActive} />
          <div className="x-axis" aria-hidden>
            <span>{formatDate(points[0].date, { day: 'numeric', month: 'short' })}</span>
            <span>Today</span>
          </div>
        </section>
      </div>
      {insights.length > 0 && (
        <section className="insights" aria-labelledby="patterns-title">
          <h2 id="patterns-title">Patterns</h2>
          <div className="insight-list">
            {insights.map((i) => (
              <InsightCard key={i.id} insight={i} />
            ))}
          </div>
          <p className="hint">Out of 5. A pattern does not prove a cause.</p>
        </section>
      )}
      <details>
        <summary>Table</summary>
        <div className="table-scroll" tabIndex={0} role="region" aria-label="All numbers">
          <table>
            <thead>
              <tr>
                <th scope="col">{isWeekly ? 'Week' : 'Date'}</th>
                {rows.map((r) => (
                  <th scope="col" key={r.series.id}>
                    {r.series.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {points
                .map((p, i) => ({ date: p.date, cells: rows.map((r) => ({ id: r.series.id, value: r.values[i], format: r.series.format })) }))
                .filter((r) => r.cells.some((c) => c.value !== null))
                .reverse()
                .map((r) => (
                  <tr key={r.date}>
                    <th scope="row">{formatDate(r.date, { day: 'numeric', month: 'short' })}</th>
                    {r.cells.map((c) => (
                      <td key={c.id}>{c.value === null ? '–' : c.format(c.value)}</td>
                    ))}
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  )
}

function InsightCard({ insight }: { insight: Insight }) {
  return (
    <article className="card insight">
      <h3>{insight.title}</h3>
      {insight.groups.map((g, i) => (
        <div key={g.label} className={i ? 'compare other' : 'compare'}>
          <span>{g.label}</span>
          <strong>{new Intl.NumberFormat(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(g.average)}</strong>
          <span className="meter" aria-hidden>
            <span style={{ width: `${(g.average / 5) * 100}%` }} />
          </span>
          <span className="hint">{g.days} days</span>
        </div>
      ))}
    </article>
  )
}

const HEIGHT = 220
const PAD = { left: 48, right: 14, top: 26, bottom: 8 }

interface ChartProps {
  series: Series
  values: (number | null)[]
  names: string[]
  active: number | null
  onActive: (index: number | null) => void
}

function Chart({ series, values, names, active, onActive }: ChartProps) {
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    observer.observe(box.current!)
    return () => observer.disconnect()
  }, [])

  const known = values.filter((v) => v !== null)
  const ticks = series.ticks(Math.max(0, ...known), known.length ? Math.min(...known) : 0)
  const [min, max] = [ticks[0], ticks.at(-1)!]
  const band = Math.max(0, width - PAD.left - PAD.right) / values.length
  const x = (i: number) => PAD.left + band * (i + 0.5)
  const y = (v: number) => PAD.top + (1 - (v - min) / (max - min)) * (HEIGHT - PAD.top - PAD.bottom)
  const average = mean(known)
  const value = active === null ? null : values[active]

  const onPointer = (e: PointerEvent<HTMLDivElement>) => {
    const left = e.clientX - e.currentTarget.getBoundingClientRect().left - PAD.left
    onActive(Math.min(values.length - 1, Math.max(0, Math.floor(left / band))))
  }
  const onKey = (e: KeyboardEvent) => {
    const change = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
    if (e.key === 'Escape') onActive(null)
    if (!change) return
    e.preventDefault()
    onActive(Math.min(values.length - 1, Math.max(0, (active ?? values.length) + change)))
  }

  return (
    <div
      ref={box}
      className="plot"
      tabIndex={0}
      role="group"
      aria-label={`${series.label} chart. Use the left and right arrow keys to read each point.`}
      onPointerMove={onPointer}
      onPointerDown={onPointer}
      onKeyDown={onKey}
    >
      <svg width={width} height={HEIGHT} aria-hidden>
        {ticks.map((t) => (
          <g key={t}>
            <line className={t === min ? 'baseline' : 'grid'} x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} />
            <text x={PAD.left - 8} y={y(t)} dy="0.35em" textAnchor="end">
              {series.tick(t)}
            </text>
          </g>
        ))}
        {active !== null && <line className="crosshair" x1={x(active)} x2={x(active)} y1={PAD.top} y2={HEIGHT - PAD.bottom} />}
        {series.kind === 'bar' ? <Bars values={values} x={x} y={y} band={band} active={active} /> : <Line values={values} x={x} y={y} colours={series.colours} radius={band > 6 ? 4 : 2.5} />}
        {average !== null && <line className="average" x1={PAD.left} x2={width - PAD.right} y1={y(average)} y2={y(average)} />}
      </svg>
      {active !== null && value !== null && (
        <span className="chart-rider" style={{ transform: `translate(${x(active)}px, ${y(value)}px)` }} aria-hidden>
          {series.rating ? <DayShape feel={levelFeel(levelOf(series.rating, value))} size={40} /> : <Badge Icon={series.Icon} colour={series.colour} size={28} />}
        </span>
      )}
      <span className="visually-hidden" aria-live="polite">
        {active !== null && `${names[active]}: ${value === null ? 'no entry' : series.format(value)}`}
      </span>
    </div>
  )
}

interface MarkProps {
  values: (number | null)[]
  x: (i: number) => number
  y: (v: number) => number
}

function Bars({ values, x, y, band, active }: MarkProps & { band: number; active: number | null }) {
  const w = Math.min(24, Math.max(1.5, band - 2))
  return values.map((v, i) => {
    if (!v) return null
    const [left, top, bottom] = [x(i) - w / 2, y(v), y(0)]
    const r = Math.min(4, w / 2, bottom - top)
    const d = `M${left} ${bottom}V${top + r}Q${left} ${top} ${left + r} ${top}H${left + w - r}Q${left + w} ${top} ${left + w} ${top + r}V${bottom}Z`
    return <path key={i} className={active === null || active === i ? 'bar' : 'bar faint'} d={d} />
  })
}

/** The line breaks at days without an entry. A day alone between two gaps shows as a dot. */
function Line({ values, x, y, colours, radius }: MarkProps & { colours?: string[]; radius: number }) {
  const runs: { i: number; v: number }[][] = []
  values.forEach((v, i) => {
    if (v === null) return
    if (i > 0 && values[i - 1] !== null) runs.at(-1)!.push({ i, v })
    else runs.push([{ i, v }])
  })
  return (
    <>
      {runs.map((run) => (
        <polyline key={run[0].i} className={colours ? 'line faint' : 'line'} points={run.map((p) => `${x(p.i)},${y(p.v)}`).join(' ')} />
      ))}
      {runs.flatMap((run) =>
        colours || run.length === 1
          ? run.map((p) => <circle key={p.i} className="dot" cx={x(p.i)} cy={y(p.v)} r={radius} style={colours && { fill: colours[Math.round(p.v) - 1] }} />)
          : [],
      )}
    </>
  )
}
