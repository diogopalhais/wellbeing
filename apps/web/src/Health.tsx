import type { HealthLog, HealthReceipt, SentType } from '@wellbeing/api/types'
import { ChevronLeft } from 'lucide-react'
import { useEffect, useState } from 'react'
import { formatDate } from './dates'
import { Import } from './Import'
import { MEASURES } from './measures'
import type { Store } from './store'

const time = (iso: string) => new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' }).format(new Date(iso))
/** What the Shortcut can send. Workouts have no value for each day. */
const SENT: Shown[] = [{ type: 'workouts', label: 'Workouts', format: String }, ...MEASURES]
interface Shown {
  type: SentType
  label: string
  format: (value: number) => string
}
const isTime = (text: string) => !Number.isNaN(Date.parse(text))

/** Shows the latest Apple Health data as it arrived. It checks for new data while it is open. */
export function Health({ store }: { store: Store }) {
  const [log, setLog] = useState<HealthLog | null>(null)
  const [failed, setFailed] = useState(false)
  const { healthLog, retry } = store

  useEffect(() => {
    let last = ''
    let active = true
    const check = async () => {
      if (document.hidden) return
      try {
        const next = await healthLog()
        if (!active) return
        setFailed(false)
        const version = SENT.map((m) => next[m.type]?.at).join()
        if (version === last) return
        // The days on the other screens change too.
        if (last) retry()
        last = version
        setLog(next)
      } catch {
        if (active) setFailed(true)
      }
    }
    void check()
    const id = setInterval(check, 3000)
    return () => {
      active = false
      clearInterval(id)
    }
  }, [healthLog, retry])

  return (
    <div className="health">
      <header className="view-header">
        <div>
          <h1>Apple Health</h1>
          <p className="secondary" role="status">
            {failed ? 'The server did not answer. Trying again…' : 'Run “Send Health” on your iPhone. New data appears here.'}
          </p>
        </div>
        <a className="icon" href="#" aria-label="Back to today">
          <ChevronLeft aria-hidden />
        </a>
      </header>
      {log && SENT.every((m) => !log[m.type]) && <p className="card secondary">Nothing has arrived from the Shortcut yet.</p>}
      <Import store={store} />
      <div className="health-types">
        {SENT.map((m) => log?.[m.type] && <Receipt key={m.type} measure={m} receipt={log[m.type]!} />)}
      </div>
    </div>
  )
}

const NOTES: Partial<Record<SentType, string>> = {
  sleep: 'A night counts for the day that you wake up.',
  steps: 'Where your iPhone and your Watch overlap, only the higher count is used, so this can differ a little from the Health app.',
  activeCalories: 'Where two devices overlap, only the higher value is used, so this can differ a little from the Health app.',
}

function Receipt({ measure: { type, label, format }, receipt: { at, count, skipped, samples, days, error } }: { measure: Shown; receipt: HealthReceipt }) {
  const dates = Object.keys(days).sort().reverse()
  return (
    <section className="card" aria-label={label}>
      <h2>{label}</h2>
      <p className="hint">
        Arrived {formatDate(new Date(at).toLocaleDateString('sv'), { day: 'numeric', month: 'short' })} at {time(at)}
      </p>
      {error && (
        <p className="error" role="alert">
          Not stored. {error}
        </p>
      )}
      {count === 0 && <p className="secondary">Health sent nothing. Check that Shortcuts may read this type: Health app, your picture, Apps, Shortcuts.</p>}
      {dates.length > 0 && (
        <table>
          <thead className="visually-hidden">
            <tr>
              <th scope="col">Day</th>
              <th scope="col">{label}</th>
            </tr>
          </thead>
          <tbody>
            {dates.map((d) => (
              <tr key={d}>
                <th scope="row">{formatDate(d, { weekday: 'short', day: 'numeric', month: 'short' })}</th>
                <td>{format(days[d])}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {dates.length > 0 && <p className="hint">{NOTES[type]} The oldest day can be incomplete.</p>}
      {count > 0 && (
        <details open={error !== null}>
          <summary>
            {count === 1 ? '1 line' : `${count} lines`} arrived
            {skipped > 0 && `, ${skipped} not counted`}
          </summary>
          <ul className="samples">
            {samples.map((s, i) => (
              <li key={i} className={s.counted ? '' : 'skipped'}>
                <span>{s.value || 'No value'}</span>
                <span>{[s.source, !s.counted && 'not counted'].filter(Boolean).join(' · ')}</span>
                <span>{isTime(s.start) ? `${formatDate(s.start.slice(0, 10), { day: 'numeric', month: 'short' })}${type === 'exercise' ? '' : `, ${s.start.slice(11, 16)}–${s.end.slice(11, 16)}`}` : s.start}</span>
              </li>
            ))}
          </ul>
          {count > samples.length && <p className="hint">Only the first {samples.length} lines are shown.</p>}
        </details>
      )}
    </section>
  )
}
