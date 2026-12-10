import { useEffect, useId, useRef } from 'react'

const FOCUSABLE = 'button:not(:disabled), textarea:not(:disabled), input:not(:disabled), select:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])'

export default function PanelDialog({ title, onClose, children, className = '' }) {
  const overlayRef = useRef(null)
  const dialogRef = useRef(null)
  const closeRef = useRef(onClose)
  const inertedSiblings = useRef([])
  const titleId = useId()

  useEffect(() => { closeRef.current = onClose }, [onClose])

  useEffect(() => {
    const overlay = overlayRef.current
    if (!overlay) return
    const stage = overlay.parentElement
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    inertedSiblings.current = []
    let branch = overlay
    while (branch?.parentElement) {
      const parent = branch.parentElement
      for (const element of parent.children) {
        if (element !== branch) inertedSiblings.current.push({ element, wasInert: element.inert })
      }
      if (parent === document.body) break
      branch = parent
    }
    for (const { element } of inertedSiblings.current) element.inert = true
    dialogRef.current?.querySelector(FOCUSABLE)?.focus()

    const onKeyDown = event => {
      if (event.key === 'Escape') {
        event.preventDefault()
        closeRef.current?.()
        return
      }
      if (event.key !== 'Tab') return
      const dialog = dialogRef.current
      if (!dialog) return
      const items = [...dialog.querySelectorAll(FOCUSABLE)].filter(element => element.getClientRects().length > 0)
      if (!items.length) {
        event.preventDefault()
        dialog.focus()
        return
      }
      const first = items[0]
      const last = items[items.length - 1]
      if (event.shiftKey && (document.activeElement === first || !dialog.contains(document.activeElement))) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && (document.activeElement === last || !dialog.contains(document.activeElement))) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKeyDown)

    return () => {
      document.removeEventListener('keydown', onKeyDown)
      for (const { element, wasInert } of inertedSiblings.current) element.inert = wasInert
      inertedSiblings.current = []
      if (previousFocus?.isConnected && !previousFocus.inert) previousFocus.focus()
      else {
        const fallback = document.getElementById('home-conversation-draft') || stage
        if (fallback) {
          const hadTabIndex = fallback.hasAttribute('tabindex')
          if (!hadTabIndex) fallback.setAttribute('tabindex', '-1')
          fallback.focus()
          if (!hadTabIndex) fallback.removeAttribute('tabindex')
        }
      }
    }
  }, [])

  return <div ref={overlayRef} className="overlay" onMouseDown={event => { if (event.target === event.currentTarget) closeRef.current?.() }}>
    <section ref={dialogRef} className={`panel ${className}`.trim()} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}>
      <header className="panel-heading">
        <h2 id={titleId}>{title}</h2>
        <button className="close" type="button" onClick={() => closeRef.current?.()} aria-label={`关闭${title}`}>×</button>
      </header>
      <div className="panel-content">{children}</div>
    </section>
  </div>
}
