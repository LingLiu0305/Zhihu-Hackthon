/** Figma 420:11905. Entering review never ends a practice. */
export default function PracticeNavigationActions({ status, disabled, onReview, onPause, onResume }) {
  if (!['active', 'paused'].includes(status)) return null
  const paused = status === 'paused'
  return <div className="practice-navigation-actions" aria-label="实践操作">
    <button type="button" className="wf-icon-button" disabled={disabled} aria-label="完成并复盘" title="完成并复盘" onClick={onReview}>
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="9" y="2" width="6" height="4" rx="1" stroke="currentColor" strokeWidth="1.75"/><path d="M9 4H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-3m-6 10 2 2 4-4" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"/></svg>
    </button>
    <button type="button" className="wf-icon-button" disabled={disabled} aria-label={paused ? '恢复实践' : '暂停实践'} title={paused ? '恢复实践' : '暂停实践'} onClick={paused ? onResume : onPause}>
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">{paused ? <path d="m8 5 11 7-11 7V5Z" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round"/> : <path d="M8 5v14M16 5v14" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round"/>}</svg>
    </button>
  </div>
}
