export default function PracticeSources({ sources }) {
  if (!sources?.length) return null

  return (
    <details className="message-sources">
      <summary>复盘引用（{sources.length}）</summary>
      <ul>
        {sources.map(source => <li key={source.id}>
          <a href={source.url} target="_blank" rel="noopener noreferrer">{source.title}</a>
        </li>)}
      </ul>
    </details>
  )
}
