import type { LucideIcon } from 'lucide-react'
import { kindOf } from './activity'

/** An icon as a round sticker in the colour of its sport or measure. */
export function Badge({ Icon, colour, size = 28 }: { Icon: LucideIcon; colour: string; size?: number }) {
  return (
    <span className="badge" style={{ width: size, height: size, background: colour }} aria-hidden>
      <Icon />
    </span>
  )
}

export function SportBadge({ type, size }: { type: string; size?: number }) {
  const { Icon, colour } = kindOf(type)
  return <Badge Icon={Icon} colour={colour} size={size} />
}
