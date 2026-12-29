import type { Day } from '@wellbeing/api/types'
import { ChevronLeft, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { levelOf, QUESTIONS } from './describe'
import { feelOf, levelFeel } from './shape'
import { DayShape } from './DayShape'
import type { Store } from './store'

/** One question on each screen. The answers use the same scale of shapes as the calendar. An answer changes the shape, then the next question follows. */
export function CheckIn({ day, store, onClose }: { day: Day; store: Store; onClose: () => void }) {
  const [step, setStep] = useState(0)
  const [direction, setDirection] = useState<'next' | 'back'>('next')
  const advance = useRef<ReturnType<typeof setTimeout>>(undefined)
  const question = QUESTIONS[step]
  const total = QUESTIONS.length + 1

  const go = (to: number) => {
    clearTimeout(advance.current)
    setDirection(to > step ? 'next' : 'back')
    setStep(to)
  }
  const answer = (value: number) => {
    store.editDay(day.date, { [question.key]: value })
    clearTimeout(advance.current)
    // Long enough to see the shape change.
    advance.current = setTimeout(() => go(step + 1), 650)
  }

  useEffect(() => () => clearTimeout(advance.current), [])
  useEffect(() => {
    if (!question) return
    const onKey = (e: KeyboardEvent) => {
      if (/^[1-5]$/.test(e.key) && !e.metaKey && !e.ctrlKey && !e.altKey) answer(Number(e.key))
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  })

  const value = question ? day[question.key] : null
  return (
    <div className="checkin">
      <header className="checkin-header">
        <button className="icon" aria-label="Previous question" disabled={step === 0} onClick={() => go(step - 1)}>
          <ChevronLeft aria-hidden />
        </button>
        <div className="progress" role="img" aria-label={`Step ${step + 1} of ${total}`}>
          {Array.from({ length: total }, (_, i) => (
            <span key={i} className={i <= step ? 'on' : ''} />
          ))}
        </div>
        <button className="icon" aria-label="Close check-in" onClick={onClose}>
          <X aria-hidden />
        </button>
      </header>

      <div className="checkin-shape">
        <DayShape feel={feelOf(day)} size={240} live />
      </div>

      <div className={`checkin-step ${direction}`} key={step}>
        {question ? (
          <>
            <h2>{question.ask}</h2>
            <div className="answers" role="group" aria-label={question.label}>
              {question.words.map((word, i) => (
                <button key={word} aria-pressed={value === i + 1} onClick={() => answer(i + 1)}>
                  <DayShape feel={levelFeel(levelOf(question.key, i + 1))} size={52} />
                  <span>{word}</span>
                </button>
              ))}
            </div>
            <div className="checkin-actions">
              {value !== null && (
                <button className="quiet" onClick={() => store.editDay(day.date, { [question.key]: null })}>
                  Clear answer
                </button>
              )}
              <button className="quiet" onClick={() => go(step + 1)}>
                {value === null ? 'Skip' : 'Next'}
              </button>
            </div>
          </>
        ) : (
          <>
            <h2>
              <label htmlFor="checkin-note">Anything to remember?</label>
            </h2>
            <textarea
              id="checkin-note"
              rows={4}
              maxLength={10_000}
              placeholder="A long walk, a hard call, a good dinner"
              value={day.note}
              onChange={(e) => store.editDay(day.date, { note: e.target.value })}
            />
            <button className="primary wide" onClick={onClose}>
              Finish check-in
            </button>
          </>
        )}
      </div>
    </div>
  )
}
