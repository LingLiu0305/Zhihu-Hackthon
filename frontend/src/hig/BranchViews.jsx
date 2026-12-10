import { useEffect, useRef, useState } from 'react'
import { generatePublicShareDraft } from '../services/api.js'
import background from './art/background.webp'
import {
  BottomSheet,
  Button,
  ChatComposer,
  HomeIndicator,
  LinkRow,
  StatusTag,
  TopNav,
} from './components.jsx'
import {
  buildPublicShareDraft,
  getPublicShareEvidence,
  DEMO_ZHIHU_SOURCE,
  safeZhihuAnswerUrl,
} from './practiceStore.js'

/* ---- E00: 知乎内容｜知乎站内入口示意 ---- */
export function ZhihuImportView({ onBack, onImportSource, onValidateZhihuUrl }) {
  const [urlInput, setUrlInput] = useState('')
  const [checking, setChecking] = useState(false)
  const [urlError, setUrlError] = useState('')

  const normalized = safeZhihuAnswerUrl(urlInput)

  async function handleLinkSubmit() {
    if (!normalized || checking) return
    setChecking(true)
    setUrlError('')
    try {
      const verified = onValidateZhihuUrl ? await onValidateZhihuUrl(normalized) : { originalAnswerUrl: normalized }
      onImportSource({
        id: 'zhihu-link-' + Date.now(),
        title: '知乎回答链接',
        shortTitle: '已校验知乎回答',
        summary: '当前接口（API.md /api/goal）仅校验回答链接格式，暂不支持抓取正文；可在聊天中补充你想试的做法。',
        url: verified?.originalAnswerUrl || normalized,
        demo: false,
      })
    } catch (e) {
      setUrlError(e?.message || '链接校验失败，请确认是 https://www.zhihu.com 回答地址。')
    } finally {
      setChecking(false)
    }
  }

  return (
    <div className="hig-screen" data-artboard="E00">
      <TopNav title="知乎内容" leftKind="home" onLeft={onBack} />

      <div className="hig-scroll">
        <section className="hig-zhihu-quote">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--sh-brand)' }}>
              知乎回答 · 阅读和休息
            </span>
            <StatusTag label="站内入口示意" tone="warm" />
          </div>
          <p className="hig-meta" style={{ fontSize: 13 }}>
            看到一种做法，想结合自己的情况试试：
          </p>
          <p className="hig-body" style={{ fontWeight: 500 }}>
            “读完一个小节后再休息，避免铃声打断刚建立的思路。”
          </p>
          <Button variant="primary" onClick={() => onImportSource(DEMO_ZHIHU_SOURCE)}>
            带着这段内容问看山
          </Button>
        </section>

        <section className="hig-card hig-card--outlined">
          <p className="hig-section-title">粘贴真实知乎回答链接</p>
          <p className="hig-meta">
            仅支持 HTTPS www.zhihu.com/question/…/answer/… 或 /answer/…，将调用 /api/goal 校验链接，不伪造正文。
          </p>
          <input
            type="url"
            className="hig-input"
            placeholder="https://www.zhihu.com/question/123456/answer/789012"
            value={urlInput}
            onChange={(e) => {
              setUrlInput(e.target.value)
              setUrlError('')
            }}
          />
          {urlError ? (
            <p className="hig-meta" style={{ color: 'var(--sh-danger-ink)' }} role="alert">{urlError}</p>
          ) : null}
          <Button
            variant="secondary"
            disabled={!normalized || checking}
            onClick={handleLinkSubmit}
          >
            {checking ? '正在校验链接…' : '校验链接并带进聊天'}
          </Button>
        </section>
      </div>

      <HomeIndicator />
    </div>
  )
}

/* ---- P05: 和看山聊着｜长期未更新 · 关心而非催任务 ---- */
export function CareChatView({
  practice,
  onBack,
  onContinueOriginal,
  onFindAdjustment,
  onPausePractice,
  onEndAndReview,
  onDeferCare,
  onSendToChat,
}) {
  const [draft, setDraft] = useState('')
  const lastFeedback = practice.records?.at(-1)?.text?.trim()

  return (
    <div className="hig-screen" data-artboard="P05">
      <div className="hig-chat-bg-wrap" aria-hidden="true">
        <img className="hig-chat-bg-img" src={background} alt="" />
        <div className="hig-chat-bg-fade" />
      </div>
      <div className="hig-topnav-scrim" aria-hidden="true" />

      <TopNav title="和看山聊着" leftKind="back" onLeft={onBack} overlay />

      <div className="hig-scroll hig-scroll--chat">
        <span className="hig-topic-pill">正在聊：{practice.title}</span>

        <div className="hig-msg-row hig-msg-row--assistant">
          <div className="hig-bubble hig-bubble--assistant">
            这次「{practice.title}」最近还顺利吗？也许只是最近没空记录，不用有压力。
          </div>
        </div>

        {lastFeedback ? (
          <section className="hig-card">
            <p className="hig-kv-label">上次实践记录</p>
            <p className="hig-body">{lastFeedback}</p>
          </section>
        ) : null}

        <div className="hig-filter-chips" style={{ marginTop: 4 }}>
          <button type="button" className="hig-filter-chip hig-filter-chip--on" onClick={onFindAdjustment}>
            一起找调整办法
          </button>
          <button type="button" className="hig-filter-chip" onClick={onContinueOriginal}>
            继续原方案
          </button>
          <button type="button" className="hig-filter-chip" onClick={onPausePractice}>
            先搁置
          </button>
          <button type="button" className="hig-filter-chip" onClick={onEndAndReview}>
            结束并复盘
          </button>
        </div>

        <button
          type="button"
          className="hig-text-link"
          style={{ color: 'var(--sh-muted)' }}
          onClick={onDeferCare}
        >
          到下次计划记录时再关心我
        </button>
      </div>

      <ChatComposer
        placeholder="继续和看山说说…"
        value={draft}
        onChange={setDraft}
        onVoice={() => {}}
        disabled={!draft.trim()}
        onSend={() => {
          if (!draft.trim()) return
          const text = draft.trim()
          setDraft('')
          onSendToChat(text)
        }}
      />
      <HomeIndicator />
    </div>
  )
}

/* ---- P06: 调整这次实践｜新旧方案对比待确认（绝不新建实践） ---- */
export function PlanAdjustView({
  practice,
  proposedAction,
  proposedReason,
  changeLabel,
  analyzing,
  canUseExchangeApi,
  onRequestExchangeApi,
  onBack,
  onAdoptAdjustment,
  onShowToast,
}) {
  const [newAction, setNewAction] = useState(proposedAction || practice.action)
  const [editing, setEditing] = useState(!proposedAction || proposedAction.trim() === practice.action.trim())
  const reason =
    proposedReason ||
    (practice.records?.at(-1)?.text
      ? `依据最近反馈：${practice.records.at(-1).text}`
      : '结合当前实践情况调整做法，目标保持不变。')
  const badgeText = changeLabel ? `↓ ${changeLabel}` : '↓ 调整为（不新建实践）'

  const nextVer = (practice.versions?.length || 0) + 2
  const changed = Boolean(newAction.trim() && newAction.trim() !== practice.action.trim())

  return (
    <div className="hig-screen" data-artboard="P06">
      <TopNav title="调整这次实践" leftKind="back" onLeft={onBack} />

      <div className="hig-scroll">
        <div className="hig-page-title-row">
          <h2 className="hig-page-title">{practice.title}</h2>
          <StatusTag label="待采用" tone="brand" />
        </div>
        <p className="hig-meta" style={{ fontSize: 14 }}>
          目标不变：{practice.goal}
        </p>

        <section className="hig-card hig-card--outlined">
          <div className="hig-kv-block">
            <p className="hig-kv-label">原计划行动（第 {nextVer - 1} 版）</p>
            <p className="hig-body" style={{ fontSize: 14, color: 'var(--sh-muted)' }}>
              {practice.action}
            </p>
          </div>

          <div>
            <StatusTag label={badgeText} tone="brand" />
          </div>

          <div className="hig-diff-new">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <p className="hig-kv-label" style={{ color: 'var(--sh-brand)' }}>
                拟采用的新行动（第 {nextVer} 版）
              </p>
              <button
                type="button"
                className="hig-text-link"
                style={{ minHeight: 24, padding: 0, fontSize: 12 }}
                onClick={() => setEditing(!editing)}
              >
                {editing ? '完成编辑' : '自定义微调'}
              </button>
            </div>
            {editing ? (
              <textarea
                className="hig-textarea"
                style={{ minHeight: 84, background: '#ffffff' }}
                value={newAction}
                onChange={(e) => setNewAction(e.target.value)}
              />
            ) : (
              <p className="hig-body" style={{ fontWeight: 500 }}>{newAction}</p>
            )}
          </div>
        </section>

        <section className="hig-card" style={{ gap: 8 }}>
          <div style={{ display: 'flex', gap: 16, fontSize: 12, fontWeight: 500, color: 'var(--sh-ink)' }}>
            <span>周期不变：{practice.period}</span>
            <span>记录：{practice.frequency}</span>
          </div>
          <p className="hig-meta" style={{ fontSize: 13 }}>{reason}</p>
          {canUseExchangeApi ? (
            <Button
              variant="secondary"
              compact
              disabled={analyzing}
              onClick={async () => {
                const res = await onRequestExchangeApi()
                if (res?.suggestion) setNewAction(res.suggestion)
              }}
            >
              {analyzing ? '正在调用知乎直答分析…' : '用 /api/exchange 重新生成建议'}
            </Button>
          ) : null}
          {practice.source?.title ? (
            <LinkRow
              label={`${practice.source.shortTitle || practice.source.title} · 知乎原文${practice.source.demo ? '（演示）' : ''}`}
              onClick={() => {
                if (practice.source.url) window.open(practice.source.url, '_blank', 'noopener,noreferrer')
                else onShowToast('此条为演示参考来源，无真实原文外链。')
              }}
            />
          ) : null}
        </section>
      </div>

      <footer className="hig-footer">
        <Button
          variant="primary"
          disabled={!changed}
          onClick={() =>
            onAdoptAdjustment({
              newAction: newAction.trim(),
              reason,
              changeSummary: `已采用第 ${nextVer} 版方案 · 目标不变`,
            })
          }
        >
          采用这次调整
        </Button>
        <Button variant="secondary" onClick={onBack}>
          继续讨论，暂不采用
        </Button>
      </footer>
      <HomeIndicator />
    </div>
  )
}

/* ---- J03 / J03-IN: 雪窗聚焦 · 编辑、匿名与诚实发布确认 ---- */
export function SnowWindowShareView({
  practice,
  onBackWithDraft,
  onCopyAndRecordDemoPublish,
  onShowToast,
}) {
  const [initial] = useState(() => buildPublicShareDraft(practice))
  const [title, setTitle] = useState(initial.title)
  const [body, setBody] = useState(initial.body)
  const [writing, setWriting] = useState(initial.shouldGenerate)
  const [draftError, setDraftError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const edited = useRef({ title: false, body: false })
  const [anonymous, setAnonymous] = useState(Boolean(practice.shareAnonymous))
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [copiedOk, setCopiedOk] = useState(false)

  useEffect(() => {
    if (!initial.shouldGenerate) return
    const controller = new AbortController()
    setWriting(true)
    setDraftError('')
    async function generate() {
      // Let an immediately closed preview cancel before contacting the model.
      await Promise.resolve()
      if (controller.signal.aborted) return
      try {
        const draft = await generatePublicShareDraft(getPublicShareEvidence(practice), controller.signal)
        if (controller.signal.aborted) return
        if (!edited.current.title && !initial.hasCustomTitle) setTitle(draft.title)
        if (!edited.current.body) setBody(draft.body)
      } catch (error) {
        if (!controller.signal.aborted) setDraftError(error.message)
      } finally {
        if (!controller.signal.aborted) setWriting(false)
      }
    }
    void generate()
    return () => controller.abort()
  }, [initial, practice, attempt])

  function handleSaveDraftAndBack() {
    onBackWithDraft({
      title: title.trim(),
      body: body.trim() || (edited.current.body ? '' : practice.shareDraft?.body || ''),
      anonymous,
    })
  }

  async function handleConfirmClick() {
    const fullPost = `${title.trim()}\n\n${body.trim()}`
    let copied = false
    try {
      await navigator.clipboard.writeText(fullPost)
      copied = true
    } catch {}
    setCopiedOk(copied)
    setConfirmOpen(true)
  }

  return (
    <div className="hig-screen" data-artboard={anonymous ? 'J03-IN' : 'J03'}>
      <TopNav title="雪窗 · 分享经验" leftKind="back" onLeft={handleSaveDraftAndBack} />

      <div className="hig-scroll">
        {/* 1207 / Card / Snow Window Delivery Preview */}
        <section className="hig-snow-delivery">
          <div className="hig-snow-arch" aria-hidden="true">
            <img
              className="hig-snow-arch-img"
              src="/assets/iteration/snow-window-share.png"
              alt=""
              draggable="false"
            />
          </div>
          <div className="hig-snow-delivery-body">
            <p style={{ margin: 0, fontSize: 11, fontWeight: 500, color: 'var(--sh-brand)' }}>
              {anonymous ? '将匿名分享至知乎社区' : '即将分享至知乎社区'}
            </p>
            <p style={{ margin: 0, fontSize: 13, lineHeight: '18px', fontWeight: 600, color: 'var(--sh-ink)', wordBreak: 'break-word' }}>
              {title || '未命名经验帖'}
            </p>
            <p className="hig-meta" style={{ fontSize: 11, lineHeight: '16px' }}>真实实践经验 · 私人手帐内容保留</p>
          </div>
        </section>

        <div className="hig-kv-block" style={{ gap: 6 }}>
          <label className="hig-meta" htmlFor="j03-title" style={{ fontSize: 14, color: 'var(--sh-ink)' }}>
            经验帖标题
          </label>
          <input
            id="j03-title"
            className="hig-input"
            style={{ background: '#ffffff', borderColor: 'var(--sh-line)' }}
            value={title}
            onChange={(e) => { edited.current.title = true; setTitle(e.target.value) }}
          />
        </div>

        <div className="hig-kv-block" style={{ gap: 6 }}>
          <label className="hig-meta" htmlFor="j03-body" style={{ fontSize: 14, color: 'var(--sh-ink)' }}>
            准备公开的正文（默认不含个人感想）
          </label>
          <textarea
            id="j03-body"
            className="hig-textarea"
            style={{ background: '#ffffff', borderColor: 'var(--sh-line)', minHeight: 144 }}
            value={body}
            placeholder={writing ? '正在把真实实践整理成经验帖…' : '可以写下这次实际试过的做法，以及试完有什么发现。'}
            onChange={(e) => { edited.current.body = true; setBody(e.target.value) }}
          />
          {writing ? <p className="hig-meta" role="status">看山正在整理分享草稿…</p> : null}
          {draftError ? (
            <div className="hig-chat-error" role="alert">
              <span>{draftError}</span>
              <Button variant="secondary" compact onClick={() => setAttempt(value => value + 1)}>重试整理</Button>
            </div>
          ) : null}
        </div>

        <div
          role="checkbox"
          tabIndex={0}
          aria-checked={anonymous}
          className="hig-check-row"
          onClick={() => setAnonymous((v) => !v)}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setAnonymous((v) => !v) } }}
        >
          <span className={`hig-check-box ${anonymous ? 'hig-check-box--on' : ''}`} aria-hidden="true">
            {anonymous ? '✓' : ''}
          </span>
          <span>匿名发布</span>
        </div>

        <p className="hig-meta">
          点击「确认发布」会自动复制公开内容，方便你前往知乎创作页粘贴发布；私人感想不会包含在公开稿中。
        </p>
      </div>

      <footer className="hig-footer">
        <Button variant="primary" disabled={!title.trim() || !body.trim()} onClick={handleConfirmClick}>
          确认发布
        </Button>
        <Button variant="secondary" onClick={handleSaveDraftAndBack}>
          返回手帐，保留草稿
        </Button>
      </footer>
      <HomeIndicator />

      {confirmOpen ? (
        <BottomSheet title="去知乎发布这条经验" onClose={() => setConfirmOpen(false)}>
          <p className="hig-sheet-desc">
            {copiedOk ? '标题和正文已帮你复制好。' : '请先复制上方公开内容。'}
            前往知乎粘贴发布后，可以回来放飞雪窗纸飞机，记录这次分享。
          </p>
          <Button
            variant="primary"
            onClick={() => {
              window.open('https://www.zhihu.com/creator', '_blank', 'noopener,noreferrer')
              onShowToast('已打开知乎创作页，粘贴发布后可回来放飞纸飞机。')
            }}
          >
            前往知乎创作页发布 ↗
          </Button>
          <Button
            variant="secondary"
            onClick={() => {
              setConfirmOpen(false)
              onCopyAndRecordDemoPublish({
                title: title.trim(),
                body: body.trim(),
                anonymous,
                mode: 'demo-plane',
              })
            }}
          >
            已发布，放飞雪窗纸飞机
          </Button>
        </BottomSheet>
      ) : null}
    </div>
  )
}

/* ---- X01-Detail: 雪窗回流｜社区回应详情浮层 ---- */
export function CommunityEchoSheet({ practice, onClose, onChatEcho, onOpenZhihuPost }) {
  return (
    <BottomSheet title="雪窗带回了知乎社区回音" onClose={onClose}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <StatusTag label="你分享的经验 · 未核验演示" tone="warm" />
      </div>
      <section className="hig-card" style={{ gap: 8 }}>
        <h3 className="hig-section-title">
          {practice?.shareDraft?.title || practice?.title || '按内容休息后，我的一次阅读尝试'}
        </h3>
        <p className="hig-meta" style={{ color: 'var(--sh-brand)', fontWeight: 500 }}>
          3 位同路人觉得有共鸣 · 1 条新实践补充（演示数据）
        </p>
        <div className="hig-divider" />
        <p className="hig-kv-label">社区同路人补充：</p>
        <p className="hig-body">
          “我也在第二节容易犯困，后来把第二段拆成先看小标题再读，会轻松很多。”
        </p>
      </section>
      <p className="hig-meta">
        说明：当前未接入知乎社区评论与共鸣拉取接口，此处为雪窗回流交互演示。
      </p>
      <Button variant="primary" onClick={onChatEcho}>
        带着这条和看山聊聊
      </Button>
      <Button variant="secondary" onClick={onOpenZhihuPost}>
        查看知乎原帖
      </Button>
    </BottomSheet>
  )
}
