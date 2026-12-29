import { CalendarDays, ChartNoAxesColumn, Dumbbell, Settings2, Sun } from 'lucide-react'
import { useCallback, useEffect, useState, useSyncExternalStore, type FormEvent } from 'react'
import { today } from './dates'
import { Health } from './Health'
import { History } from './History'
import { Settings } from './Settings'
import { Sheet } from './Sheet'
import { DayShape } from './DayShape'
import { feelOf } from './shape'
import { useStore, useToken } from './store'
import { Today } from './Today'
import { Trends } from './Trends'
import { WorkoutPage, Workouts } from './Workouts'

export function App() {
  const [token, setToken] = useToken()
  const [wasRejected, setWasRejected] = useState(false)
  const signOut = useCallback(() => {
    setWasRejected(true)
    setToken(null)
  }, [setToken])
  return token ? <Tracker token={token} onSignedOut={signOut} onSignOut={() => setToken(null)} /> : <SignIn wasRejected={wasRejected} onToken={(t) => { setWasRejected(false); setToken(t) }} />
}

function SignIn({ wasRejected, onToken }: { wasRejected: boolean; onToken: (token: string) => void }) {
  const [error, setError] = useState(wasRejected ? 'The server did not accept that token. Check it and try again.' : '')
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const token = String(new FormData(e.currentTarget).get('token')).trim()
    if (token) onToken(token)
    else setError('Enter your access token.')
  }
  return (
    <main className="sign-in">
      <div className="sign-in-shape">
        <DayShape feel={feelOf({ mood: 4, energy: 4, stress: 1, sleepQuality: 5 })} size={200} live />
      </div>
      <h1>Wellbeing</h1>
      <form onSubmit={submit} className="stack">
        <label htmlFor="token">Access token</label>
        <input
          id="token"
          name="token"
          type="password"
          autoComplete="current-password"
          aria-describedby="token-help"
          aria-invalid={!!error}
          onChange={() => setError('')}
        />
        <p id="token-help" className={error ? 'error' : 'hint'} role={error ? 'alert' : undefined}>
          {error || 'The APP_TOKEN value that you set on the server.'}
        </p>
        <button className="primary wide">Open tracker</button>
      </form>
    </main>
  )
}

function Tracker({ token, onSignedOut, onSignOut }: { token: string; onSignedOut: () => void; onSignOut: () => void }) {
  const store = useStore(token, onSignedOut)
  const now = useToday()
  const [view, param] = useRoute()
  const [settings, setSettings] = useState(false)
  const { state, loadError } = store

  if (!state) {
    return (
      <main className="sign-in">
        {loadError ? (
          <>
            <p role="alert">{loadError}</p>
            <button className="primary" onClick={store.retry}>
              Try again
            </button>
          </>
        ) : (
          <p className="loading">Loading your entries…</p>
        )}
      </main>
    )
  }
  // Without a date in the address, the view follows today, so a page left open overnight moves to the new day.
  const date = view === 'day' && param <= now ? param : now
  const openDate = (d: string) => navigate(d === now ? '' : `day/${d}`)
  const openSettings = () => setSettings(true)

  return (
    <div className="app">
      <nav className="tabs" aria-label="Main">
        {TABS.map(({ route, label, Icon, colour }) => (
          <a key={label} href={`#${route}`} aria-current={tabOf(view) === route ? 'page' : undefined}>
            <Icon aria-hidden style={{ color: colour }} />
            {label}
          </a>
        ))}
        <button className="tabs-settings" onClick={openSettings}>
          <Settings2 aria-hidden />
          Settings
        </button>
      </nav>
      <main className="view" key={view === 'day' ? '' : `${view}${param}`}>
        <SaveNotice store={store} />
        {view === 'health' ? (
          <Health store={store} />
        ) : view === 'workouts' ? (
          <Workouts state={state} today={now} />
        ) : view === 'workout' ? (
          <WorkoutPage store={store} state={state} id={param} />
        ) : view === 'history' ? (
          <History state={state} today={now} onDate={openDate} />
        ) : view === 'trends' ? (
          <Trends state={state} today={now} start={param} />
        ) : (
          <Today store={store} state={state} date={date} today={now} onDate={openDate} onSettings={openSettings} />
        )}
      </main>
      <Sheet title="Settings" open={settings} onClose={() => setSettings(false)}>
        {settings && <Settings state={state} status={store.status} onHealth={() => { setSettings(false); navigate('health') }} onSignOut={onSignOut} />}
      </Sheet>
    </div>
  )
}

const TABS = [
  { route: '', label: 'Today', Icon: Sun, colour: 'var(--yellow)' },
  { route: 'history', label: 'History', Icon: CalendarDays, colour: 'var(--teal)' },
  { route: 'workouts', label: 'Workouts', Icon: Dumbbell, colour: 'var(--orange)' },
  { route: 'trends', label: 'Trends', Icon: ChartNoAxesColumn, colour: 'var(--violet)' },
]

const VIEWS = ['history', 'trends', 'health', 'workouts']
const tabOf = (view: string) => (view === 'day' ? '' : view === 'workout' ? 'workouts' : view)

/** The view is in the address (#history, #workout/20260302T080000Z, #day/2026-12-20), so the back button works. */
function useRoute(): [string, string] {
  const hash = useSyncExternalStore(
    (notify) => {
      window.addEventListener('hashchange', notify)
      return () => window.removeEventListener('hashchange', notify)
    },
    () => location.hash.slice(1),
  )
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [hash])
  const [view = '', param = ''] = hash.split('/')
  if (view === 'day' && /^\d{4}-\d{2}-\d{2}$/.test(param) && !Number.isNaN(Date.parse(param))) return [view, param]
  if (view === 'workout' || view === 'trends') return [view, param]
  return [VIEWS.includes(view) ? view : '', '']
}

function navigate(route: string) {
  location.hash = route
}

/** Saving is silent. This appears only when a change did not reach the server. */
function SaveNotice({ store }: { store: ReturnType<typeof useStore> }) {
  if (store.rejected) {
    return (
      <div className="notice" role="alert">
        <span>A change was not accepted: {store.rejected}</span>
        <button className="quiet" onClick={store.clearRejected}>
          Dismiss
        </button>
      </div>
    )
  }
  if (store.status !== 'failed') {
    if (!store.loadError) return null
    return (
      <div className="notice" role="status">
        <span>{store.loadError} You see the data from your last visit.</span>
        <button className="quiet" onClick={store.retry}>
          Try again
        </button>
      </div>
    )
  }
  return (
    <div className="notice" role="alert">
      <span>Not sent yet. Your changes are safe on this device.</span>
      <button className="quiet" onClick={store.retry}>
        Send again
      </button>
    </div>
  )
}

function useToday() {
  const [date, setDate] = useState(() => today())
  useEffect(() => {
    const check = () => setDate(today())
    const id = setInterval(check, 60_000)
    document.addEventListener('visibilitychange', check)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', check)
    }
  }, [])
  return date
}
