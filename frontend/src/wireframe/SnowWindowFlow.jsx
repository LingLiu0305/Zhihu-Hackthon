import { Button } from './ui.jsx'

export const initialWindowPost = {
  title: '按内容休息后，我的一次阅读尝试',
  body: '我试过读完一个小节再休息，后来把范围缩小到两段。不设铃声时没那么急，但第二节仍会累。复盘后，我觉得允许自己慢一点，比只盯着时间更重要。这是一次真实尝试，还不能判断长期效果。',
  anonymous: false,
  published: false,
  publishedAt: null,
}

export function SnowWindowEditor({ post, update, publish, openJournal, practices, openPractice, storageError }) {
  return <div className="wf-window-flow">
    <div className="wf-window-art" aria-hidden="true"><span>雪窗</span><span>看山</span></div>
    <p className="wf-window-caption">雪窗用于整理想分享的经验。这里先按低保真流程演示，内容保存在当前浏览器。</p>
    <label className="wf-window-field">经验帖标题
      <input value={post.title} maxLength={100} onChange={event => update(previous => ({ ...previous, title: event.target.value }), true)}/>
    </label>
    <label className="wf-window-field">准备公开的正文
      <textarea rows={7} value={post.body} maxLength={5000} onChange={event => update(previous => ({ ...previous, body: event.target.value }), true)}/>
    </label>
    <label className="wf-window-anonymous"><input type="checkbox" checked={post.anonymous}
      onChange={event => update(previous => ({ ...previous, anonymous: event.target.checked }), true)}/>匿名发布</label>
    <small>匿名选项仅用于原型预览，不会向知乎发布。</small>
    {practices.length > 0 && <details className="wf-window-practices"><summary>从我的手帐选择真实记录</summary>
      {practices.map(practice => <Button key={practice.id} onClick={() => openPractice(practice.id)}>{practice.title}</Button>)}
    </details>}
    {storageError && <p role="alert">浏览器未能保存草稿，文字仍留在页面；请先复制备份。</p>}
    <div className="wf-window-actions">
      <Button primary disabled={!post.title.trim() || !post.body.trim()} onClick={publish}>确认发布（本地演示）</Button>
      <Button onClick={openJournal}>返回手帐，保留分享草稿</Button>
    </div>
  </div>
}

export function SnowWindowPublic({ post, edit, save, unpublish, openJournal }) {
  return <div className="wf-window-flow wf-window-public">
    <div className="wf-window-tags"><span>已公开 · 本地演示</span><span>{post.publishedAt ? new Date(post.publishedAt).toLocaleDateString('zh-CN') : '未记录日期'}</span></div>
    <h2>{post.title}</h2>
    <p className="wf-window-caption">看山整理的实践总结</p>
    <div className="wf-window-copy">{post.body}</div>
    <p className="wf-window-caption">我的个人感想</p>
    <div className="wf-window-copy">允许自己慢一点，也许比只盯着时间更重要。</div>
    <Button onClick={openJournal}>查看完整实践与真实记录</Button>
    <div className="wf-window-actions">
      <Button onClick={save}>保存私人版本</Button>
      <Button primary onClick={edit}>编辑并更新公开内容</Button>
      <Button onClick={unpublish}>取消公开状态（本地演示）</Button>
    </div>
  </div>
}
