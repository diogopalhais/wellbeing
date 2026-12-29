import type { Workout } from '@wellbeing/api/types'
import { typesOf } from './activity'
import { SportBadge } from './Badge'
import { DayShape } from './DayShape'
import { levelFeel } from './shape'

const SIZES = [32, 24, 20]

/** A small day: its shape, with the workouts as stickers. Without a check-in, the stickers take the place of the shape. */
export function DayMark({ level, workouts, size }: { level: number | null; workouts: Workout[]; size: number }) {
  const types = typesOf(workouts).slice(0, level === null ? 3 : 2)
  if (level === null && !types.length) return <span className="no-shape" aria-hidden />
  return (
    <span className="day-mark" style={{ width: size, height: size }} aria-hidden>
      {level !== null && <DayShape feel={levelFeel(level)} size={size} />}
      {types.length > 0 && (
        <span className={level === null ? 'stickers' : 'stickers corner'}>
          {types.map((t) => (
            <SportBadge key={t} type={t} size={level === null ? SIZES[types.length - 1] : types.length > 1 ? 16 : 18} />
          ))}
        </span>
      )}
    </span>
  )
}

/** For screen readers, such as “Run and Ride”. */
export const listNames = (names: string[]) => new Intl.ListFormat('en', { type: 'conjunction' }).format(names)
