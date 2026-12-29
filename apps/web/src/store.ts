import type { Day, DayEntry, Habit, HealthLog, State } from '@wellbeing/api/types'
import type { HealthExport } from './export'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

/** The API can have its own address. Without one, it is at the address of the web app. */
const API_URL = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '')
export const apiAddress = () => API_URL || location.origin
/** The latest data, so the app opens at once and also without a connection. Signing out removes it. */
const STATE_KEY = 'wellbeing.state.1'
const TOKEN_KEY = 'wellbeing.token'
const QUEUE_KEY = 'wellbeing.queue'

/** A change that the server has not confirmed. Every one is safe to send twice. */
interface Change {
  method: 'PATCH' | 'PUT' | 'DELETE'
  path: string
  body?: Record<string, unknown>
}

class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

async function request<T>(token: string, method: string, path: string, body?: unknown, keepalive = method !== 'GET'): Promise<T> {
  const res = await fetch(`${API_URL}/api${path}`, {
    method,
    // The browser finishes these requests when the page closes, but only small ones.
    keepalive,
    headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = await res.json().catch(() => null)
  if (!res.ok) throw new ApiError((data as { error?: string } | null)?.error ?? `The server answered ${res.status}`, res.status)
  return data as T
}

const chunks = <T>(all: T[], size: number) => Array.from({ length: Math.ceil(all.length / size) }, (_, i) => all.slice(i * size, (i + 1) * size))

export const emptyDay = (date: string): Day => ({
  date,
  mood: null,
  energy: null,
  stress: null,
  sleepQuality: null,
  sleepMinutes: null,
  exerciseMinutes: null,
  steps: null,
  activeCalories: null,
  restingHeartRate: null,
  heartRateVariability: null,
  note: '',
})

export function useToken() {
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_KEY))
  const save = useCallback((next: string | null) => {
    if (next) localStorage.setItem(TOKEN_KEY, next)
    else {
      localStorage.removeItem(TOKEN_KEY)
      localStorage.removeItem(STATE_KEY)
    }
    setToken(next)
  }, [])
  return [token, save] as const
}

export type SaveStatus = 'saved' | 'saving' | 'failed'

/**
 * Shows each change at once and sends it in the background. Unsent changes stay in localStorage,
 * so a lost connection or a closed tab does not lose an entry.
 */
export function useStore(token: string, onSignedOut: () => void) {
  const [state, setState] = useState<State | null>(() => JSON.parse(localStorage.getItem(STATE_KEY) ?? 'null'))
  const [loadError, setLoadError] = useState<string | null>(null)
  const [status, setStatus] = useState<SaveStatus>('saved')
  const [rejected, setRejected] = useState<string | null>(null)
  const queue = useRef<Change[]>(JSON.parse(localStorage.getItem(QUEUE_KEY) ?? '[]'))
  const sending = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const edits = useRef(0)

  const persist = () => localStorage.setItem(QUEUE_KEY, JSON.stringify(queue.current))

  useEffect(() => {
    if (!state) return
    const save = () => {
      try {
        localStorage.setItem(STATE_KEY, JSON.stringify(state))
      } catch {
        // The storage is full. The app works without this copy, and an old one must not stay.
        localStorage.removeItem(STATE_KEY)
      }
    }
    const id = setTimeout(save, 400)
    window.addEventListener('pagehide', save)
    return () => {
      clearTimeout(id)
      window.removeEventListener('pagehide', save)
    }
  }, [state])

  const load = useCallback(async () => {
    const before = edits.current
    try {
      const next = await request<State>(token, 'GET', '/state')
      setLoadError(null)
      // An answer from before the latest edit would undo that edit on screen.
      if (before === edits.current && !queue.current.length) setState(next)
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) onSignedOut()
      else setLoadError(e instanceof ApiError ? e.message : 'The server did not answer. Check your connection.')
    }
  }, [token, onSignedOut])

  const flush = useCallback(async () => {
    clearTimeout(timer.current)
    if (sending.current) return
    sending.current = true
    try {
      while (queue.current.length) {
        setStatus('saving')
        const change = queue.current[0]
        try {
          await request(token, change.method, change.path, change.body)
        } catch (e) {
          if (e instanceof ApiError && e.status === 401) return onSignedOut()
          if (!(e instanceof ApiError) || e.status >= 500) return setStatus('failed')
          // The server will never accept this change, so remove it and show what the server has.
          queue.current.shift()
          persist()
          setRejected(e.message)
          void load()
          continue
        }
        queue.current.shift()
        persist()
      }
      setStatus('saved')
    } finally {
      sending.current = false
    }
  }, [token, onSignedOut, load])

  const send = useCallback(
    (change: Change, delay = 0) => {
      edits.current++
      const last = queue.current.at(-1)
      const lastIsWaiting = queue.current.length > (sending.current ? 1 : 0)
      if (last && lastIsWaiting && change.method === 'PATCH' && last.method === 'PATCH' && last.path === change.path) {
        last.body = { ...last.body, ...change.body }
      } else queue.current.push(change)
      persist()
      setStatus((s) => (s === 'failed' ? s : 'saving'))
      clearTimeout(timer.current)
      timer.current = setTimeout(flush, delay)
    },
    [flush],
  )

  useEffect(() => {
    const refresh = () => void flush().then(load)
    refresh()
    const onVisibility = () => (document.visibilityState === 'visible' ? refresh() : void flush())
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('online', refresh)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('online', refresh)
    }
  }, [flush, load])

  const actions = useMemo(
    () => ({
      editDay(date: string, patch: Partial<DayEntry>) {
        setState((s) => {
          if (!s) return s
          const day = { ...(s.days.find((d) => d.date === date) ?? emptyDay(date)), ...patch }
          return { ...s, days: [...s.days.filter((d) => d.date !== date), day] }
        })
        send({ method: 'PATCH', path: `/days/${date}`, body: patch }, 'note' in patch ? 600 : 0)
      },
      markHabit(habitId: string, date: string, done: boolean) {
        setState((s) => {
          if (!s) return s
          const marks = s.marks.filter((m) => m.habitId !== habitId || m.date !== date)
          return { ...s, marks: done ? [...marks, { habitId, date }] : marks }
        })
        send({ method: done ? 'PUT' : 'DELETE', path: `/days/${date}/habits/${habitId}` })
      },
      archiveHabit(id: string, archived: boolean) {
        setState((s) => s && { ...s, habits: s.habits.map((h) => (h.id === id ? { ...h, archived } : h)) })
        send({ method: 'PATCH', path: `/habits/${id}`, body: { archived } })
      },
      workoutRoute: (id: string) => request<[number, number][]>(token, 'GET', `/workouts/${id}/route`),
      healthLog: () => request<HealthLog>(token, 'GET', '/health-log'),
      /** Sends an export in parts. It is safe to send twice. */
      async importHealth({ days, workouts }: HealthExport, onProgress: (done: number) => void) {
        const parts = [
          ...days.flatMap(({ type, days: all }) => chunks(all, 500).map((part) => ['/health-days', { type, days: Object.fromEntries(part) }] as const)),
          ...chunks(workouts, 25).map((part) => ['/workouts', { workouts: part }] as const),
        ]
        for (const [i, [path, body]] of parts.entries()) {
          onProgress(i / parts.length)
          await request(token, 'POST', path, body, false)
        }
        void load()
      },
      /** Waits for the server, because the server creates the id. */
      async addHabit(name: string) {
        const habit = await request<Habit>(token, 'POST', '/habits', { name })
        edits.current++
        setState((s) => s && { ...s, habits: [...s.habits, habit] })
      },
    }),
    [send, token, load],
  )

  const retry = useCallback(() => void flush().then(load), [flush, load])

  return { state, loadError, status, rejected, clearRejected: () => setRejected(null), retry, ...actions }
}

export type Store = ReturnType<typeof useStore>
