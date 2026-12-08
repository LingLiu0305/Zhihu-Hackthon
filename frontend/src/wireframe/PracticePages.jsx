import { useState } from 'react'
import { Button, Card, EmptyState, Field, Sheet } from './ui.jsx'
import { publicPost, statuses } from './practice.js'

export const shareLabels = {
  private: '仅自己可见', draft: '公开草稿待发布', copied: '已复制，发布未确认', opened: '已打开知乎，发布未确认', published: '用户自报已发布 · 未核验',
}

export function PlanFields({ draft, edit }) {
  return <>
    <Card className="wf-plan-goal">
      <Field label="目标" value={draft.title} onChange={event => edit({ title: event.target.value })}/>
      <div className="wf-row">
        <Field label="实践周期" value={draft.period} onChange={event => edit({ period: event.target.value })}/>
        <Field label="记录频率" value={draft.frequency} onChange={event => edit({ frequency: event.target.value })}/>
      </div>
    </Card>
    <Card className="wf-plan-action"><Field label="行动内容" multiline value={draft.action} onChange={event => edit({ action: event.target.value })}/></Card>
  </>
}

export function PracticeList({ items, filter, setFilter, open }) {
  const [choosing, setChoosing] = useState(false)
  const [draft, setDraft] = useState([])
  const filters = ['未开始', '进行中', '已结束']
  const belongsToFilter = item => {
    const selected = Array.isArray(filter) ? filter : []
    return !selected.length || selected.includes(['active', 'paused'].includes(item.status) ? '进行中' : statuses[item.status])
  }
  return <>
    <div className="wf-list-toolbar"><h2>{filter.length ? filter.join('、') : '全部实践'}</h2><Button aria-label={'筛选实践状态：' + (filter.length ? filter.join('、') : '全部')} onClick={() => { setDraft(Array.isArray(filter) ? filter : []); setChoosing(true) }}>筛选</Button></div>
    {choosing && <Sheet title="实践状态筛选" close={() => setChoosing(false)}>
      {filters.map(value => <label className="wf-choice" key={value}><input type="checkbox" checked={draft.includes(value)} onChange={() => setDraft(previous => previous.includes(value) ? previous.filter(item => item !== value) : [...previous, value])}/>{value}</label>)}
      <div className="wf-row"><Button onClick={() => setDraft([])}>重置</Button><Button primary onClick={() => { setFilter(draft); setChoosing(false) }}>确认筛选</Button></div>
    </Sheet>}
    {items.filter(belongsToFilter).map(item => <Card key={item.id} className="wf-practice-list-item">
      <div className="wf-plan-heading"><h2>{item.title}</h2><small className="wf-tag">{statuses[item.status]}</small></div><p>{item.action}</p>{item.status === 'paused' && <small>暂停关心，仍在进行中</small>}
      <Button onClick={() => open(item.id)}>查看这次实践</Button>
    </Card>)}
    {!items.some(belongsToFilter) && <EmptyState title="还没有正在试的实践" detail="可以从和看山的对话里整理一个小计划，或调整筛选条件。"/>}
  </>
}

export function PracticeDetail({ item, go, edit, openReview, openChat, footer, confirm, remove, onEdit, live }) {
  const active = item.status === 'active'
  const [timelineOpen, setTimelineOpen] = useState(false)
  const latestRecord = item.records.at(-1)
  return <>
    <div className="wf-row"><small className="wf-tag">{statuses[item.status]}</small><small className="wf-tag">当前第{item.versions.length + 1}版</small></div>
    <h2>{item.title}</h2>
    {item.status === 'paused' && <p className="wf-paused-banner">实践已暂停，方案与记录保留。恢复后可继续记录。</p>}
    <section className="wf-practice-summary"><small>当前行动</small><p>{item.action}</p><div className="wf-plan-meta"><div><small>建议周期</small><p>{item.period}</p></div><div><small>记录或交流</small><p>{item.frequency}</p></div></div></section>
    {item.source && <p><Button onClick={() => go('experience', { source: item.source })}>来源与参考经验</Button></p>}
    {item.status === 'ready' && <div className="wf-actions">
      <Button onClick={onEdit}>编辑未开始方案</Button>
      <Button onClick={() => confirm({
        title: '开始提醒',
        text: live ? '时间随实践保存。' : '时间保存在这台设备。',
        extra: <Reminder value={item.reminder} save={(value, done) => edit({ reminder: value }, done)}/>,
      })}>{item.reminder ? '已记录提醒时间：' + item.reminder.replace('T', ' ') : '未设置开始提醒'}</Button>
      <Button onClick={() => confirm({ title: '删除未开始的实践？', text: '删除后这份实践会从列表移除。', label: '删除实践', action: remove })}>删除实践</Button>
    </div>}
    <section className="wf-practice-latest"><h3>最新实践记录</h3>
      {latestRecord ? <><small>{new Date(latestRecord.time).toLocaleDateString('zh-CN')} · 第{latestRecord.version}版</small><p>{latestRecord.text}</p></> : <p className="wf-muted">还没有写下真实反馈。试过之后，记录一点观察或感受就好。</p>}
      <Button className="wf-text-link" aria-expanded={timelineOpen} onClick={() => setTimelineOpen(value => !value)}>{timelineOpen ? '收起实践时间线' : '查看完整实践时间线'} ›</Button>
      {timelineOpen && <div className="wf-practice-timeline-list">
        {[...item.records].reverse().map(record => <article key={record.id}><small>{new Date(record.time).toLocaleDateString('zh-CN')} · 真实反馈 / 第{record.version}版</small><p>{record.text}</p></article>)}
        {item.startedAt && <small>{new Date(item.startedAt).toLocaleDateString('zh-CN')} · 开始实践 / 第1版</small>}
      </div>}
    </section>
    {item.versions.length > 0 && <details><summary>查看当时方案与调整原因</summary>
      {item.versions.map((version, index) => <p key={index}>第{version.version || index + 1}版 · 原做法：{version.from || version.action}<br/>{version.to && <>新做法：{version.to}<br/></>}原因：{version.reason}</p>)}
    </details>}
    {active && <div className="wf-actions">
      <Button onClick={() => go('follow', { id: item.id })}>结合反馈调整方案</Button>
    </div>}
    {item.status === 'paused' && <div className="wf-actions"><Button onClick={() => go('follow', { id: item.id })}>搁置期间调整方案</Button></div>}
    {item.status === 'ended' && item.agentJournalSaved && <Button onClick={() => go('agent-practice', { id: item.id })}>打开复盘手帐</Button>}
    {item.status === 'ended' && (!item.agentJournalSaved || item.journalStatus === 'ready') && <Button onClick={() => go(item.journalStatus === 'ready' || !item.journalStatus ? 'entry' : 'done', { id: item.id })}>{item.journalStatus === 'ready' || !item.journalStatus ? '打开手帐' : '继续准备手帐'}</Button>}
    {footer(<>
      {item.status === 'ready' && <Button primary onClick={() => edit({ status: 'active', startedAt: new Date().toISOString() })}>开始这次实践</Button>}
      {active && <Button primary onClick={() => go('record', { id: item.id })}>记录反馈</Button>}
      {item.status === 'paused' && <Button primary onClick={() => edit({ status: 'active', resumedAt: new Date().toISOString() })}>继续这次实践</Button>}
      {item.status !== 'ended' && <Button onClick={() => openChat({ id: item.id, source: item.source })}>和看山聊聊</Button>}
    </>)}
  </>
}

function Reminder({ value, save }) {
  const [time, setTime] = useState(value || '')
  const [saved, setSaved] = useState(false)
  return <>
    <p>此设置用于记录时间。</p>
    <Field label="提醒时间" type="datetime-local" value={time} onChange={event => { setTime(event.target.value); setSaved(false) }}/>
    <Button onClick={() => save(time, () => setSaved(true))}>保存时间</Button>
    {saved && <p role="status">{time ? '提醒时间已记录' : '已清除提醒时间'}</p>}
  </>
}

const reviewQuestions = [
  ['attempted', '这次实际尝试了吗？', ['尝试过', '没有真正尝试']],
  ['result', '这种方法适合你吗？', ['有一点帮助', '暂时无法判断']],
  ['next', '之后更想怎样？', ['以后可以再试', '先不继续']],
]

export function ReviewPage({ item, live, edit, submit, footer, close }) {
  const [editing, setEditing] = useState(false)
  const review = item.reviewDraft || { summary: item.records.at(-1)?.text || item.action }
  const set = patch => edit({ reviewDraft: { ...review, ...patch } })
  const complete = reviewQuestions.every(([key]) => review[key]) && review.summary.trim()
  return <>
    <h2>{item.title}</h2>
    <Card><h3>这次实践回顾</h3><small>{live ? '根据实践记录准备，确认后保存复盘' : '本地复盘草稿 · 非模型结果'}</small>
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
  const [demoCopy, setDemoCopy] = useState(false)
  const initialBody = publicPost(item).split('\n\n').slice(1).join('\n\n')
  const [title, setTitle] = useState(item.publicTitleDraft ?? item.title)
  const [body, setBody] = useState(item.publicBodyDraft ?? initialBody)
  const [include, setInclude] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const [copying, setCopying] = useState(false)
  const publicBody = body.trim() + (include && item.privateNote ? '\n\n个人感想：' + item.privateNote : '')
  const snapshot = title.trim() + '\n\n' + publicBody
  const updatePublicDraft = patch => edit({ ...patch, ...(item.sharing === 'private' ? { sharing: 'draft' } : {}) })
  const copy = async () => {
    if (!title.trim() || !body.trim() || copying) return
    setCopying(true)
    setError('')
    try {
      await navigator.clipboard.writeText(snapshot)
      const persisted = edit({ copiedPost: snapshot, copiedAt: new Date().toISOString(), publicTitleDraft: title, publicBodyDraft: body,
        ...(item.sharing !== 'published' ? { sharing: 'copied' } : {}) })
      setCopied(true)
      if (!persisted) setError('内容已复制，但本地状态保存失败；请先保留编辑框中的文字。')
    } catch {
      setError('复制失败，标题与正文仍在编辑框中。请重试或手动复制。')
    } finally {
      setCopying(false)
    }
  }
  return <>
    <aside className="wf-share-preview"><span className="wf-share-window" aria-hidden="true">雪窗投递</span><div><small>公开草稿预览 · 尚未发布</small><h3>{title || '准备分享的这份经验'}</h3><p>私人手帐内容保留</p></div></aside>
    <small>根据实践记录整理的本地草稿 · 非模型生成</small>
    <Field label="经验帖标题" value={title} onChange={event => { setTitle(event.target.value); setCopied(false); updatePublicDraft({ publicTitleDraft: event.target.value }) }}/>
    <Field label="准备公开的正文" multiline value={body} onChange={event => { setBody(event.target.value); setCopied(false); updatePublicDraft({ publicBodyDraft: event.target.value }) }}/>
    <label className="wf-choice"><input type="checkbox" checked={include} disabled={!item.privateNote || copying} onChange={event => setInclude(event.target.checked)}/>本次复制时加入已保存的私人感想</label>
    <p className="wf-muted">私人感想默认不进入正文；修改私人内容不会改动已经复制的公开快照。</p>
    {item.copiedPost && <details><summary>查看上次已复制的内容</summary><p className="wf-pre">{item.copiedPost}</p></details>}
    {error && <p role="alert">{error}</p>}
    {copied && <p role="status">已复制到剪贴板，尚未发布。</p>}
    {item.sharing === 'opened' && <p role="status">已打开知乎；是否发布仍由你确认。</p>}
    {item.sharing === 'published' && <p role="status">你已自报发布，尚未得到知乎核验。</p>}
    <label className="wf-choice"><input type="checkbox" disabled/>匿名发布 · 尚未接通</label>
    <p>正式发布接口尚未接通。当前内容仍为私人草稿，复制和自报均不代表公开。</p>
    {footer(<>
      <Button primary disabled>确认发布 · 尚未接通</Button>
      <Button onClick={() => setDemoCopy(!demoCopy)}>复制演示工具{demoCopy ? ' · 收起' : ''}</Button>
      {demoCopy && <Button disabled={copying || !title.trim() || !body.trim()} onClick={copy}>{copying ? '正在复制…' : '演示：确认内容并复制'}</Button>}
      {(copied || item.copiedPost) && <Button onClick={() => {
        const opened = window.open('https://www.zhihu.com/creator', '_blank')
        if (!opened) { setError('未能打开知乎，请允许新窗口后重试。'); return }
        opened.opener = null
        if (!edit({ sharing: 'opened', openedAt: new Date().toISOString() })) setError('知乎已打开，但本地状态未保存。')
      }}>前往知乎发布 ↗</Button>}
      <Button onClick={close}>暂不分享，保留公开草稿</Button>
    </>)}
  </>
}
