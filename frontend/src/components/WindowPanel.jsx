import PanelDialog from './PanelDialog.jsx'

export default function WindowPanel({ onClose }) {
  return <PanelDialog title="雪窗" onClose={onClose} className="window-panel">
    <div className="window-empty-state">
      <p>雪窗功能正在准备中</p>
    </div>
  </PanelDialog>
}
