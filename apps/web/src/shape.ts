import type { Day } from '@wellbeing/api/types'

/**
 * Draws a day as a shape with two eyes. Mood sets the outline and the colour, energy opens the eyes,
 * stress ripples the edge, and bad sleep makes the eyelids heavy.
 */

/** [mood, energy, stress, sleep, grey, asleep]. The first four run from 1 to 5, the last two from 0 to 1. */
export type Feel = number[]

type Answers = Pick<Day, 'mood' | 'energy' | 'stress' | 'sleepQuality'>

/** Without a mood the shape is grey. Without any answer it is also asleep, and the first answer wakes it. */
export function feelOf({ mood, energy, stress, sleepQuality }: Answers): Feel {
  const asleep = mood === null && energy === null && stress === null && sleepQuality === null
  return [mood ?? 3, energy ?? 3, stress ?? 1, sleepQuality ?? 4, mood === null ? 1 : 0, asleep ? 1 : 0]
}

/** One level from 1 to 5, without the other answers, so days are easy to compare. */
export const levelFeel = (level: number): Feel => [level, 2 + level * 0.5, 1, 4, 0, 0]

/** From night to daylight. Each step is lighter, so the order does not depend on hue. No red: it reads as danger. */
export const MOOD_COLOURS = ['#6a5be0', '#4a8fe0', '#3fb5a3', '#97cc5c', '#ffd23f']

type Rgb = number[]
const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
/** Lit side, body and far side. The far side changes hue as well as lightness, so it does not look dirty. */
const TONES = [
  ['#8a7cf4', MOOD_COLOURS[0], '#4a3abf'],
  ['#74b1f6', MOOD_COLOURS[1], '#2c68c6'],
  ['#66d1be', MOOD_COLOURS[2], '#1f8c84'],
  ['#b9e27c', MOOD_COLOURS[3], '#64a844'],
  ['#ffe67e', MOOD_COLOURS[4], '#f4a722'],
].map((tones) => tones.map(rgb))
const GREY = ['#a3a49f', '#858782', '#666863'].map(rgb)

const clamp = (v: number, low = 0, high = 1) => Math.min(high, Math.max(low, v))
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const ramp = (from: number, to: number, v: number) => {
  const t = clamp((v - from) / (to - from))
  return t * t * (3 - 2 * t)
}
const blend = (a: Rgb, b: Rgb, t: number) => a.map((c, i) => mix(c, b[i], t))
const css = (c: Rgb, alpha = 1) => `rgb(${c.map(Math.round).join(' ')} / ${alpha})`
/** The step below a mood and how far it is to the next one. A spring can pass 1 and 5 by a little. */
const stepOf = (mood: number) => {
  const i = clamp(Math.floor(mood - 1), 0, 3)
  return [i, mood - 1 - i] as const
}
const along = (stops: number[], mood: number) => {
  const [i, t] = stepOf(mood)
  return mix(stops[i], stops[i + 1], t)
}

const power = (v: number, n: number) => Math.sign(v) * Math.abs(v) ** n
/** The five outlines, by angle, in a space from -100 to 100. All stand on the same floor. */
const OUTLINES: ((a: number, turn: number) => [number, number])[] = [
  // Melted: wide and low.
  (a) => {
    const [c, s] = [Math.cos(a), Math.sin(a)]
    const up = Math.max(0, -s)
    return [93 * power(c, 0.74) * (1 - 0.16 * up), s > 0 ? 60 + 26 * s ** 0.72 : 60 - 58 * up]
  },
  // A drop. The tip leans to one side.
  (a) => {
    const [c, s] = [Math.cos(a), Math.sin(a)]
    const up = Math.max(0, -s)
    return [76 * power(c, 0.9) * (1 - 0.26 * up * up) + 9 * up ** 3, s > 0 ? 34 + 52 * s ** 0.68 : 34 - 108 * up ** 1.12]
  },
  // A soft square.
  (a) => [79 * power(Math.cos(a), 0.56), 6 + 79 * power(Math.sin(a), 0.56)],
  // A flower: six circles around a centre, with soft inner corners.
  (a, turn) => {
    const off = Math.asin(0.975 * Math.sin(3 * (a - turn - Math.PI / 6))) / 3
    const r = 57 * Math.cos(off) + Math.sqrt(33 ** 2 - (57 * Math.sin(off)) ** 2)
    return [r * Math.cos(a), r * Math.sin(a)]
  },
  // A sun with twelve soft rays.
  (a, turn) => {
    const r = 82 + 9.5 * (Math.tanh(1.3 * Math.cos(12 * (a - turn))) / Math.tanh(1.3))
    return [r * Math.cos(a), r * Math.sin(a)]
  },
]

/** Divides by the 6 petals and the 12 rays, so the ripples repeat evenly on both. */
const RIPPLES = 48

function outlineOf(mood: number, stress: number, turn: number, shiver: number, count: number): Path2D {
  const [i, t] = stepOf(mood)
  const points = Array.from({ length: count }, (_, k) => {
    const a = (k / count) * Math.PI * 2
    const [p, q] = [OUTLINES[i](a, turn), OUTLINES[i + 1](a, turn)]
    return [mix(p[0], q[0], t), mix(p[1], q[1], t)]
  })
  const height = along([4.2, 4.2, 4.2, 3.2, 2.6], mood) * clamp((stress - 1) / 4) ** 1.35
  const path = new Path2D()
  if (height < 0.05) {
    points.forEach(([x, y], k) => (k ? path.lineTo(x, y) : path.moveTo(x, y)))
    path.closePath()
    return path
  }
  // Ripples follow the length of the edge, so they are even on every outline.
  const lengths = [0]
  for (let k = 0; k < count; k++) {
    const [p, q] = [points[k], points[(k + 1) % count]]
    lengths.push(lengths[k] + Math.hypot(q[0] - p[0], q[1] - p[1]))
  }
  // The outline has fewer points on its flat sides, so take new points at equal distances.
  const total = lengths[count]
  const steps = RIPPLES * 10
  let k = 0
  const even = Array.from({ length: steps }, (_, n) => {
    const at = (n / steps) * total
    while (lengths[k + 1] < at) k++
    const [p, q] = [points[k], points[(k + 1) % count]]
    const part = (at - lengths[k]) / (lengths[k + 1] - lengths[k] || 1)
    return [mix(p[0], q[0], part), mix(p[1], q[1], part)]
  })
  even.forEach(([x, y], n) => {
    const [p, q] = [even[(n + steps - 3) % steps], even[(n + 3) % steps]]
    const [dx, dy] = [q[0] - p[0], q[1] - p[1]]
    const length = Math.hypot(dx, dy) || 1
    const push = height * Math.sin((n / 10) * Math.PI * 2 + shiver) - height * 0.6
    const [px, py] = [x + (dy / length) * push, y - (dx / length) * push]
    if (n) path.lineTo(px, py)
    else path.moveTo(px, py)
  })
  path.closePath()
  return path
}

let grain: HTMLCanvasElement | undefined
/** A fine, even texture. It makes large areas look matte and hides bands in the gradient. */
function grainTile(): HTMLCanvasElement {
  if (grain) return grain
  grain = document.createElement('canvas')
  grain.width = grain.height = 128
  const ctx = grain.getContext('2d')!
  const image = ctx.createImageData(128, 128)
  for (let i = 0; i < image.data.length; i += 4) {
    image.data.fill(Math.random() < 0.5 ? 0 : 255, i, i + 3)
    image.data[i + 3] = Math.random() * 15
  }
  ctx.putImageData(image, 0, 0)
  return grain
}

/** The moving parts that do not come from the answers. */
export interface Pose {
  /** Wide and low above 0, tall and narrow below 0. */
  squash: number
  /** Distance above the floor. */
  lift: number
  /** 0 is open, 1 is closed. */
  blink: number
  /** Where the eyes look, from -1 to 1. */
  gaze: [number, number]
  /** Turns the petals and the rays. The face stays upright. */
  turn: number
  shiver: number
}
export const REST: Pose = { squash: 0, lift: 0, blink: 0, gaze: [0, 0], turn: 0, shiver: 0 }

const FLOOR = 88

export function drawShape(canvas: HTMLCanvasElement, feel: Feel, pose: Pose, size: number, dark: boolean) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const [mood, energy, stress, sleep, greyness, sleepy] = feel
  const large = size >= 120
  const px = canvas.width
  const scale = px / (large ? 236 : 200)
  const [i, t] = stepOf(mood)
  const [lit, body, far] = TONES[i].map((c, k) => blend(blend(c, TONES[i + 1][k], clamp(t)), GREY[k], clamp(greyness)))
  const ink = blend(far, [12, 12, 20], 0.82)

  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, px, px)
  ctx.setTransform(scale, 0, 0, scale, px / 2, px / 2 - (large ? 4 * scale : 0))

  if (large) {
    // The shape colours the floor. The light is smaller and weaker when the shape is higher.
    const reach = along([98, 80, 80, 66, 66], mood) * (1 - pose.lift * 0.012) * (1 + pose.squash)
    ctx.save()
    ctx.translate(0, FLOOR + 9)
    ctx.scale(reach, 11)
    const light = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
    const strength = (dark ? 0.42 : 0.5) * (1 - pose.lift * 0.03)
    light.addColorStop(0, css(dark ? body : far, strength))
    light.addColorStop(0.5, css(dark ? body : far, strength * 0.4))
    light.addColorStop(1, css(body, 0))
    ctx.fillStyle = light
    ctx.fillRect(-1, -1, 2, 2)
    ctx.restore()
  }

  // It grows and shrinks from the floor, like something with weight.
  ctx.translate(0, FLOOR - pose.lift)
  ctx.scale(1 + pose.squash, 1 - pose.squash)
  ctx.translate(0, -FLOOR)

  const path = outlineOf(mood, stress, pose.turn, pose.shiver, large ? 480 : size >= 48 ? 320 : 180)
  const fill = ctx.createLinearGradient(-60, -80, 55, 90)
  fill.addColorStop(0, css(lit))
  fill.addColorStop(0.45, css(body))
  fill.addColorStop(1, css(blend(body, far, 0.62)))
  ctx.fillStyle = fill
  ctx.fill(path)

  ctx.save()
  ctx.clip(path)
  // Soft light on the upper left edge and shade on the lower right edge. Each is the shadow of everything
  // outside the outline. That area is drawn off the canvas, so only its shadow shows.
  const outside = new Path2D()
  outside.rect(-400, -400, 800, 800)
  outside.addPath(path)
  const away = 1200
  const edge = (x: number, y: number, blur: number, colour: string) => {
    ctx.shadowColor = colour
    ctx.shadowBlur = blur * scale
    ctx.shadowOffsetX = (away + x) * scale
    ctx.shadowOffsetY = y * scale
    ctx.fill(outside, 'evenodd')
  }
  ctx.save()
  ctx.translate(-away / (1 + pose.squash), 0)
  ctx.fillStyle = '#000'
  edge(-7, -9, 24, css(far, 0.75))
  edge(3.5, 4.5, large ? 11 : 8, css(blend(lit, [255, 255, 255], 0.5), 0.8))
  ctx.restore()
  if (large) {
    ctx.save()
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.fillStyle = ctx.createPattern(grainTile(), 'repeat')!
    ctx.fillRect(0, 0, px, px)
    ctx.restore()
  }
  ctx.restore()

  // Eyes. Small sizes get heavier eyes, so they stay readable.
  const heavy = large ? 1 : size >= 48 ? 1.18 : 1.35
  const awake = 1 - clamp(sleepy)
  const tired = clamp((3.6 - sleep) / 2.6) * awake
  // Between open and smiling, the eyes close for a moment, as in a blink. After a bad night they do not smile.
  const smile = ramp(4.2, 5, mood) * (1 - ramp(0.3, 0.6, tired)) * (1 - clamp(greyness))
  const joy = ramp(0.5, 1, smile) * awake
  const open = (1 - ramp(0, 0.5, smile)) * awake * (1 - pose.blink)
  const alert = clamp((energy - 1) / 4)
  const gap = along([27, 23, 25, 24, 25], mood)
  const y = along([48, 26, 0, -3, -3], mood)
  const tall = mix(3.5, 20, alert ** 0.85) * along([0.62, 0.85, 1, 1, 1], mood)
  const half = Math.max(3.2, tall * open) * (large ? 1 : 1.05)
  const wide = mix(10.5, 8.2, open) * heavy
  // Closed eyes curve down when it sleeps and up when it is happy.
  const bend = joy * mix(9, 19, alert) * (1 - pose.blink * 0.6) - clamp(sleepy) * 8
  const rested = clamp((sleep - 3) / 2)

  ctx.lineCap = 'round'
  for (const side of [-1, 1]) {
    ctx.save()
    ctx.translate(side * gap + pose.gaze[0] * 7, y + pose.gaze[1] * 6)
    ctx.fillStyle = ctx.strokeStyle = css(ink)
    if (Math.abs(bend) > 0.4) {
      ctx.lineWidth = 7.4 * heavy
      ctx.beginPath()
      ctx.moveTo(-wide * 1.15, bend * 0.4)
      ctx.quadraticCurveTo(0, -bend, wide * 1.15, bend * 0.4)
      ctx.stroke()
    } else {
      ctx.save()
      ctx.rotate(side * mix(0.3, 0, clamp((mood - 1) / 1.6)))
      if (half > 5 && tired > 0) {
        // Bad sleep: the eyelid hangs over the top of the eye.
        ctx.beginPath()
        ctx.rect(-40, -half + half * 0.95 * tired, 80, 80)
        ctx.clip()
      }
      ctx.beginPath()
      ctx.roundRect(-wide, -half, wide * 2, half * 2, Math.min(wide, half))
      ctx.fill()
      if (size >= 48 && half > 8) {
        // Good sleep gives bright eyes.
        ctx.fillStyle = css([255, 255, 255], 0.92 * rested)
        ctx.beginPath()
        ctx.arc(-wide * 0.22, -half + wide * 0.95, wide * 0.36, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.restore()
    }
    if (tired > 0.02 && size >= 48) {
      ctx.strokeStyle = css(ink, 0.45 * tired)
      ctx.lineWidth = 3 * heavy
      const under = Math.max(half, 5) + 7 * heavy
      ctx.beginPath()
      ctx.moveTo(-side * 6 * heavy, under - 1)
      ctx.quadraticCurveTo(side * 3 * heavy, under + 4 * heavy, side * 11 * heavy, under - 1)
      ctx.stroke()
    }
    ctx.restore()
  }
}
