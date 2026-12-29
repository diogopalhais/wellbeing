import { useEffect, useRef, useSyncExternalStore } from 'react'
import { drawShape, REST, type Feel } from './shape'

function useMedia(query: string) {
  return useSyncExternalStore(
    (notify) => {
      const media = matchMedia(query)
      media.addEventListener('change', notify)
      return () => media.removeEventListener('change', notify)
    },
    () => matchMedia(query).matches,
  )
}

interface Spring {
  at: number
  speed: number
}
const spring = (at = 0): Spring => ({ at, speed: 0 })
function pull(s: Spring, goal: number, stiffness: number, damping: number, dt: number) {
  s.speed += ((goal - s.at) * stiffness - s.speed * damping) * dt
  s.at += s.speed * dt
  return Math.abs(goal - s.at) > 0.002 || Math.abs(s.speed) > 0.01
}

interface Props {
  /** From `feelOf` for a whole day, or `levelFeel` for one measure. */
  feel: Feel
  size: number
  /** Breathes, blinks and looks at the pointer. For the one large shape on a screen. */
  live?: boolean
  /** Keeps the last drawing. The shape changes when the pause ends, so the change is seen. */
  paused?: boolean
}

/** A new `feel` always morphs from the current form. After that, only a live shape continues to move. */
export function DayShape({ feel, size, live = false, paused = false }: Props) {
  const ref = useRef<HTMLCanvasElement>(null)
  const body = useRef<{ feel: Spring[]; squash: Spring; gaze: [Spring, Spring]; goal: string } | null>(null)
  const dark = useMedia('(prefers-color-scheme: dark)')
  const still = useMedia('(prefers-reduced-motion: reduce)')
  const key = feel.join()

  useEffect(() => {
    const canvas = ref.current!
    const px = Math.round(size * Math.min(size >= 120 ? 2 : 3, devicePixelRatio || 1))
    if (canvas.width !== px) canvas.width = canvas.height = px
    const first = !body.current
    const b = (body.current ??= { feel: feel.map(spring), squash: spring(), gaze: [spring(), spring()], goal: key })
    if (paused && !first) return
    const settle = () => {
      b.feel = feel.map(spring)
      b.squash = spring()
      b.goal = key
      drawShape(canvas, feel, REST, size, dark)
    }
    if (still || (!live && b.goal === key)) return settle()
    if (b.goal !== key) {
      b.goal = key
      // A small jump marks the change.
      b.squash.speed += live ? 1.5 : 0.9
    }

    let frame = 0
    let count = 0
    let last = performance.now()
    let visible = true
    let pressed = false
    let look: [number, number] = [0, 0]
    let lookUntil = 0
    let blinkAt = last + 1400 + Math.random() * 2000

    const step = (now: number) => {
      const seconds = Math.min(0.032, (now - last) / 1000)
      last = now
      let moving = false
      // Two short steps for each frame keep the stiff spring stable.
      for (let i = 0; i < 2; i++) {
        moving = b.feel.map((s, k) => pull(s, feel[k], 150, 20, seconds / 2)).some(Boolean)
        moving = pull(b.squash, pressed ? 0.07 : 0, 340, 17, seconds / 2) || moving
        const aim = now < lookUntil ? look : [0, 0]
        moving = b.gaze.map((s, k) => pull(s, aim[k], 120, 20, seconds / 2)).some(Boolean) || moving
      }
      if (!live && !moving) return settle()
      // At rest, half the frames are enough for the slow movements, and they use less battery.
      const blinking = now > blinkAt
      if (moving || blinking || count++ % 2 === 0) {
        const values = b.feel.map((s) => s.at)
        const [mood, energy, stress, , , asleep] = values
        const time = now / 1000
        const lively = (energy - 1) / 4
        const breath = Math.sin(time * (asleep > 0.5 ? 1.1 : 1.3 + lively * 0.7))
        const blink = blinking ? Math.sin(Math.min(1, (now - blinkAt) / 190) * Math.PI) : 0
        if (now > blinkAt + 190) blinkAt = now + (Math.random() < 0.18 ? 90 : 2600 + Math.random() * 3600)
        // Good days float a little. Hard days rest on the floor.
        const light = Math.min(1, Math.max(0, mood - 3))
        drawShape(
          canvas,
          values,
          live
            ? {
                squash: b.squash.at + breath * (asleep > 0.5 ? 0.017 : 0.011),
                lift: light * (3.5 + 2.5 * Math.sin(time * 1.3 + 1)),
                blink,
                gaze: [b.gaze[0].at, b.gaze[1].at],
                turn: time * 0.07,
                shiver: stress > 2.5 ? time * (stress - 2.5) * 2.4 : 0,
              }
            : { ...REST, squash: b.squash.at },
          size,
          dark,
        )
      }
      frame = visible ? requestAnimationFrame(step) : 0
    }
    frame = requestAnimationFrame(step)
    const stop = () => cancelAnimationFrame(frame)
    if (!live) return stop

    const onPointer = (e: PointerEvent) => {
      const box = canvas.getBoundingClientRect()
      const [x, y] = [e.clientX - box.x - box.width / 2, e.clientY - box.y - box.height / 2]
      const distance = Math.hypot(x, y) || 1
      const reach = Math.min(1, distance / box.width)
      look = [(x / distance) * reach, (y / distance) * reach]
      lookUntil = performance.now() + 1600
      if (e.type === 'pointerdown') pressed = canvas.contains(e.target as Node) || !!(e.target as Element).querySelector?.(':scope > canvas.live')
    }
    const release = () => (pressed = false)
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      if (visible && !frame) {
        last = performance.now()
        frame = requestAnimationFrame(step)
      }
    })
    observer.observe(canvas)
    window.addEventListener('pointermove', onPointer, { passive: true })
    window.addEventListener('pointerdown', onPointer, { passive: true })
    window.addEventListener('pointerup', release)
    window.addEventListener('pointercancel', release)
    return () => {
      stop()
      observer.disconnect()
      window.removeEventListener('pointermove', onPointer)
      window.removeEventListener('pointerdown', onPointer)
      window.removeEventListener('pointerup', release)
      window.removeEventListener('pointercancel', release)
    }
    // `key` stands for `feel`, which is a new array on every render.
  }, [key, size, live, paused, dark, still])

  return <canvas ref={ref} className={live ? 'shape live' : 'shape'} style={{ width: size, height: size }} aria-hidden />
}
