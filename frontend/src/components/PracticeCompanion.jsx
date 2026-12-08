import { coreAssets } from '../coreAssets.js'
export default function PracticeCompanion({ prompt, onContinue }) {
  return <aside className="practice-companion" aria-label="看山陪你实践">
    <img src={coreAssets.idle.src} alt=""/>
    <div><p>{prompt.text}</p>{prompt.detail && <details><summary>看看这一步</summary><p>{prompt.detail}</p></details>}</div>
    <button type="button" className="wf-link wf-text-link" onClick={onContinue}>{prompt.label}</button>
  </aside>
}
