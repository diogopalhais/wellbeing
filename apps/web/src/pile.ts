/** Balls that fall into a box and rest on each other. Positions carry the speed (Verlet), which stays stable in a pile. */
export interface Ball {
  id: string
  x: number
  y: number
  /** The position one step earlier. */
  px: number
  py: number
  r: number
  /** The size it grows or shrinks to. */
  goal: number
  turn: number
}
export interface Finger {
  x: number
  y: number
}

const GRAVITY = 0.42
const AIR = 0.992
const FINGER = 26

/** One step of 1/60 s. Returns the largest movement, so the caller can stop when the pile rests. */
export function step(balls: Ball[], width: number, height: number, finger: Finger | null): number {
  const before = balls.map((b) => [b.x, b.y])
  for (const b of balls) {
    const [vx, vy] = [(b.x - b.px) * AIR, (b.y - b.py) * AIR]
    b.px = b.x
    b.py = b.y
    b.x += vx
    b.y += vy + GRAVITY
    b.r += (b.goal - b.r) * 0.12
  }
  for (let i = 0; i < 8; i++) {
    balls.forEach((a, k) => {
      if (finger) push(a, finger.x, finger.y, a.r + FINGER)
      for (const b of balls.slice(k + 1)) {
        const [dx, dy] = [b.x - a.x, b.y - a.y]
        const gap = a.r + b.r - Math.hypot(dx, dy)
        if (gap <= 0) continue
        const d = Math.hypot(dx, dy) || 1
        // The larger ball moves less.
        const share = b.r ** 2 / (a.r ** 2 + b.r ** 2)
        a.x -= (dx / d) * gap * share
        a.y -= (dy / d) * gap * share
        b.x += (dx / d) * gap * (1 - share)
        b.y += (dy / d) * gap * (1 - share)
      }
      a.x = Math.min(width - a.r, Math.max(a.r, a.x))
      if (a.y > height - a.r) {
        a.y = height - a.r
        // The floor slows a ball that slides.
        a.px += (a.x - a.px) * 0.06
      }
    })
  }
  let most = 0
  balls.forEach((b, i) => {
    const [dx, dy] = [b.x - before[i][0], b.y - before[i][1]]
    b.turn += dx / b.r
    most = Math.max(most, Math.hypot(dx, dy), Math.abs(b.goal - b.r))
  })
  return most
}

function push(b: Ball, x: number, y: number, reach: number) {
  const [dx, dy] = [b.x - x, b.y - y]
  const d = Math.hypot(dx, dy) || 1
  if (d >= reach) return
  b.x += (dx / d) * (reach - d) * 0.5
  b.y += (dy / d) * (reach - d) * 0.5
}

/** The radius of each ball. Its area stands for the minutes, and all together fill a little under half of the box. */
export function radii(minutes: number[], width: number, height: number): number[] {
  const total = minutes.reduce((a, b) => a + b, 0) || 1
  const scale = Math.sqrt((width * height * 0.46) / Math.PI / total)
  return minutes.map((m) => Math.min(46, Math.max(13, Math.sqrt(m) * scale)))
}
