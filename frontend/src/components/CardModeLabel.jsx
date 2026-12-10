// Retrieval-level metadata only; per-card demo and source fields stay independent.
export default function CardModeLabel({ cardMode }) {
  const label = cardMode === 'model' ? '看山整理'
    : cardMode === 'search_excerpt' ? '知乎搜索摘要' : null
  return label ? <span className="demo-tag">{label}</span> : null
}
