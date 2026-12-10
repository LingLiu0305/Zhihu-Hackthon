export default function ReturnReminder({ notice, onDismiss, onOpen }) {
  if (!notice) return null
  return <div className="wf-return-reminder" role="status" aria-live="polite">
    <p>{notice}</p>
    <div className="wf-return-reminder-actions">
      <button type="button" onClick={onOpen}>去看便签</button>
      <button type="button" aria-label="关闭归来提醒" onClick={onDismiss}>关闭</button>
    </div>
  </div>
}
