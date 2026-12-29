import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import type { HealthExport } from './export'
import type { ImportMessage } from './export.worker'
import type { Store } from './store'

type Step = { name: 'start' } | { name: 'reading' | 'sending'; progress: number } | { name: 'done'; text: string } | { name: 'failed'; text: string }

const count = (n: number, one: string) => `${new Intl.NumberFormat().format(n)} ${one}${n === 1 ? '' : 's'}`

/** Imports the history from the file that the Health app creates. The browser reads the file, so the file itself is not sent. */
export function Import({ store }: { store: Store }) {
  const [step, setStep] = useState<Step>({ name: 'start' })
  const worker = useRef<Worker>(undefined)
  useEffect(() => () => worker.current?.terminate(), [])

  const send = async (data: HealthExport) => {
    try {
      await store.importHealth(data, (progress) => setStep({ name: 'sending', progress }))
      const days = new Set(data.days.flatMap((d) => d.days.map(([date]) => date))).size
      const routes = data.workouts.filter((w) => w.route).length
      setStep({ name: 'done', text: `Imported ${count(days, 'day')} and ${count(data.workouts.length, 'workout')}${routes ? `, ${routes} with a route` : ''}.` })
    } catch (e) {
      setStep({ name: 'failed', text: `Not everything was sent. ${e instanceof Error && e.name === 'ApiError' ? e.message : 'The server did not answer.'} You can import the file again; it adds no copies.` })
    }
  }

  const choose = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    // Lets the person choose the same file again after a problem.
    event.target.value = ''
    if (!file) return
    setStep({ name: 'reading', progress: 0 })
    const w = new Worker(new URL('./export.worker.ts', import.meta.url), { type: 'module' })
    worker.current = w
    const stop = (next?: Step) => {
      w.terminate()
      if (next) setStep(next)
    }
    w.onmessage = ({ data }: MessageEvent<ImportMessage>) => {
      if ('progress' in data) return setStep({ name: 'reading', progress: data.progress })
      if ('error' in data) return stop({ name: 'failed', text: data.error })
      stop()
      void send(data.result)
    }
    w.onerror = () => stop({ name: 'failed', text: 'The browser could not read the file. Try it on a computer.' })
    w.postMessage(file)
  }

  const busy = step.name === 'reading' || step.name === 'sending'
  return (
    <section className="card import" aria-labelledby="import-title">
      <h2 id="import-title">Import your history</h2>
      <p className="secondary">In the Health app, tap your picture, then Export All Health Data. Choose that file here, also to add routes and heart rate zones later.</p>
      {busy ? (
        <div className="import-progress">
          <label htmlFor="import-progress">{step.name === 'reading' ? 'Reading the file…' : 'Saving…'} Keep this page open.</label>
          <progress id="import-progress" max={1} value={step.progress} />
          {step.name === 'reading' && (
            <button
              className="quiet"
              onClick={() => {
                worker.current?.terminate()
                setStep({ name: 'start' })
              }}
            >
              Cancel
            </button>
          )}
        </div>
      ) : (
        <label className="soft file">
          Choose the export file
          <input type="file" accept=".zip,application/zip" onChange={choose} />
        </label>
      )}
      <p className={step.name === 'failed' ? 'error' : 'secondary'} role="status">
        {(step.name === 'done' || step.name === 'failed') && step.text}
      </p>
      <p className="hint">This device reads the file. Only one value for each day, your workouts and their routes go to your server.</p>
    </section>
  )
}
