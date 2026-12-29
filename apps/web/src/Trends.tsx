import type { Day, State } from '@wellbeing/api/types'
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { formatDate, lastDays } from './dates'
import { formatMinutes } from './duration'
import { findInsights, type Insight } from './insights'
import { BODY } from './measures'
import { MOOD_COLOURS } from './shape'

interface Series {
  label: string
  kind: 'line' | 'bar'
  get: (day: Day) => number | null
  format: (value: number) => string
  ticks: (max: number, min: number) => number[]
  tick: (value: number) => string
  /** Gives each point the colour of its value. */
  colours?: string[]
}

const score = (label: string, get: Series['get']): Series => ({
  label,
  kind: 'line',
  get,
  format: (v) => new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(v),
  ticks: () => [1, 3, 5],
  tick: String,
})

const kilo = (v: number) => (v >= 1000 ? `${v / 1000}k` : String(v))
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
const BODY_AXES: Record<string, Pick<Series, 'kind' | 'ticks'>> = {
  steps: { kind: 'bar', ticks: doubled([2500, 5000, 10_000, 20_000]) },
  activeCalories: { kind: 'bar', ticks: doubled([250, 500, 1000, 2000]) },
  restingHeartRate: { kind: 'line', ticks: near },
  heartRateVariability: { kind: 'line', ticks: near },
}

const SERIES: Series[] = [
  { ...score('Mood', (d) => d.mood), colours: MOOD_COLOURS },
  score('Energy', (d) => d.energy),
  score('Stress', (d) => d.stress),
  score('Sleep quality', (d) => d.sleepQuality),
  {
    label: 'Sleep',
    kind: 'bar',
    get: (d) => d.sleepMinutes,
    format: formatMinutes,
    ticks: (max) => (max > 600 ? [0, 480, 960, 1440].filter((t, i, all) => i === 0 || all[i - 1] < max) : [0, 300, 600]),
    tick: (v) => `${v / 60}\u00a0h`,
  },
  {
    label: 'Exercise',
    kind: 'bar',
    get: (d) => d.exerciseMinutes,
    format: formatMinutes,
    ticks: (max) => {
      const step = [30, 60, 120, 240, 480, 720].find((s) => s * 2 >= max) ?? 720
      return [0, step, step * 2]
    },
    tick: (v) => (v >= 120 ? `${v / 60}\u00a0h` : `${v}\u00a0min`),
  },
  ...BODY.map((m) => ({ ...m, ...BODY_AXES[m.type], tick: kilo })),
]

const RANGES = [30, 90]

export function Trends({ state, today }: { state: State; today: string }) {
  const [range, setRange] = useState(30)
  // Shared by all charts, so one gesture compares every measure on the same day.
  const [active, setActive] = useState<number | null>(null)
  const dates = useMemo(() => lastDays(today, range), [today, range])
  const byDate = useMemo(() => new Map(state.days.map((d) => [d.date, d])), [state.days])
  // A body measure that has never arrived has no chart.
  const shown = SERIES.filter((s) => !BODY.some((m) => m.label === s.label) || state.days.some((d) => s.get(d) !== null))
  const rows = shown.map((series) => ({
    series,
    values: dates.map((date) => {
      const day = byDate.get(date)
      return day ? series.get(day) : null
    }),
  }))
  const insights = useMemo(() => findInsights(state, dates), [state, dates])
  const isEmpty = rows.every((r) => r.values.every((v) => v === null))

  return (
    <div className="trends">
      <header className="view-header">
        <h1>Trends</h1>
        <div className="segments" role="group" aria-label="Period">
          {RANGES.map((r) => (
            <button
              key={r}
              aria-pressed={range === r}
              onClick={() => {
                setRange(r)
                setActive(null)
              }}
            >
              {r} days
            </button>
          ))}
        </div>
      </header>
      {isEmpty ? (
        <p className="secondary">Your charts and patterns appear here after your first check-in.</p>
      ) : (
        <>
          <section className="insights" aria-labelledby="patterns-title">
            <h2 id="patterns-title">Patterns</h2>
            {insights.length ? (
              <>
                <div className="insight-list">
                  {insights.map((i) => (
                    <InsightCard key={i.id} insight={i} />
                  ))}
                </div>
                <p className="hint">Averages out of 5. A pattern does not prove a cause.</p>
              </>
            ) : (
              <p className="secondary">No clear pattern in this period. More check-ins make patterns easier to find.</p>
            )}
          </section>
          <div className="charts">
            {rows.map(({ series, values }) => (
              <Chart key={series.label} series={series} values={values} dates={dates} active={active} onActive={setActive} />
            ))}
          </div>
          <details>
            <summary>Show the numbers in a table</summary>
            <div className="table-scroll" tabIndex={0} role="region" aria-label="Daily numbers">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Date</th>
                    {shown.map((s) => (
                      <th scope="col" key={s.label}>
                        {s.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {dates
                    .map((date, i) => ({ date, cells: rows.map((r) => ({ label: r.series.label, value: r.values[i], format: r.series.format })) }))
                    .filter((r) => r.cells.some((c) => c.value !== null))
                    .reverse()
                    .map((r) => (
                      <tr key={r.date}>
                        <th scope="row">{formatDate(r.date, { day: 'numeric', month: 'short' })}</th>
                        {r.cells.map((c) => (
                          <td key={c.label}>{c.value === null ? '–' : c.format(c.value)}</td>
                        ))}
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}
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

const HEIGHT = 96
const PAD = { top: 8, bottom: 8, left: 48, right: 6 }

interface ChartProps {
  series: Series
  values: (number | null)[]
  dates: string[]
  active: number | null
  onActive: (index: number | null) => void
}

function Chart({ series, values, dates, active, onActive }: ChartProps) {
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(320)
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    observer.observe(box.current!)
    return () => observer.disconnect()
  }, [])

  const known = values.filter((v) => v !== null)
  const ticks = series.ticks(Math.max(0, ...known), known.length ? Math.min(...known) : 0)
  const [min, max] = [ticks[0], ticks.at(-1)!]
  const band = (width - PAD.left - PAD.right) / values.length
  const x = (i: number) => PAD.left + band * (i + 0.5)
  const y = (v: number) => PAD.top + (1 - (v - min) / (max - min)) * (HEIGHT - PAD.top - PAD.bottom)

  const average = known.length ? known.reduce((a, b) => a + b, 0) / known.length : null
  const activeValue = active === null ? null : values[active]

  const onPointer = (e: PointerEvent<HTMLDivElement>) => {
    const left = e.clientX - e.currentTarget.getBoundingClientRect().left - PAD.left
    onActive(Math.min(values.length - 1, Math.max(0, Math.floor(left / band))))
  }
  const onKey = (e: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
    if (e.key === 'Escape') onActive(null)
    if (!step) return
    e.preventDefault()
    onActive(Math.min(values.length - 1, Math.max(0, (active ?? values.length) + step)))
  }

  return (
    <figure className="card chart">
      <figcaption>
        <span>{series.label}</span>
        <span className="readout">
          {active === null ? (
            average === null ? (
              <span className="hint">No entries</span>
            ) : (
              <>
                <span className="hint">Average</span> {series.format(average)}
              </>
            )
          ) : (
            <>
              <span className="hint">{formatDate(dates[active], { weekday: 'short', day: 'numeric', month: 'short' })}</span>{' '}
              {activeValue === null ? 'No entry' : series.format(activeValue)}
            </>
          )}
        </span>
      </figcaption>
      <div
        ref={box}
        className="plot"
        tabIndex={0}
        role="group"
        aria-label={`${series.label} chart. Use the left and right arrow keys to read each day.`}
        onPointerMove={onPointer}
        onPointerDown={onPointer}
        onPointerLeave={() => onActive(null)}
        onKeyDown={onKey}
        onBlur={() => onActive(null)}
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
          {series.kind === 'bar' ? <Bars values={values} x={x} y={y} band={band} /> : <Line values={values} x={x} y={y} colours={series.colours} radius={band > 6 ? 4 : 2.5} />}
          {series.kind === 'line' && active !== null && activeValue !== null && (
            <circle className="dot" cx={x(active)} cy={y(activeValue)} r={5} />
          )}
        </svg>
        <span className="visually-hidden" aria-live="polite">
          {active !== null && `${formatDate(dates[active], { day: 'numeric', month: 'long' })}: ${activeValue === null ? 'no entry' : series.format(activeValue)}`}
        </span>
      </div>
      <div className="x-axis" aria-hidden>
        <span>{formatDate(dates[0], { day: 'numeric', month: 'short' })}</span>
        <span>Today</span>
      </div>
    </figure>
  )
}

interface MarkProps {
  values: (number | null)[]
  x: (i: number) => number
  y: (v: number) => number
}

function Bars({ values, x, y, band }: MarkProps & { band: number }) {
  const w = Math.min(24, Math.max(1.5, band - 2))
  return values.map((v, i) => {
    if (!v) return null
    const [left, top, bottom] = [x(i) - w / 2, y(v), y(0)]
    const r = Math.min(4, w / 2, bottom - top)
    const d = `M${left} ${bottom}V${top + r}Q${left} ${top} ${left + r} ${top}H${left + w - r}Q${left + w} ${top} ${left + w} ${top + r}V${bottom}Z`
    return <path key={i} className="bar" d={d} />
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
          ? run.map((p) => <circle key={p.i} className="dot" cx={x(p.i)} cy={y(p.v)} r={radius} style={colours && { fill: colours[p.v - 1] }} />)
          : [],
      )}
    </>
  )
}
