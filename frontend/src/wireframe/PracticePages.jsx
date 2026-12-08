import { useState } from 'react'
import { Button, Card, Field, Tabs } from './ui.jsx'
import { publicPost, statuses } from './practice.js'

export const shareLabels = {
  private: '仅自己可见', draft: '公开草稿待发布', copied: '已复制，发布未确认', published: '我已发布 · 未核验',
}

export function PlanFields({ draft, edit }) {
  return <>
    <Field label="目标" value={draft.title} onChange={event => edit({ title: event.target.value })}/>
    <Field label="行动内容" multiline value={draft.action} onChange={event => edit({ action: event.target.value })}/>
    <div className="wf-row">
      <Field label="实践周期" value={draft.period} onChange={event => edit({ period: event.target.value })}/>
      <Field label="记录频率" value={draft.frequency} onChange={event => edit({ frequency: event.target.value })}/>
    </div>
  </>
}

export function PracticeList({ items, filter, setFilter, open }) {
  return <>
    <Tabs label="实践状态" choices={Object.values(statuses)} value={filter} onChange={setFilter}/>
    {items.filter(item => statuses[item.status] === filter).map(item => <Card key={item.id}>
      <h2>{item.title}</h2><p>{item.action}</p>
      <Button onClick={() => open(item.id)}>查看这次实践</Button>
    </Card>)}
    {!items.some(item => statuses[item.status] === filter) && <p className="wf-muted">这里暂时没有{filter}的实践。</p>}
  </>
}

export function PracticeDetail({ item, go, edit, openChat, footer, confirm, remove }) {
  const active = item.status === 'active'
  return <>
    <div className="wf-row"><small className="wf-tag">{statuses[item.status]}</small><small className="wf-tag">当前第{item.versions.length + 1}版</small></div>
    <h2>{item.title}</h2>
    <p>当前行动<br/>{item.action}</p>
    <small>{item.period} · {item.frequency}</small>
    {item.source && <p><Button onClick={() => go('experience', { source: item.source })}>来源与参考经验</Button></p>}
    {item.status === 'ready' && <div className="wf-actions">
      <Button onClick={() => confirm({
        title: '开始提醒',
        text: '时间仅在这台设备上留档。当前版本暂未接入通知投递。',
        extra: <Reminder value={item.reminder} save={value => edit({ reminder: value })}/>,
      })}>{item.reminder ? '已记录提醒时间：' + item.reminder.replace('T', ' ') : '未设置开始提醒'}</Button>
      <Button onClick={() => confirm({ title: '删除未开始的实践？', text: '这份方案会从实践列表移除。', label: '删除实践', action: remove })}>删除实践</Button>
    </div>}
    <h3>实践时间线</h3>
    {[...item.records].reverse().map(record => <div key={record.id}><small>{new Date(record.time).toLocaleDateString('zh-CN')} · 真实反馈 / 第{record.version}版</small><p>{record.text}</p></div>)}
    {item.startedAt && <small>{new Date(item.startedAt).toLocaleDateString('zh-CN')} · 开始实践 / 第1版</small>}
    {item.versions.length > 0 && <details><summary>查看当时方案与调整原因</summary>
      {item.versions.map((version, index) => <p key={index}>第{index + 1}版 · {version.action}<br/>{version.reason}</p>)}
    </details>}
    {active && <div className="wf-actions">
      <Button onClick={() => go('follow', { id: item.id })}>结合反馈调整方案</Button>
      <Button onClick={() => confirm({ title: '搁置这次实践？', text: '方案和记录会保留，可以随时继续。', action: () => edit({ status: 'paused' }) })}>搁置实践</Button>
      <Button onClick={() => go('review', { id: item.id })}>结束实践并复盘</Button>
    </div>}
    {item.status === 'ended' && <Button onClick={() => go('entry', { id: item.id })}>打开手帐</Button>}
    {footer(<>
      {item.status === 'ready' && <Button primary onClick={() => edit({ status: 'active', startedAt: Date.now() })}>开始这次实践</Button>}
      {active && <Button primary onClick={() => go('record', { id: item.id })}>记录真实情况</Button>}
      {item.status === 'paused' && <Button primary onClick={() => edit({ status: 'active' })}>继续这次实践</Button>}
      {item.status !== 'ended' && <Button onClick={() => openChat({ id: item.id, source: item.source })}>带着这次实践聊聊</Button>}
    </>)}
  </>
}

function Reminder({ value, save }) {
  const [time, setTime] = useState(value || '')
  const [saved, setSaved] = useState(false)
  return <>
    <Field label="提醒时间" type="datetime-local" value={time} onChange={event => { setTime(event.target.value); setSaved(false) }}/>
    <Button onClick={() => { save(time); setSaved(true) }}>保存时间</Button>
    {saved && <p role="status">{time ? '提醒时间已记录' : '已清除提醒时间'}</p>}
  </>
}

const reviewQuestions = [
  ['attempted', '这次实际尝试了吗？', ['尝试过', '没有真正尝试']],
  ['result', '这种方法适合你吗？', ['有一点帮助', '暂时无法判断']],
  ['next', '之后更想怎样？', ['以后可以再试', '先不继续']],
]

export function ReviewPage({ item, edit, submit, footer, close }) {
  const [editing, setEditing] = useState(false)
  const review = item.reviewDraft || { summary: item.records.at(-1)?.text || item.action }
  const set = patch => edit({ reviewDraft: { ...review, ...patch } })
  const complete = reviewQuestions.every(([key]) => review[key]) && review.summary.trim()
  return <>
    <p>关联实践：{item.title}<br/>本次记录、方案与讨论始终保留在同一次实践中。</p>
    <Card><h2>看山根据真实记录整理</h2>
      {editing ? <Field label="修正总结" multiline value={review.summary} onChange={event => set({ summary: event.target.value })}/> : <p>{review.summary}</p>}
      <Button onClick={() => setEditing(!editing)}>{editing ? '完成修正' : '这里不准确，修正一下'}</Button>
    </Card>
    {reviewQuestions.map(([key, label, choices]) => <fieldset key={key} className="wf-review-options"><legend>{label}</legend>
      {choices.map(value => <button key={value} aria-pressed={review[key] === value} onClick={() => set({ [key]: value })}>{value}</button>)}
    </fieldset>)}
    {footer(<><Button primary disabled={!complete} onClick={() => submit(review)}>{complete ? '提交复盘，生成手帐初稿' : '请先完成上方选择'}</Button>
      <Button onClick={close}>稍后继续，先回实践</Button></>)}
  </>
}

export function SharePage({ item, edit, close, footer }) {
  const [include, setInclude] = useState(false)
  const [error, setError] = useState('')
  const [step, setStep] = useState(item.sharing === 'copied' ? 'copied' : 'preview')
  const [copying, setCopying] = useState(false)
  const text = publicPost(item, include)
  const copy = async () => {
    setCopying(true)
    setError('')
    try {
      await navigator.clipboard.writeText(text)
      edit({ copiedPost: text, ...(item.sharing !== 'published' ? { sharing: 'copied' } : {}) })
      setStep('copied')
    } catch {
      setError('复制失败，可以长按公开正文手动复制。')
    } finally {
      setCopying(false)
    }
  }
  return <>
    <small>经验帖标题</small><Card>{item.title}</Card>
    <small>准备公开的正文</small><Card><p className="wf-pre">{text.split('\n\n').slice(1).join('\n\n')}</p></Card>
    <label className="wf-choice"><input type="checkbox" checked={include} disabled={!item.privateNote || copying} onChange={event => { setInclude(event.target.checked); setStep('preview') }}/>加入我手写的个人感想</label>
    <p className="wf-muted">{include ? '正文已包含已保存的个人感想。' : '当前正文不包含个人感想。'}</p>
    {item.copiedPost && <details><summary>查看上次复制的内容</summary><p className="wf-pre">{item.copiedPost}</p></details>}
    {error && <p role="alert">{error}</p>}
    {step === 'copied' && <p role="status">已复制，发布未确认</p>}
    {step === 'returned' && <Card><h2>这次发布了吗？</h2><p>我们暂时无法从知乎核验，你可以自行标记。</p>
      <Button onClick={() => { edit({ sharing: 'published' }); close() }}>我已发布 · 未核验</Button>
      <Button onClick={close}>还没发 / 暂不确定</Button>
      <Button onClick={close}>稍后再记，返回手帐</Button>
    </Card>}
    {footer(<>
      <Button primary disabled={copying} onClick={copy}>{copying ? '正在复制…' : '确认这份内容并复制'}</Button>
      {step === 'copied' && <a href="https://www.zhihu.com/creator" target="_blank" rel="noreferrer" onClick={() => setStep('returned')}>前往知乎发布 ↗</a>}
      <Button onClick={() => { if (item.sharing === 'private') edit({ sharing: 'draft' }); close() }}>暂不分享，保留公开草稿</Button>
    </>)}
  </>
}
