import { Fragment } from 'react'

function SourceList({ sources }) {
  if (!sources.length) return null
  return <ul className="message-sources message-source-links">
    {sources.map(({ sourceId, title, url, attribution }) => <li key={sourceId}>
      <a href={url} target="_blank" rel="noopener noreferrer">知乎 · {title}</a>
      {attribution?.quote && <details>
        <summary>查看引用片段</summary>
        <blockquote>{attribution.quote}</blockquote>
      </details>}
    </li>)}
  </ul>
}

export default function ConversationAnswer({ content, sources = [] }) {
  if (!sources.length) return content ? <div>{content}</div> : null
  const lines = content?.split("\n") ?? []
  const attributed = lines.map(() => [])
  const otherSources = []
  for (const source of sources) {
    const advice = source.attribution?.advice
    const index = advice ? lines.findIndex(line => line.includes(advice)) : -1
    if (index < 0) otherSources.push(source)
    else attributed[index].push(source)
  }
  return <>
    {lines.map((line, index) => <Fragment key={index}>
      {index > 0 && '\n'}
      <span>{line}</span>
      <SourceList sources={attributed[index]}/>
    </Fragment>)}
    <SourceList sources={otherSources}/>
  </>
}
