import type { State } from '@wellbeing/api/types'
import { feelOf } from './shape'
import { DayShape } from './DayShape'
import type { SaveStatus } from './store'

function download(state: State) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' }))
  const link = Object.assign(document.createElement('a'), { href: url, download: 'wellbeing.json' })
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function Settings({ state, status, onHealth, onSignOut }: { state: State; status: SaveStatus; onHealth: () => void; onSignOut: () => void }) {
  const synced = state.lastHealthSync && new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(state.lastHealthSync))
  return (
    <div className="settings">
      <dl>
        <div>
          <dt>Apple Health</dt>
          <dd>{synced ? `Updated ${synced}` : 'Not connected. The setup guide is in docs/apple-health.md.'}</dd>
        </div>
        <div>
          <dt>Your entries</dt>
          <dd>{{ saved: 'All changes are saved', saving: 'Saving…', failed: 'Some changes are not sent yet' }[status]}</dd>
        </div>
      </dl>
      <details className="legend">
        <summary>How to read the large shape</summary>
        <dl>
          <Legend name="Shape and colour" meaning="Mood, from melted to sun" keyName="mood" />
          <Legend name="Eyes" meaning="Energy, from narrow to wide open" keyName="energy" />
          <Legend name="Edge" meaning="Stress, from smooth to rippled" keyName="stress" />
          <Legend name="Eyelids" meaning="Sleep, from heavy lids to bright eyes" keyName="sleepQuality" />
        </dl>
      </details>
      <button className="soft wide" onClick={onHealth}>
        See Apple Health data
      </button>
      <button className="soft wide" onClick={() => download(state)}>
        Download my data
      </button>
      <button className="quiet wide" onClick={onSignOut}>
        Sign out
      </button>
    </div>
  )
}

function Legend({ name, meaning, keyName }: { name: string; meaning: string; keyName: 'mood' | 'energy' | 'stress' | 'sleepQuality' }) {
  const base = { mood: 4, energy: 4, stress: 1, sleepQuality: 4 }
  return (
    <div>
      <dt>{name}</dt>
      <dd>{meaning}</dd>
      <span className="row" aria-hidden>
        {[1, 3, 5].map((v) => (
          <DayShape key={v} feel={feelOf({ ...base, [keyName]: v })} size={48} />
        ))}
      </span>
    </div>
  )
}
