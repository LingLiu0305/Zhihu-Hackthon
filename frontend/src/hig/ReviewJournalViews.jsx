import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  BottomSheet,
  Button,
  ChoiceChipGroup,
  EmptyStateBlock,
  HomeIndicator,
  IconBook,
  LinkRow,
  StatusTag,
  TopNav,
} from './components.jsx'
import { getPracticeReviewSummary, formatShortDate, REVIEW_QUESTIONS } from './practiceStore.js'

/* ---- R01 / R01-A / R01-C: 轻量复盘 ---- */
export function ReviewView({ practice, submitting, onBack, onUpdateReviewDraft, onSubmitReview }) {
  const draft = practice.reviewDraft || {
    summary: '',
    actualAction: '',
    attempted: '',
    result: '',
    next: '',
  }

  const [editSheetOpen, setEditSheetOpen] = useState(false)
  const summary = getPracticeReviewSummary(practice, draft)
  const [summaryInput, setSummaryInput] = useState(summary)

  const allAnswered = REVIEW_QUESTIONS.every((q) => Boolean(draft[q.key]))

  function patchDraft(patch) {
    onUpdateReviewDraft({ ...draft, ...patch })
  }

  function openEditSheet() {
    setSummaryInput(summary)
    setEditSheetOpen(true)
  }

  return (
    <div
      className="hig-screen"
      data-artboard={editSheetOpen ? 'R01-C' : allAnswered ? 'R01-A' : 'R01'}
    >
      <TopNav title="轻量复盘" leftKind="back" onLeft={onBack} />

      <div className="hig-scroll">
        <h2 className="hig-page-title" style={{ fontSize: 22, lineHeight: '30px' }}>
          {practice.title}
        </h2>

        <div className="hig-kv-block">
          <label className="hig-meta" htmlFor="r01-actual-action">这次实际做了什么？（选填）</label>
          <textarea
            id="r01-actual-action"
            className="hig-textarea"
            placeholder="可以写做过哪一步、做了几次，或实际采用了什么不同的做法。"
            value={draft.actualAction || ''}
            maxLength={250}
            onChange={(e) => patchDraft({ actualAction: e.target.value })}
          />
        </div>

        <section className="hig-card">
          <h3 className="hig-section-title">这次实践回顾</h3>
          <p className="hig-body" style={{ whiteSpace: 'pre-wrap' }}>{summary}</p>
          <button
            type="button"
            className="hig-text-link"
            style={{ minHeight: 32, padding: 0 }}
            onClick={openEditSheet}
          >
            编辑总结
          </button>
        </section>

        {REVIEW_QUESTIONS.map((q) => (
          <ChoiceChipGroup
            key={q.key}
            question={q.label}
            choices={q.choices}
            value={draft[q.key]}
            onChange={(val) => patchDraft({ [q.key]: val })}
          />
        ))}
      </div>

      <footer className="hig-footer">
        {!allAnswered ? (
          <p className="hig-footer-hint">答完上方 3 题后可提交</p>
        ) : null}
        <Button
          variant="primary"
          disabled={!allAnswered || submitting}
          onClick={() => onSubmitReview(draft)}
        >
          {submitting ? '正在生成手帐…' : '结束实践并生成手帐'}
        </Button>
        <Button variant="secondary" disabled={submitting} onClick={onBack}>
          返回实践，稍后复盘
        </Button>
      </footer>
      <HomeIndicator />

      {/* R01-C 修正 AI 总结局部编辑浮层 */}
      {editSheetOpen ? (
        <BottomSheet title="编辑实践总结" showClose={false} onClose={() => setEditSheetOpen(false)}>
          <div className="hig-kv-block" style={{ gap: 6 }}>
            <label className="hig-meta" htmlFor="r01-summary-input">实践总结</label>
            <textarea
              id="r01-summary-input"
              className="hig-textarea"
              value={summaryInput}
              maxLength={1000}
              onChange={(e) => setSummaryInput(e.target.value)}
            />
          </div>
          <div className="hig-footer-row" style={{ marginTop: 4 }}>
            <Button variant="secondary" onClick={() => setEditSheetOpen(false)}>取消</Button>
            <Button
              variant="primary"
              disabled={!summaryInput.trim()}
              onClick={() => {
                patchDraft({ summary: summaryInput.trim() })
                setEditSheetOpen(false)
              }}
            >
              保存总结
            </Button>
          </div>
        </BottomSheet>
      ) : null}
    </div>
  )
}

/* ---- R02-OK: 手帐初稿已准备好 ---- */
export function ReviewDoneView({ practice, onBack, onOpenHistory, onOpenJournal }) {
  return (
    <div className="hig-screen" data-artboard="R02-OK">
      <TopNav title="我的实践" leftKind="back" onLeft={onBack} />

      <div className="hig-scroll">
        <div>
          <StatusTag label="实践已结束" tone="neutral" />
        </div>

        <section className="hig-card" style={{ gap: 10 }}>
          <h2 style={{ margin: 0, fontSize: 20, lineHeight: '28px', fontWeight: 500, color: 'var(--sh-ink)' }}>
            手帐初稿已准备好
          </h2>
          <p className="hig-body">
            你可以看看总结，再补充自己的感想。初稿默认仅自己可见。
          </p>
          <p className="hig-meta" style={{ color: practice.journalSynced ? 'var(--sh-brand)' : 'var(--sh-muted)' }}>
            {practice.journalSynced
              ? '已为你收进「我的手帐」，随时可以回来补充想法。'
              : '已在当前设备收好这份实践手帐初稿。'}
          </p>
        </section>

        <button type="button" className="hig-text-link" onClick={onOpenHistory}>
          查看完整历史实践
        </button>
      </div>

      <footer className="hig-footer">
        <Button variant="primary" onClick={onOpenJournal}>查看这份手帐</Button>
      </footer>
      <HomeIndicator />
    </div>
  )
}

/* ---- J01 / J01-Empty: 我的手帐（双列封面收藏） ---- */
export function JournalListView({
  practiceJournals,
  legacyJournals,
  onBackHome,
  onOpenPracticeJournal,
  onOpenLegacyJournal,
  onOpenPractices,
}) {
  // 按 entryId 去重，避免同步到 /api/journal 的实践手帐在下方重复出现
  const syncedEntryIds = new Set(
    practiceJournals.map((p) => p.journalEntryId).filter(Boolean)
  )
  const extraLegacy = (legacyJournals || []).filter(
    (entry) => !entry.entryId || !syncedEntryIds.has(entry.entryId)
  )
  const hasAny = practiceJournals.length > 0 || extraLegacy.length > 0

  return (
    <div className="hig-screen" data-artboard={hasAny ? 'J01' : 'J01-Empty'}>
      <TopNav title="我的手帐" leftKind="home" onLeft={onBackHome} />

      {!hasAny ? (
        <EmptyStateBlock
          icon={<IconBook />}
          title="还没有写下的手帐"
          description="结束一次实践并完成轻量复盘后，这里会收好你的实践总结与个人感想。"
          actions={
            <Button variant="primary" onClick={onOpenPractices}>查看我的实践</Button>
          }
        />
      ) : (
        <div className="hig-scroll">
          {practiceJournals.length > 0 ? (
            <div className="hig-journal-grid">
              {practiceJournals.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className="hig-journal-card"
                  onClick={() => onOpenPracticeJournal(p.id)}
                >
                  <div className="hig-journal-cover">
                    <span className="hig-journal-cover-spine" aria-hidden="true" />
                    <img
                      className="hig-journal-cover-art"
                      src="/assets/main-menu-v1/01_functions/journal.png"
                      alt=""
                      draggable="false"
                    />
                    <span className="hig-journal-cover-stamp">实践手帐</span>
                  </div>
                  <h3 className="hig-journal-title">{p.title}</h3>
                  <div className="hig-journal-meta">
                    <span>{formatShortDate(p.review?.completedAt || p.updatedAt)}</span>
                    <span>{p.sharing === 'published' ? '已公开·未核验' : '仅自己可见'}</span>
                  </div>
                </button>
              ))}
            </div>
          ) : null}

          {extraLegacy.length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: practiceJournals.length ? 8 : 0 }}>
              <p className="hig-meta">历史观察手帐</p>
              <div className="hig-journal-grid">
                {extraLegacy.map((entry, idx) => (
                  <button
                    key={entry.entryId || `legacy-${idx}`}
                    type="button"
                    className="hig-journal-card"
                    onClick={() => onOpenLegacyJournal(entry)}
                  >
                    <div className="hig-journal-cover" style={{ background: 'linear-gradient(155deg, #f2f5fb 0%, #e7eef9 100%)' }}>
                      <span className="hig-journal-cover-spine" aria-hidden="true" />
                      <img
                        className="hig-journal-cover-art"
                        src="/assets/main-menu-v1/01_functions/journal.png"
                        alt=""
                        draggable="false"
                      />
                      <span className="hig-journal-cover-stamp">
                        {entry.kind === 'conversation_excerpt' ? '聊天片段' : '观察手账'}
                      </span>
                    </div>
                    <h3 className="hig-journal-title">
                      {entry.goal || entry.content?.slice(0, 18) || '观察手账'}
                    </h3>
                    <div className="hig-journal-meta">
                      <span>{formatShortDate(entry.time)}</span>
                      <span>仅自己可见</span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      )}

      <HomeIndicator />
    </div>
  )
}

/* ---- Auto-growing borderless inline textarea ---- */
function InlineAutoTextarea({ value, placeholder, ariaLabel, minHeight = 76, onChange, onBlur }) {
  const ref = useRef(null)

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.max(minHeight, el.scrollHeight)}px`
  }, [value, minHeight])

  return (
    <textarea
      ref={ref}
      className="hig-inline-textarea"
      style={{ minHeight }}
      aria-label={ariaLabel}
      placeholder={placeholder}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onBlur={onBlur}
    />
  )
}

/* ---- J02 / J02-U: 手帐详情 · 仅自己可见 / 已公开（未核验演示） ---- */
export function JournalDetailView({
  practice,
  legacyEntry,
  onBack,
  onOpenEndedPractice,
  onOpenShare,
  onOpenEchoDemo,
  onSaveNote,
  onDeleteLocal,
  onShowToast,
}) {
  const isLegacy = Boolean(legacyEntry && !practice)
  const isPublished = !isLegacy && practice?.sharing === 'published'
  const [moreOpen, setMoreOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [savedTag, setSavedTag] = useState('')
  const savedTimerRef = useRef(null)

  const summaryText = isLegacy
    ? legacyEntry.analysis || legacyEntry.content || legacyEntry.tried || '暂无内容'
    : practice?.review ? getPracticeReviewSummary(practice) : ''
  const noteText = isLegacy ? legacyEntry.next || '' : practice?.privateNote || ''
  const dateLabel = formatShortDate(
    isLegacy ? legacyEntry.time : practice?.review?.completedAt || practice?.updatedAt
  )
  const titleLabel = isLegacy
    ? legacyEntry.goal || '历史手账详情'
    : practice?.title || '实践手帐'

  const [summaryDraft, setSummaryDraft] = useState(summaryText)
  const [noteDraft, setNoteDraft] = useState(noteText)

  // 切换不同手帐时同步本地草稿
  useEffect(() => {
    setSummaryDraft(summaryText)
    setNoteDraft(noteText)
  }, [practice?.id, legacyEntry?.entryId])

  useEffect(() => {
    return () => {
      if (savedTimerRef.current) clearTimeout(savedTimerRef.current)
    }
  }, [])

  function markSaved(which) {
    setSavedTag(which)
    if (savedTimerRef.current) clearTimeout(savedTimerRef.current)
    savedTimerRef.current = setTimeout(() => setSavedTag(''), 1800)
  }

  function handleSummaryChange(nextVal) {
    setSummaryDraft(nextVal)
    if (nextVal.trim()) {
      onSaveNote({ summary: nextVal, privateNote: noteDraft })
      markSaved('summary')
    }
  }

  function handleSummaryBlur() {
    const trimmed = summaryDraft.trim()
    if (!trimmed) {
      setSummaryDraft(summaryText)
      return
    }
    if (trimmed !== summaryText) {
      onSaveNote({ summary: trimmed, privateNote: noteDraft.trim() })
      markSaved('summary')
    }
  }

  function handleNoteChange(nextVal) {
    setNoteDraft(nextVal)
    onSaveNote({ summary: summaryDraft.trim() || summaryText, privateNote: nextVal })
    markSaved('note')
  }

  function handleNoteBlur() {
    const trimmed = noteDraft.trim()
    if (trimmed !== noteDraft) setNoteDraft(trimmed)
    if (trimmed !== noteText) {
      onSaveNote({ summary: summaryDraft.trim() || summaryText, privateNote: trimmed })
      markSaved('note')
    }
  }

  async function handleCopyFull() {
    const fullText = [
      titleLabel,
      `看山整理的实践总结：\n${isLegacy ? summaryText : summaryDraft.trim() || summaryText}`,
      (isLegacy ? noteText : noteDraft.trim())
        ? `我的个人感想：\n${isLegacy ? noteText : noteDraft.trim()}`
        : '',
    ]
      .filter(Boolean)
      .join('\n\n')
    try {
      await navigator.clipboard.writeText(fullText)
      onShowToast('已复制手帐全文到剪贴板。')
    } catch {
      onShowToast('复制失败，请手动长按选中文本复制。')
    }
  }

  return (
    <div className="hig-screen" data-artboard={isPublished ? 'J02-U' : 'J02'}>
      <TopNav
        title={isLegacy ? '历史手账' : practice?.title || '实践手帐'}
        leftKind="back"
        onLeft={onBack}
        rightMore
        onRight={() => setMoreOpen(true)}
      />

      <div className="hig-scroll">
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <StatusTag
            label={isPublished ? '已公开 · 未核验（演示）' : '仅自己可见'}
            tone={isPublished ? 'brand' : 'neutral'}
          />
          <StatusTag label={dateLabel} tone="neutral" />
          {!isLegacy && practice.journalSynced ? (
            <StatusTag label="已同步服务端" tone="brand" />
          ) : null}
        </div>

        <div className="hig-section-header">
          <h3 className="hig-section-title">
            {isLegacy ? (legacyEntry.kind === 'conversation_excerpt' ? '保存的聊天片段' : '复盘分析') : '看山整理的实践总结'}
          </h3>
          {!isLegacy && savedTag === 'summary' ? (
            <span className="hig-meta" style={{ color: 'var(--sh-brand)' }}>已保存</span>
          ) : null}
        </div>
        {isLegacy ? (
          <section className="hig-card">
            <p className="hig-body">{summaryText}</p>
          </section>
        ) : (
          <section className="hig-inline-card">
            <InlineAutoTextarea
              ariaLabel="看山整理的实践总结"
              placeholder="点击这里补充或修改实践总结…"
              value={summaryDraft}
              minHeight={72}
              onChange={handleSummaryChange}
              onBlur={handleSummaryBlur}
            />
          </section>
        )}

        <div className="hig-section-header">
          <h3 className="hig-section-title">
            {isLegacy ? '当时记录的下一步' : '我的个人感想'}
          </h3>
          {!isLegacy && savedTag === 'note' ? (
            <span className="hig-meta" style={{ color: 'var(--sh-brand)' }}>已保存</span>
          ) : null}
        </div>
        {isLegacy ? (
          <section className="hig-card">
            {noteText ? (
              <p className="hig-body">{noteText}</p>
            ) : (
              <p className="hig-meta" style={{ fontSize: 14, lineHeight: '22px' }}>
                暂无补充记录。
              </p>
            )}
          </section>
        ) : (
          <section className="hig-inline-card">
            <InlineAutoTextarea
              ariaLabel="我的个人感想"
              placeholder="点击这里直接写下你的个人感想，默认仅自己可见…"
              value={noteDraft}
              minHeight={84}
              onChange={handleNoteChange}
              onBlur={handleNoteBlur}
            />
          </section>
        )}

        {!isLegacy ? (
          <LinkRow
            white
            label="查看完整实践与真实记录"
            onClick={onOpenEndedPractice}
          />
        ) : null}
      </div>

      <footer className="hig-footer">
        {isLegacy ? (
          <Button variant="secondary" onClick={handleCopyFull}>复制手帐内容</Button>
        ) : isPublished ? (
          <>
            <Button variant="primary" onClick={onOpenEchoDemo}>
              查看知乎原帖（雪窗回流演示）
            </Button>
            <Button variant="secondary" onClick={onOpenShare}>
              管理公开分享
            </Button>
          </>
        ) : (
          <Button variant="primary" onClick={onOpenShare}>
            分享经验到知乎社区
          </Button>
        )}
      </footer>
      <HomeIndicator />

      {/* 补齐 J02 右上角更多操作浮层 */}
      {moreOpen ? (
        <BottomSheet title="手帐操作" onClose={() => setMoreOpen(false)}>
          <Button
            variant="secondary"
            onClick={() => {
              setMoreOpen(false)
              handleCopyFull()
            }}
          >
            复制手帐全文
          </Button>
          {!isLegacy ? (
            <Button
              variant="destructive"
              onClick={() => {
                setMoreOpen(false)
                setDeleteOpen(true)
              }}
            >
              从本机移除这份实践手帐
            </Button>
          ) : null}
        </BottomSheet>
      ) : null}

      {deleteOpen ? (
        <BottomSheet title="移除这份实践手帐？" showClose={false} onClose={() => setDeleteOpen(false)}>
          <p className="hig-sheet-desc">
            将从当前设备移除该实践与手帐记录，移除后无法撤销。
          </p>
          <div className="hig-footer-row">
            <Button variant="secondary" onClick={() => setDeleteOpen(false)}>取消</Button>
            <Button
              variant="destructive"
              onClick={() => {
                setDeleteOpen(false)
                onDeleteLocal()
              }}
            >
              确认移除
            </Button>
          </div>
        </BottomSheet>
      ) : null}
    </div>
  )
}
