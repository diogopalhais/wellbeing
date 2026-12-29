import { X } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'

interface Props {
  title: string
  open: boolean
  onClose: () => void
  children: ReactNode
  /** Fills the screen on phones. */
  full?: boolean
}

/** A panel from the bottom on phones and in the centre on wide screens. The browser handles focus and Escape. */
export function Sheet({ title, open, onClose, children, full }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])
  return (
    <dialog
      ref={ref}
      className={full ? 'sheet full' : 'sheet'}
      aria-label={title}
      onClose={(e) => e.target === ref.current && onClose()}
      onPointerDown={(e) => e.target === ref.current && onClose()}
    >
      <div className="sheet-body">
        {!full && (
          <header className="sheet-header">
            <h2>{title}</h2>
            <button className="icon" aria-label="Close" onClick={onClose}>
              <X aria-hidden />
            </button>
          </header>
        )}
        {children}
      </div>
    </dialog>
  )
}
