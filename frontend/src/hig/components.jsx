import { useEffect, useRef } from 'react'

/* ---- Crisp 24px / 1.5px stroke iOS HIG Icons ---- */
export function IconBack({ size = 24 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M15 5.5L8.5 12L15 18.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export function IconHome({ size = 24 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M4.5 10.5L12 4.5L19.5 10.5V19C19.5 19.55 19.05 20 18.5 20H5.5C4.95 20 4.5 19.55 4.5 19V10.5Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M9.5 20V14H14.5V20" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  )
}

export function IconMore({ size = 24 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="6" cy="12" r="1.6" fill="currentColor" />
      <circle cx="12" cy="12" r="1.6" fill="currentColor" />
      <circle cx="18" cy="12" r="1.6" fill="currentColor" />
    </svg>
  )
}

export function IconHistory({ size = 22 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M4.5 12A7.5 7.5 0 1 0 6.7 6.7L4.5 8.8" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M4.5 5V8.8H8.3" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M12 8.2V12.2L14.8 13.8" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export function IconNewChat({ size = 22 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 5H6.5C5.4 5 4.5 5.9 4.5 7V17.5C4.5 18.6 5.4 19.5 6.5 19.5H17C18.1 19.5 19 18.6 19 17.5V12" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M17.8 4.7C18.4 4.1 19.3 4.1 19.9 4.7C20.5 5.3 20.5 6.2 19.9 6.8L12.6 14.1L9.5 15L10.4 11.9L17.8 4.7Z" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export function IconSparkle({ size = 14 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 3L14.2 9.8L21 12L14.2 14.2L12 21L9.8 14.2L3 12L9.8 9.8L12 3Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
    </svg>
  )
}

export function IconSearch({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="11" cy="11" r="6.8" stroke="currentColor" strokeWidth="1.7" />
      <path d="M16.2 16.2L20 20" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  )
}

export function IconClose({ size = 20 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path d="M5.5 5.5L14.5 14.5M14.5 5.5L5.5 14.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  )
}

export function IconMic({ size = 20 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="9" y="3.5" width="6" height="11" rx="3" stroke="currentColor" strokeWidth="1.7" />
      <path d="M6 11.5C6 14.81 8.69 17.5 12 17.5C15.31 17.5 18 14.81 18 11.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      <path d="M12 17.5V21M9 21H15" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  )
}

export function IconSend({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 19V5M12 5L6.5 10.5M12 5L17.5 10.5" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export function IconBook({ size = 28 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M5 4.5H16.5C17.88 4.5 19 5.62 19 7V19.5H7C5.9 19.5 5 18.6 5 17.5V4.5Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M8.5 9H15.5M8.5 12.5H13.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  )
}

export function IconCompass({ size = 28 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.6" />
      <path d="M15.2 8.8L13.4 13.4L8.8 15.2L10.6 10.6L15.2 8.8Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  )
}

function StatusBarIcons({ light }) {
  const color = light ? '#FFFFFF' : '#20252B'
  return (
    <div className="hig-statusbar-icons" aria-hidden="true">
      <svg width="14" height="10" viewBox="0 0 14 10" fill="none">
        <rect x="0.5" y="6.5" width="2.2" height="3.5" rx="0.8" fill={color} />
        <rect x="4" y="4.5" width="2.2" height="5.5" rx="0.8" fill={color} />
        <rect x="7.5" y="2.5" width="2.2" height="7.5" rx="0.8" fill={color} />
        <rect x="11" y="0.5" width="2.2" height="9.5" rx="0.8" fill={color} />
      </svg>
      <svg width="14" height="10" viewBox="0 0 16 12" fill="none">
        <path d="M1.5 4.2C5.1 0.8 10.9 0.8 14.5 4.2" stroke={color} strokeWidth="1.5" strokeLinecap="round" />
        <path d="M4.2 7C6.3 5 9.7 5 11.8 7" stroke={color} strokeWidth="1.5" strokeLinecap="round" />
        <circle cx="8" cy="10" r="1.2" fill={color} />
      </svg>
      <svg width="24" height="11" viewBox="0 0 24 11" fill="none">
        <rect x="0.75" y="0.75" width="19.5" height="9.5" rx="2.6" stroke={color} strokeWidth="1.2" />
        <rect x="2.5" y="2.5" width="14" height="6" rx="1.2" fill={color} />
        <path d="M22 3.8V7.2" stroke={color} strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    </div>
  )
}

/* ---- 1. Top Navigation Bar ---- */
export function TopNav({ title, leftKind = 'none', onLeft, rightMore, onRight, rightSlot = null, overlay = false }) {
  const leftLabel = leftKind === 'home' ? '返回雪屋' : '返回'
  return (
    <header className={`hig-topnav ${overlay ? 'hig-topnav--overlay' : ''}`}>
      <div className="hig-statusbar" aria-hidden="true">
        <span>9:41</span>
        <StatusBarIcons light={overlay} />
      </div>
      <div className={`hig-navbar ${rightSlot ? 'hig-navbar--slot' : ''}`}>
        <div className="hig-nav-side hig-nav-side--left">
          {leftKind !== 'none' ? (
            <button type="button" className="hig-nav-btn" onClick={onLeft} aria-label={leftLabel}>
              {leftKind === 'home' ? <IconHome /> : <IconBack />}
            </button>
          ) : (
            <span className="hig-nav-btn hig-nav-btn--spacer" aria-hidden="true" />
          )}
        </div>
        <h1 className="hig-nav-title">{title}</h1>
        <div className="hig-nav-side hig-nav-side--right">
          {rightSlot ? (
            rightSlot
          ) : rightMore ? (
            <button type="button" className="hig-nav-btn" onClick={onRight} aria-label="更多操作" aria-haspopup="dialog">
              <IconMore />
            </button>
          ) : (
            <span className="hig-nav-btn hig-nav-btn--spacer" aria-hidden="true" />
          )}
        </div>
      </div>
    </header>
  )
}

/* ---- 2. Button (primary / secondary / destructive / disabled) ---- */
export function Button({ variant = 'primary', compact = false, className = '', children, ...props }) {
  return (
    <button
      type="button"
      className={`hig-btn hig-btn--${variant} ${compact ? 'hig-btn--compact' : ''} ${className}`}
      {...props}
    >
      {children}
    </button>
  )
}

/* ---- 3. StatusTag ---- */
export function StatusTag({ label, tone = 'neutral' }) {
  return <span className={`hig-tag hig-tag--${tone}`}>{label}</span>
}

/* ---- 4. LinkRow ---- */
export function LinkRow({ label, onClick, white = false, rightText = '›', disabled = false }) {
  return (
    <button
      type="button"
      className={`hig-link-row ${white ? 'hig-link-row--white' : ''}`}
      onClick={onClick}
      disabled={disabled}
    >
      <span className="hig-link-row-text">{label}</span>
      <span className="hig-link-row-arrow" aria-hidden="true">{rightText}</span>
    </button>
  )
}

/* ---- 5. PlanCard (Reusable Structured Plan Card for C01-P / C01-PS / C01-PA) ---- */
export function PlanCard({ plan, statusLabel, statusTone = 'brand', onOpenDetail, actions }) {
  return (
    <section className="hig-card hig-card--outlined" aria-label={`实践计划：${plan.title}`}>
      <div
        role={onOpenDetail ? 'button' : undefined}
        tabIndex={onOpenDetail ? 0 : undefined}
        onClick={onOpenDetail}
        onKeyDown={onOpenDetail ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpenDetail() } } : undefined}
        style={onOpenDetail ? { cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 12 } : { display: 'flex', flexDirection: 'column', gap: 12 }}
      >
        <div className="hig-page-title-row">
          <h2 style={{ margin: 0, fontSize: 19, lineHeight: '26px', fontWeight: 600, color: 'var(--sh-ink)', wordBreak: 'break-word' }}>
            {plan.title}
          </h2>
          <StatusTag label={statusLabel} tone={statusTone} />
        </div>

        <div className="hig-kv-block">
          <p className="hig-kv-label">目标</p>
          <p className="hig-kv-value">{plan.goal}</p>
        </div>

        <div className="hig-kv-block">
          <p className="hig-kv-label">{plan.stages?.length ? '行动安排（多阶段）' : '怎么做'}</p>
          {plan.stages?.length ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {plan.stages.map((st, idx) => (
                <p key={idx} className="hig-kv-value" style={{ fontSize: 14, lineHeight: '21px' }}>
                  <strong>{st.name}</strong>（{st.span}）：{st.detail}
                </p>
              ))}
            </div>
          ) : (
            <p className="hig-kv-value">{plan.action}</p>
          )}
        </div>

        <div className="hig-metrics-row">
          <div className="hig-kv-block">
            <p className="hig-kv-label">建议周期</p>
            <p className="hig-kv-value" style={{ fontSize: 14 }}>{plan.period}</p>
          </div>
          <div className="hig-kv-block">
            <p className="hig-kv-label">何时记录</p>
            <p className="hig-kv-value" style={{ fontSize: 14 }}>{plan.frequency}</p>
          </div>
        </div>

        {plan.source?.title ? (
          <p style={{ margin: 0, fontSize: 12, lineHeight: '18px', fontWeight: 500, color: 'var(--sh-brand)' }}>
            参考知乎经验 · {plan.source.title}{plan.source.demo ? '（示例）' : ''}
          </p>
        ) : null}

        {onOpenDetail ? (
          <p style={{ margin: 0, fontSize: 12, lineHeight: '18px', color: 'var(--sh-muted)' }}>
            点击卡片展开完整计划 ›
          </p>
        ) : null}
      </div>

      {actions ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 2 }}>
          {actions}
        </div>
      ) : null}
    </section>
  )
}

/* ---- 6. ContentCard (Priority List Item) ---- */
export function ContentListItem({ title, summary, meta, statusLabel, statusTone = 'neutral', onClick }) {
  return (
    <button type="button" className="hig-list-item" onClick={onClick}>
      <div className="hig-list-item-head">
        <h3 className="hig-list-item-title">{title}</h3>
        {statusLabel ? <StatusTag label={statusLabel} tone={statusTone} /> : null}
      </div>
      {summary ? <p className="hig-list-item-summary">{summary}</p> : null}
      <div className="hig-list-item-foot">
        <span>{meta}</span>
        <span aria-hidden="true" style={{ fontSize: 16, lineHeight: 1 }}>›</span>
      </div>
    </button>
  )
}

/* ---- 7. EmptyStateBlock ---- */
export function EmptyStateBlock({ icon, title, description, actions }) {
  return (
    <div className="hig-empty">
      <div className="hig-empty-icon">{icon}</div>
      <h2 className="hig-empty-title">{title}</h2>
      <p className="hig-empty-desc">{description}</p>
      {actions ? <div className="hig-empty-actions">{actions}</div> : null}
    </div>
  )
}

/* ---- 8. BottomSheet (32% Scrim, Anti-penetration, Safe Dismissal) ---- */
export function BottomSheet({ title, onClose, allowScrimClose = true, showClose = false, children }) {
  const sheetRef = useRef(null)

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose?.()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  return (
    <div
      className="hig-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget && allowScrimClose) {
          onClose?.()
        }
      }}
    >
      <div className="hig-sheet" ref={sheetRef} onClick={(e) => e.stopPropagation()}>
        <div className="hig-sheet-grabber" aria-hidden="true" />
        <div className="hig-sheet-header">
          <h2 className="hig-sheet-title">{title}</h2>
          {showClose ? (
            <button
              type="button"
              className="hig-nav-btn"
              onClick={onClose}
              aria-label="关闭浮层"
              style={{ marginRight: -8 }}
            >
              <IconClose />
            </button>
          ) : null}
        </div>
        {children}
      </div>
    </div>
  )
}

/* ---- 9. ChatComposer (56px Capsule) ---- */
export function ChatComposer({
  value,
  onChange,
  onSend,
  onStop,
  onVoice,
  onFocus,
  placeholder = '说说你现在想到的…',
  maxLength = 2000,
  disabled = false,
  autoFocus = false,
  sceneMode = false,
}) {
  return (
    <div className={`hig-composer-wrap ${sceneMode ? 'hig-composer-wrap--scene' : ''}`}>
      <form
        className="hig-composer"
        onSubmit={(e) => {
          e.preventDefault()
          if (!disabled) onSend?.()
        }}
      >
        <div className="hig-composer-field" data-draft={value}>
          <textarea
            className="hig-composer-input"
            aria-label="聊天消息"
            placeholder={placeholder}
            maxLength={maxLength}
            rows={1}
            value={value}
            autoFocus={autoFocus}
            onFocus={onFocus}
            onChange={(e) => onChange?.(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing || e.keyCode === 229) return
              e.preventDefault()
              if (!disabled) onSend?.()
            }}
          />
        </div>
        <button
          type="button"
          className="hig-composer-icon-btn"
          onClick={onVoice}
          aria-label="语音输入"
        >
          <IconMic />
        </button>
        <button
          type={onStop ? 'button' : 'submit'}
          className="hig-composer-icon-btn hig-composer-icon-btn--send"
          disabled={!onStop && disabled}
          aria-label={onStop ? '停止回复' : '发送消息'}
          onClick={onStop}
        >
          {onStop ? <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
            <rect x="3" y="3" width="12" height="12" rx="2" fill="currentColor" />
          </svg> : <IconSend />}
        </button>
      </form>
    </div>
  )
}

/* ---- 10. VoiceRecordingSheet (C01-V Bottom Thumb Zone) ---- */
export function VoiceRecordingSheet({ onCancel, onFinish }) {
  return (
    <div className="hig-composer-wrap" role="region" aria-label="语音录音面板">
      <div className="hig-voice-panel">
        <div className="hig-voice-pulse">
          <span className="hig-voice-dot" aria-hidden="true" />
          <span>正在听你说 · 请说话…</span>
        </div>
        <p className="hig-meta" style={{ textAlign: 'center' }}>
          当前版本暂未接入语音转写，结束后将保留你原有文字草稿。
        </p>
        <div className="hig-footer-row">
          <Button variant="secondary" onClick={onCancel}>取消</Button>
          <Button variant="primary" onClick={onFinish}>说完了</Button>
        </div>
      </div>
    </div>
  )
}

/* ---- 11. ChoiceChipGroup (R01 / R01-A) ---- */
export function ChoiceChipGroup({ question, choices, value, onChange }) {
  return (
    <div className="hig-choice-group" role="group" aria-label={question}>
      <p className="hig-choice-question">{question}</p>
      <div className="hig-choice-row">
        {choices.map((choice) => {
          const selected = value === choice
          return (
            <button
              key={choice}
              type="button"
              aria-pressed={selected}
              className={`hig-choice-chip ${selected ? 'hig-choice-chip--selected' : ''}`}
              onClick={() => onChange(choice)}
            >
              {choice}
            </button>
          )
        })}
      </div>
    </div>
  )
}

/* ---- 12. DateTimePickerRow (S03 iOS Compact Picker) ---- */
export function DateTimePickerRow({ dateValue, timeValue, onDateChange, onTimeChange }) {
  return (
    <div className="hig-picker-row">
      <span style={{ fontSize: 15, fontWeight: 500, color: 'var(--sh-ink)' }}>提醒时间</span>
      <div className="hig-picker-pills">
        <input
          type="date"
          aria-label="提醒日期"
          className="hig-picker-input"
          value={dateValue}
          onChange={(e) => onDateChange(e.target.value)}
        />
        <input
          type="time"
          aria-label="提醒时刻"
          className="hig-picker-input"
          value={timeValue}
          onChange={(e) => onTimeChange(e.target.value)}
        />
      </div>
    </div>
  )
}

/* ---- 13. HomeIndicator ---- */
export function HomeIndicator({ overlay = false }) {
  return (
    <div className={`hig-home-indicator ${overlay ? 'hig-home-indicator--overlay' : ''}`} aria-hidden="true">
      <div className="hig-home-indicator-bar" />
    </div>
  )
}

/* ---- 14. Centered Confirm Modal (03A / 04A — 300px centered over 32% scrim) ---- */
export function ConfirmModal({
  title,
  description,
  cancelLabel = '取消',
  confirmLabel = '确认',
  confirmVariant = 'primary',
  onCancel,
  onConfirm,
}) {
  return (
    <div
      className="hig-modal-overlay"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel?.()
      }}
    >
      <div className="hig-modal" role="alertdialog" aria-modal="true" aria-label={title}>
        <h3 className="hig-modal-title">{title}</h3>
        {description ? <p className="hig-modal-desc">{description}</p> : null}
        <div className="hig-footer-row" style={{ gap: 12 }}>
          <Button variant="secondary" onClick={onCancel}>{cancelLabel}</Button>
          <Button variant={confirmVariant} onClick={onConfirm}>{confirmLabel}</Button>
        </div>
      </div>
    </div>
  )
}

/* ---- 15. Undo Snackbar (05) ---- */
export function UndoSnackbar({ message, actionLabel = '撤销', onAction }) {
  if (!message) return null
  return (
    <div className="hig-undo-bar" role="status" aria-live="polite">
      <span className="hig-undo-text">{message}</span>
      {onAction ? (
        <button type="button" className="hig-undo-btn" onClick={onAction}>
          {actionLabel}
        </button>
      ) : null}
    </div>
  )
}

/* ---- 14. Toast ---- */
export function ToastBanner({ message }) {
  if (!message) return null
  return (
    <div className="hig-toast" role="status" aria-live="polite">
      {message}
    </div>
  )
}
