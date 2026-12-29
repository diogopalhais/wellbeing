import type { Workout } from '@wellbeing/api/types'
import { useEffect, useRef, type PointerEvent } from 'react'
import { kindOf } from './activity'
import { formatDate } from './dates'
import { formatMinutes } from './duration'
import { radii, step, type Ball, type Finger } from './pile'

const HEIGHT = 230

/**
 * Each workout is a ball, and a longer one is larger. Swipe to push them, tap to open one.
 * The list below the pile has the same links, so screen readers and the keyboard skip the pile.
 */
export function WorkoutPile({ workouts }: { workouts: Workout[] }) {
  const box = useRef<HTMLDivElement>(null)
  const balls = useRef<Ball[]>([])
  const finger = useRef<Finger | null>(null)
  const wake = useRef(() => {})
  const from = useRef<Finger | null>(null)
  const swiped = useRef(false)

  useEffect(() => {
    const el = box.current!
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    let frame = 0
    let calm = 0
    let last = 0
    const paint = () => {
      for (const b of balls.current) {
        const node = el.querySelector<HTMLElement>(`[data-id="${b.id}"]`)
        if (!node) continue
        node.style.width = node.style.height = `${b.r * 2}px`
        node.style.transform = `translate(${b.x - b.r}px, ${b.y - b.r}px) rotate(${b.turn}rad)`
      }
    }
    const tick = (now: number) => {
      // The same speed on every screen, and no jump after a pause.
      const steps = Math.min(3, Math.max(1, Math.round((now - (last || now)) / 16.7)))
      last = now
      for (let i = 0; i < steps; i++) calm = step(balls.current, el.clientWidth, HEIGHT, finger.current) < 0.06 ? calm + 1 : 0
      paint()
      frame = calm > 20 && !finger.current ? 0 : requestAnimationFrame(tick)
    }
    const place = () => {
      const sizes = radii(workouts.map((w) => w.minutes), el.clientWidth, HEIGHT)
      const old = new Map(balls.current.map((b) => [b.id, b]))
      let above = -20
      balls.current = workouts.map((w, i) => {
        const known = old.get(w.id)
        if (known) return { ...known, goal: sizes[i] }
        above -= sizes[i] * 0.9
        const x = sizes[i] + ((i * 0.618) % 1) * (el.clientWidth - 2 * sizes[i])
        return { id: w.id, x, y: above, px: x + ((i % 3) - 1) * 0.6, py: above, r: sizes[i], goal: sizes[i], turn: 0 }
      })
      calm = 0
      if (still) {
        for (let i = 0; i < 600; i++) step(balls.current, el.clientWidth, HEIGHT, null)
        for (const b of balls.current) b.turn = 0
        paint()
      } else if (!frame) {
        last = 0
        frame = requestAnimationFrame(tick)
      }
    }
    wake.current = () => {
      calm = 0
      if (still || frame) return
      last = 0
      frame = requestAnimationFrame(tick)
    }
    const observer = new ResizeObserver(place)
    observer.observe(el)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
    }
  }, [workouts])

  const at = (e: PointerEvent): Finger => {
    const rect = box.current!.getBoundingClientRect()
    return { x: e.clientX - rect.x, y: e.clientY - rect.y }
  }
  const release = () => {
    from.current = finger.current = null
  }
  return (
    <div
      ref={box}
      className="pile"
      style={{ height: HEIGHT }}
      aria-hidden
      onPointerDown={(e) => {
        from.current = at(e)
        swiped.current = false
      }}
      onPointerMove={(e) => {
        if (!from.current) return
        const p = at(e)
        // A small movement is still a tap.
        if (!swiped.current && Math.hypot(p.x - from.current.x, p.y - from.current.y) < 7) return
        swiped.current = true
        finger.current = p
        wake.current()
      }}
      onPointerUp={release}
      onPointerCancel={release}
      onPointerLeave={release}
      onClickCapture={(e) => swiped.current && e.preventDefault()}
    >
      {workouts.map((w) => {
        const { name, Icon, colour } = kindOf(w.type)
        return (
          <a
            key={w.id}
            data-id={w.id}
            href={`#workout/${w.id}`}
            tabIndex={-1}
            draggable={false}
            title={`${name}, ${formatDate(w.date, { day: 'numeric', month: 'short' })}, ${formatMinutes(w.minutes)}`}
            style={{ background: colour, transform: 'translateY(-200px)' }}
          >
            <Icon />
          </a>
        )
      })}
    </div>
  )
}
