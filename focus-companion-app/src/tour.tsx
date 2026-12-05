import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'

// A first-run walkthrough: each step dims the room, rings one control with a dotted outline,
// and draws a dotted hand-drawn arrow from a little note to it.
export interface TourStep {
  target: string // value of the element's data-tour attribute
  title: string
  body: string
  /** Let the person click the highlighted control while this step is showing. Clicking it on the last step ends the tour. */
  interactive?: boolean
  /** Clicking the control opens a dialog: the tour steps aside, then moves on once the dialog closes. */
  advanceOnClick?: boolean
  /** Ask the room to celebrate (the buddy hops) when this step appears. */
  celebrate?: boolean
}

interface Box { top: number; left: number; width: number; height: number }

const NOTE_WIDTH = 250
const GAP = 64 // space between the note and the control the arrow points at
const EDGE = 16

// Several elements can share a data-tour value; the ring goes around all of them
function measure(target: string): Box | null {
  const rects = Array.from(document.querySelectorAll(`[data-tour="${target}"]`))
    .map((element) => element.getBoundingClientRect())
    .filter((rect) => rect.width > 0 || rect.height > 0)
  if (rects.length === 0) return null
  const top = Math.min(...rects.map((rect) => rect.top))
  const left = Math.min(...rects.map((rect) => rect.left))
  const right = Math.max(...rects.map((rect) => rect.right))
  const bottom = Math.max(...rects.map((rect) => rect.bottom))
  return { top, left, width: right - left, height: bottom - top }
}

export function Tour({ steps, onDone, hidden = false, onCelebrate }: {
  steps: TourStep[]
  onDone: () => void
  /** True while a dialog is open over the room: the tour hides but keeps its place. */
  hidden?: boolean
  onCelebrate?: () => void
}) {
  const [index, setIndex] = useState(0)
  // After an advanceOnClick control is used: wait for its dialog to open, then to close, then go on
  const [waiting, setWaiting] = useState<'none' | 'open' | 'close'>('none')
  const paused = hidden || waiting !== 'none'
  const [box, setBox] = useState<Box | null>(null)
  const [viewport, setViewport] = useState({ width: window.innerWidth, height: window.innerHeight })
  const step = steps[index]
  const isLast = index === steps.length - 1

  const next = useCallback(() => {
    if (isLast) onDone()
    else setIndex((current) => current + 1)
  }, [isLast, onDone])

  const stepAside = useCallback(() => {
    if (isLast) onDone()
    else setWaiting('open')
  }, [isLast, onDone])

  useEffect(() => {
    if (waiting === 'open') {
      if (hidden) {
        setWaiting('close')
        return
      }
      // If no dialog shows up after all, just carry on
      const fallback = window.setTimeout(() => {
        setWaiting('none')
        setIndex((current) => Math.min(current + 1, steps.length - 1))
      }, 1500)
      return () => window.clearTimeout(fallback)
    }
    if (waiting === 'close' && !hidden) {
      setWaiting('none')
      setIndex((current) => Math.min(current + 1, steps.length - 1))
    }
  }, [waiting, hidden, steps.length])

  const celebrateRef = useRef(onCelebrate)
  useEffect(() => {
    celebrateRef.current = onCelebrate
  }, [onCelebrate])
  useEffect(() => {
    if (!paused && step.celebrate) celebrateRef.current?.()
  }, [paused, step.celebrate, index])

  // Measure the target now and whenever the window resizes or the layout settles
  useLayoutEffect(() => {
    const update = () => {
      setViewport({ width: window.innerWidth, height: window.innerHeight })
      setBox(measure(step.target))
    }
    update()
    const settle = window.setTimeout(update, 320)
    window.addEventListener('resize', update)
    return () => {
      window.clearTimeout(settle)
      window.removeEventListener('resize', update)
    }
  }, [step.target])

  // On interactive steps the highlighted control (and the note) take clicks; everything else stays blocked
  useEffect(() => {
    if (!step.interactive || paused) return
    const block = (event: Event) => {
      const element = event.target instanceof Element ? event.target : null
      if (element?.closest('.tour-note')) return
      if (element?.closest(`[data-tour="${step.target}"]`)) {
        if (event.type === 'click' && step.advanceOnClick) stepAside()
        return
      }
      event.preventDefault()
      event.stopPropagation()
    }
    const events = ['pointerdown', 'mousedown', 'click'] as const
    for (const type of events) window.addEventListener(type, block, true)
    return () => {
      for (const type of events) window.removeEventListener(type, block, true)
    }
  }, [step.interactive, step.advanceOnClick, step.target, paused, stepAside])

  useEffect(() => {
    if (paused) return
    const onKey = (event: KeyboardEvent) => {
      // Enter or Space on the highlighted control works the control rather than moving the tour on
      if (event.target instanceof Element && event.target.closest(`[data-tour="${step.target}"]`)) {
        if (step.advanceOnClick && (event.key === 'Enter' || event.key === ' ')) stepAside()
        if (event.key !== 'Escape') return
      }
      if (event.key === 'Escape') onDone()
      if (event.key === 'Enter' || event.key === 'ArrowRight') next()
      if (event.key === 'ArrowLeft') setIndex((current) => Math.max(0, current - 1))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [next, onDone, step.target, step.advanceOnClick, paused, stepAside])

  if (paused) return null

  const note = (
    <>
      <p className="tour-step-count">{index + 1} of {steps.length}</p>
      <h3 id="tour-title">{step.title}</h3>
      <p className="tour-body">{step.body}</p>
      <div className="tour-actions">
        <button className="tour-skip" onClick={onDone}>Skip tour</button>
        <div className="tour-nav">
          {index > 0 && <button className="tour-back" onClick={() => setIndex(index - 1)}>Back</button>}
          <button className="tour-next" onClick={next} autoFocus>{isLast ? 'Got it!' : 'Next'}</button>
        </div>
      </div>
    </>
  )

  // Target missing (e.g. a different screen is showing): show the note centred, without an arrow
  if (!box) {
    return (
      <div className="tour-layer" role="dialog" aria-modal="true" aria-labelledby="tour-title">
        <div className="tour-note tour-note-centered" style={{ width: NOTE_WIDTH }}>{note}</div>
      </div>
    )
  }

  const centerX = box.left + box.width / 2
  const centerY = box.top + box.height / 2
  const noteAbove = centerY > viewport.height / 2
  // Nudge the note toward the middle of the window so the arrow bends a little
  const towardMiddle = centerX < viewport.width / 2 ? 40 : -40
  const noteLeft = Math.min(
    Math.max(centerX - NOTE_WIDTH / 2 + towardMiddle, EDGE),
    viewport.width - NOTE_WIDTH - EDGE,
  )
  const noteCenterX = noteLeft + NOTE_WIDTH / 2

  const start = {
    x: noteCenterX,
    y: noteAbove ? box.top - GAP : box.top + box.height + GAP,
  }
  const end = {
    x: centerX,
    y: noteAbove ? box.top - 10 : box.top + box.height + 10,
  }
  // Bow the curve sideways so it reads as a hand-drawn arrow rather than a straight line
  const bend = noteCenterX <= centerX ? 1 : -1
  const control = {
    x: (start.x + end.x) / 2 - bend * 38,
    y: (start.y + end.y) / 2,
  }

  const noteStyle = noteAbove
    ? { left: noteLeft, bottom: viewport.height - start.y + 6, width: NOTE_WIDTH }
    : { left: noteLeft, top: start.y + 6, width: NOTE_WIDTH }

  return (
    <div className={`tour-layer ${step.interactive ? 'tour-layer-interactive' : ''}`} role="dialog" aria-modal="true" aria-labelledby="tour-title">
      <div
        className="tour-ring"
        style={{ top: box.top - 7, left: box.left - 7, width: box.width + 14, height: box.height + 14 }}
      />
      <svg className="tour-arrow" width={viewport.width} height={viewport.height} aria-hidden="true">
        <defs>
          <marker id="tour-arrowhead" viewBox="0 0 12 12" refX="9" refY="6" markerWidth="10" markerHeight="10" orient="auto-start-reverse">
            <path d="M2 2L10 6L2 10" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </marker>
        </defs>
        <path
          key={index}
          className="tour-arrow-path"
          d={`M${start.x} ${start.y} Q${control.x} ${control.y} ${end.x} ${end.y}`}
          markerEnd="url(#tour-arrowhead)"
        />
      </svg>
      <div className="tour-note" style={noteStyle}>{note}</div>
    </div>
  )
}
