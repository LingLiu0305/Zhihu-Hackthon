import { useEffect, useRef, useState } from 'react'
import {
  BottomSheet,
  Button,
  ContentListItem,
  DateTimePickerRow,
  EmptyStateBlock,
  HomeIndicator,
  IconCompass,
  LinkRow,
  StatusTag,
  TopNav,
} from './components.jsx'
import { formatReminderLabel, formatShortDate, getPracticeReviewSummary, STATUS_META } from './practiceStore.js'
import { newId } from '../wireframe/id.js'

function splitActionLines(actionText) {
  return String(actionText || '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
}

/* ---- B05 / B05-Empty / B05-F: 我的实践列表与多选筛选 ---- */
export function PracticeListView({
  practices,
  onBack,
  onSwitchQuestions,
  onOpenPractice,
  onGoChat,
  onOpenKanshanBag,
}) {
  const [filterOpen, setFilterOpen] = useState(false)
  const [appliedGroups, setAppliedGroups] = useState(['ready', 'active', 'ended'])
  const [draftGroups, setDraftGroups] = useState(appliedGroups)

  function toggleGroup(key) {
    setDraftGroups((prev) => (prev.includes(key) ? prev.filter((x) => x !== key) : [...prev, key]))
  }

  const filtered = practices.filter((p) => {
    if (p.status === 'ready') return appliedGroups.includes('ready')
    if (p.status === 'ended') return appliedGroups.includes('ended')
    return appliedGroups.includes('active') // active + paused
  })

  const headingLabel =
    appliedGroups.length === 3
      ? '全部实践'
      : [
          appliedGroups.includes('ready') && '未开始',
          appliedGroups.includes('active') && '进行中',
          appliedGroups.includes('ended') && '已结束',
        ]
          .filter(Boolean)
          .join('、') || '全部实践'

  return (
    <div
      className="hig-screen"
      data-artboard={filterOpen ? 'B05-F' : practices.length ? 'B05' : 'B05-Empty'}
    >
      <TopNav title="我的背包" leftKind="back" onLeft={onBack} />

      <div className="hig-tab-bar" role="tablist" aria-label="我的背包标签">
        <button
          type="button"
          role="tab"
          aria-selected="false"
          className="hig-tab-btn"
          onClick={onSwitchQuestions}
        >
          我的问题
        </button>
        <button
          type="button"
          role="tab"
          aria-selected="true"
          className="hig-tab-btn hig-tab-btn--active"
        >
          我的实践
        </button>
      </div>

      {practices.length === 0 ? (
        <EmptyStateBlock
          icon={<IconCompass />}
          title="还没有正在试的实践"
          description="可以从和看山的对话里梳理一个小计划，或从知乎导入想尝试的做法。"
          actions={
            <>
              <Button variant="primary" onClick={onGoChat}>和看山聊聊需求</Button>
              <Button variant="secondary" onClick={onOpenKanshanBag}>去看看山的背包</Button>
            </>
          }
        />
      ) : (
        <div className="hig-scroll">
          <div className="hig-page-title-row" style={{ alignItems: 'center' }}>
            <h2 className="hig-page-title">{headingLabel}</h2>
            <button
              type="button"
              className="hig-filter-btn"
              onClick={() => {
                setDraftGroups(appliedGroups)
                setFilterOpen(true)
              }}
            >
              筛选
            </button>
          </div>
          {filtered.length === 0 ? (
            <div className="hig-card" style={{ alignItems: 'center', textAlign: 'center', padding: 24 }}>
              <p className="hig-body">当前筛选条件下没有实践。</p>
              <Button variant="secondary" compact onClick={() => setAppliedGroups(['ready', 'active', 'ended'])}>
                显示全部
              </Button>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              {filtered.map((p) => {
                const meta = STATUS_META[p.status] || STATUS_META.ready
                return (
                  <ContentListItem
                    key={p.id}
                    title={p.title}
                    summary={p.goal}
                    meta={`${formatShortDate(p.updatedAt || p.createdAt)} · ${p.frequency || '按需记录'}`}
                    statusLabel={meta.label}
                    statusTone={meta.tone}
                    onClick={() => onOpenPractice(p)}
                  />
                )
              })}
            </div>
          )}
        </div>
      )}

      <HomeIndicator />

      {/* B05-F 状态多选筛选底部浮层 */}
      {filterOpen ? (
        <BottomSheet title="筛选实践状态" onClose={() => setFilterOpen(false)}>
          <div className="hig-filter-chips">
            {[
              ['ready', '未开始'],
              ['active', '进行中（含已搁置与待复盘）'],
              ['ended', '已结束'],
            ].map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={`hig-filter-chip ${draftGroups.includes(key) ? 'hig-filter-chip--on' : ''}`}
                onClick={() => toggleGroup(key)}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="hig-footer-row" style={{ marginTop: 8 }}>
            <Button
              variant="secondary"
              onClick={() => {
                setAppliedGroups(['ready', 'active', 'ended'])
                setFilterOpen(false)
              }}
            >
              重置
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                setAppliedGroups(draftGroups.length ? draftGroups : ['ready', 'active', 'ended'])
                setFilterOpen(false)
              }}
            >
              确认筛选
            </Button>
          </div>
        </BottomSheet>
      ) : null}
    </div>
  )
}

/* ---- P01 / P01-M: 展开完整计划 · 对话调整与确认 ---- */
export function PlanEditorView({
  draft,
  onChangeDraft,
  onBack,
  onConfirmStart,
  onSaveReady,
  onContinueChat,
  onShowToast,
}) {
  const [editing, setEditing] = useState(false)
  const isMultiStage = Boolean(draft?.stages?.length)
  const valid = Boolean(draft?.title?.trim() && (draft?.action?.trim() || isMultiStage))

  if (!draft) return null

  return (
    <div className="hig-screen" data-artboard={isMultiStage ? 'P01-M' : 'P01'}>
      <TopNav title="查看计划" leftKind="back" onLeft={onBack} />

      <div className="hig-scroll">
        <div className="hig-page-title-row">
          <h2 className="hig-page-title">{draft.title || '未命名计划'}</h2>
          <StatusTag label="待确认" tone="brand" />
        </div>

        {editing ? (
          <div className="hig-card hig-card--outlined">
            <div className="hig-kv-block">
              <label className="hig-kv-label" htmlFor="p01-title">计划名称</label>
              <input
                id="p01-title"
                className="hig-input"
                value={draft.title}
                onChange={(e) => onChangeDraft({ title: e.target.value })}
              />
            </div>
            <div className="hig-kv-block">
              <label className="hig-kv-label" htmlFor="p01-goal">目标</label>
              <input
                id="p01-goal"
                className="hig-input"
                value={draft.goal}
                onChange={(e) => onChangeDraft({ goal: e.target.value })}
              />
            </div>
            <div className="hig-kv-block">
              <label className="hig-kv-label" htmlFor="p01-action">行动安排</label>
              <textarea
                id="p01-action"
                className="hig-textarea"
                style={{ minHeight: 96 }}
                value={draft.action}
                onChange={(e) => onChangeDraft({ action: e.target.value })}
              />
            </div>
            <div className="hig-metrics-row">
              <div className="hig-kv-block">
                <label className="hig-kv-label" htmlFor="p01-period">建议周期</label>
                <input
                  id="p01-period"
                  className="hig-input"
                  value={draft.period}
                  onChange={(e) => onChangeDraft({ period: e.target.value })}
                />
              </div>
              <div className="hig-kv-block">
                <label className="hig-kv-label" htmlFor="p01-freq">记录或交流</label>
                <input
                  id="p01-freq"
                  className="hig-input"
                  value={draft.frequency}
                  onChange={(e) => onChangeDraft({ frequency: e.target.value })}
                />
              </div>
            </div>
            <Button variant="secondary" onClick={() => setEditing(false)}>完成调整</Button>
          </div>
        ) : (
          <>
            <section className="hig-card">
              <div className="hig-kv-block">
                <p className="hig-kv-label">目标</p>
                <p className="hig-kv-value">{draft.goal}</p>
              </div>
              <div className="hig-divider" />
              <div className={`hig-metrics-row ${isMultiStage ? 'hig-metrics-row--3' : ''}`}>
                <div className="hig-kv-block">
                  <p className="hig-kv-label">建议周期</p>
                  <p className="hig-kv-value" style={{ fontWeight: 500 }}>{draft.period}</p>
                </div>
                {isMultiStage && draft.weekly ? (
                  <div className="hig-kv-block">
                    <p className="hig-kv-label">每周安排</p>
                    <p className="hig-kv-value" style={{ fontWeight: 500 }}>{draft.weekly}</p>
                  </div>
                ) : null}
                <div className="hig-kv-block">
                  <p className="hig-kv-label">{isMultiStage && draft.sessionDuration ? '每次时长' : '记录或交流'}</p>
                  <p className="hig-kv-value" style={{ fontWeight: 500 }}>
                    {isMultiStage && draft.sessionDuration ? draft.sessionDuration : draft.frequency}
                  </p>
                </div>
              </div>
            </section>

            {!isPaused && foxStatus === 'exploring' ? (
          <LinkRow
            label="看山外出知乎采风中（预计 1–4 小时）· 查看便签"
            onClick={onOpenMemo}
          />
        ) : !isPaused && (relatedExperiences.length > 0 || unreadExperienceCount > 0) ? (
          <LinkRow
            white
            label={
              relatedExperiences.length > 0
                ? `看山采风带回了 ${relatedExperiences.length} 条相关知乎经验 · 去看看`
                : `看山采风带回了 ${unreadExperienceCount} 条新知乎经验 · 去看看`
            }
            onClick={onOpenKanshanBag}
          />
        ) : null}

        <section className="hig-card hig-card--outlined">
              <div className="hig-page-title-row" style={{ alignItems: 'center' }}>
                <p className="hig-kv-label" style={{ fontSize: 13 }}>行动安排</p>
                <button
                  type="button"
                  className="hig-text-link"
                  style={{ minHeight: 28, padding: 0, fontSize: 13 }}
                  onClick={() => setEditing(true)}
                >
                  微调内容
                </button>
              </div>

              {isMultiStage ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {draft.stages.map((stage, i) => (
                    <div key={i} className="hig-card" style={{ padding: 12, gap: 4 }}>
                      <div className="hig-page-title-row" style={{ alignItems: 'center' }}>
                        <strong style={{ fontSize: 15, color: 'var(--sh-ink)' }}>{stage.name}</strong>
                        <span className="hig-meta">{stage.span}</span>
                      </div>
                      <p className="hig-body" style={{ fontSize: 14, lineHeight: '21px' }}>{stage.detail}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {splitActionLines(draft.action).map((line, i) => (
                    <p key={i} className="hig-kv-value">{line}</p>
                  ))}
                </div>
              )}

              {draft.source?.title ? (
                <LinkRow
                  label={`${draft.source.title} · 知乎原文${draft.source.demo ? '（演示）' : ''}`}
                  onClick={() => {
                    if (draft.source.url) window.open(draft.source.url, '_blank', 'noopener,noreferrer')
                    else onShowToast('此条为演示参考来源，真实原文链接将在知乎导入/采风后展示。')
                  }}
                />
              ) : (
                <LinkRow label="经验依据尚未选定，可继续讨论" onClick={onContinueChat} />
              )}
            </section>
          </>
        )}
      </div>

      <footer className="hig-footer">
        <Button variant="primary" disabled={!valid} onClick={onConfirmStart}>
          确认并开始
        </Button>
        <div className="hig-footer-row">
          <Button variant="secondary" onClick={onContinueChat}>继续讨论</Button>
          <Button variant="secondary" disabled={!valid} onClick={onSaveReady}>先保存</Button>
        </div>
      </footer>
      <HomeIndicator />
    </div>
  )
}

/* ---- P02 + S03: 我的实践 · 未开始 ---- */
export function PracticeReadyView({
  practice,
  onBack,
  onStartNow,
  onContinueChat,
  onSaveReminder,
  onDeletePractice,
  onShowToast,
}) {
  const [reminderOpen, setReminderOpen] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false)

  const today = new Date().toISOString().slice(0, 10)
  const [dateDraft, setDateDraft] = useState(practice.reminder?.date || today)
  const [timeDraft, setTimeDraft] = useState(practice.reminder?.time || '20:00')

  function openReminderSheet() {
    setDateDraft(practice.reminder?.date || today)
    setTimeDraft(practice.reminder?.time || '20:00')
    setReminderOpen(true)
  }

  return (
    <div className="hig-screen" data-artboard={reminderOpen ? 'S03' : 'P02'}>
      <TopNav
        title="我的实践"
        leftKind="back"
        onLeft={onBack}
        rightMore
        onRight={() => setMoreOpen(true)}
      />

      <div className="hig-scroll">
        <div className="hig-page-title-row">
          <h2 className="hig-page-title">{practice.title}</h2>
          <StatusTag label="未开始" tone="neutral" />
        </div>

        <section className="hig-card">
          <div className="hig-kv-block">
            <p className="hig-kv-label">目标</p>
            <p className="hig-kv-value">{practice.goal}</p>
          </div>
          <div className="hig-divider" />
          <div className="hig-kv-block">
            <p className="hig-kv-label">行动步骤</p>
            {splitActionLines(practice.action).map((line, idx) => (
              <p key={idx} className="hig-kv-value">{line}</p>
            ))}
          </div>
          <div className="hig-divider" />
          <p className="hig-meta" style={{ fontSize: 13 }}>
            建议 {practice.period} · {practice.frequency}记录或交流
          </p>
          {practice.source?.title ? (
            <LinkRow
              label={`依据：${practice.source.title} · 知乎原文${practice.source.demo ? '（演示）' : ''}`}
              onClick={() => {
                if (practice.source.url) window.open(practice.source.url, '_blank', 'noopener,noreferrer')
                else onShowToast('此条为演示参考来源，真实原文将在知乎采风/导入中展示。')
              }}
            />
          ) : null}
        </section>

        <LinkRow
          label={
            practice.reminder
              ? `已设开始提醒：${formatReminderLabel(practice.reminder)}（本地留档）`
              : '安排开始时间或提醒'
          }
          onClick={openReminderSheet}
        />
      </div>

      <footer className="hig-footer">
        <Button variant="primary" onClick={onStartNow}>开始这次计划</Button>
        <Button variant="secondary" onClick={onContinueChat}>继续讨论</Button>
      </footer>
      <HomeIndicator />

      {/* S03 时间选择浮层（底部已有取消按钮，隐藏重复×） */}
      {reminderOpen ? (
        <BottomSheet title="设置开始提醒" showClose={false} onClose={() => setReminderOpen(false)}>
          <p className="hig-sheet-desc">选择日期和时间</p>
          <DateTimePickerRow
            dateValue={dateDraft}
            timeValue={timeDraft}
            onDateChange={setDateDraft}
            onTimeChange={setTimeDraft}
          />
          <p className="hig-meta">
            提醒时间仅在当前设备本地留档，当前版本（API.md）暂未接入系统通知推送。
          </p>
          <div className="hig-footer-row" style={{ marginTop: 4 }}>
            <Button variant="secondary" onClick={() => setReminderOpen(false)}>取消</Button>
            <Button
              variant="primary"
              onClick={() => {
                onSaveReminder({ date: dateDraft, time: timeDraft })
                setReminderOpen(false)
                onShowToast(`已本地记录提醒：${formatReminderLabel({ date: dateDraft, time: timeDraft })}`)
              }}
            >
              保存提醒
            </Button>
          </div>
        </BottomSheet>
      ) : null}

      {moreOpen ? (
        <BottomSheet title="管理未开始实践" onClose={() => setMoreOpen(false)}>
          <Button
            variant="secondary"
            onClick={() => {
              setMoreOpen(false)
              openReminderSheet()
            }}
          >
            安排开始时间或提醒
          </Button>
          <Button
            variant="destructive"
            onClick={() => {
              setMoreOpen(false)
              setDeleteConfirmOpen(true)
            }}
          >
            删除这份未开始实践
          </Button>
        </BottomSheet>
      ) : null}

      {deleteConfirmOpen ? (
        <BottomSheet title="删除未开始的实践？" showClose={false} onClose={() => setDeleteConfirmOpen(false)}>
          <p className="hig-sheet-desc">这份计划会从「我的实践」列表移除，且无法通过服务端恢复。</p>
          <div className="hig-footer-row">
            <Button variant="secondary" onClick={() => setDeleteConfirmOpen(false)}>取消</Button>
            <Button
              variant="destructive"
              onClick={() => {
                setDeleteConfirmOpen(false)
                onDeletePractice()
              }}
            >
              确认删除
            </Button>
          </div>
        </BottomSheet>
      ) : null}
    </div>
  )
}

/* ---- P03 / P03-A / P03-M / P03-PA / P03-P: 进行中与已搁置 ---- */
export function PracticeActiveView({
  practice,
  foxStatus = 'idle',
  relatedExperiences = [],
  unreadExperienceCount = 0,
  onBack,
  onOpenRecord,
  onOpenChat,
  onOpenAdjust,
  onOpenTimeline,
  onOpenKanshanBag,
  onOpenMemo,
  onPause,
  onResume,
  onOpenReview,
}) {
  const [moreOpen, setMoreOpen] = useState(false)
  const [pauseConfirmOpen, setPauseConfirmOpen] = useState(false)
  const isPaused = practice.status === 'paused'
  const versionNumber = (practice.versions?.length || 0) + 1
  const lastRecord = practice.records?.at(-1) || null
  const totalTimelineCount = (practice.records?.length || 0) + (practice.versions?.length || 0) + (practice.startedAt ? 1 : 0)
  const isAdjusted = !isPaused && Boolean(practice.justAdjustedNote)

  return (
    <div
      className="hig-screen"
      data-artboard={
        pauseConfirmOpen ? 'P03-PA' : moreOpen ? 'P03-M' : isPaused ? 'P03-P' : isAdjusted ? 'P03-A' : 'P03'
      }
    >
      <TopNav
        title="我的实践"
        leftKind="back"
        onLeft={onBack}
        rightMore={!isPaused}
        onRight={() => setMoreOpen(true)}
      />

      <div className="hig-scroll">
        <div className="hig-page-title-row">
          <h2 className="hig-page-title">{practice.title}</h2>
          <StatusTag label={isPaused ? '已搁置' : '进行中'} tone={isPaused ? 'neutral' : 'brand'} />
        </div>

        {isAdjusted ? (
          <div className="hig-banner">{practice.justAdjustedNote}</div>
        ) : null}

        {isPaused ? (
          <div className="hig-banner hig-banner--neutral">
            主动关心已暂停，恢复后将重新安排记录节奏。已有记录与方案均已保留。
          </div>
        ) : null}

        <section className="hig-card">
          <div className="hig-kv-block">
            <p className="hig-kv-label">目标</p>
            <p className="hig-kv-value">{practice.goal}</p>
          </div>
          <div className="hig-divider" />
          <div className="hig-kv-block">
            <p className="hig-kv-label">当前计划 · 第 {versionNumber} 版</p>
            {splitActionLines(practice.action).map((line, idx) => (
              <p key={idx} className="hig-kv-value">{line}</p>
            ))}
          </div>
          <div className="hig-divider" />
          <div className="hig-metrics-row">
            <div className="hig-kv-block">
              <p className="hig-kv-label">建议周期</p>
              <p className="hig-kv-value" style={{ fontSize: 14, fontWeight: 500 }}>{practice.period}</p>
            </div>
            <div className="hig-kv-block">
              <p className="hig-kv-label">记录或交流</p>
              <p className="hig-kv-value" style={{ fontSize: 14, fontWeight: 500 }}>{practice.frequency}</p>
            </div>
          </div>
        </section>

        {!isPaused && foxStatus === 'exploring' ? (
          <button type="button" className="hig-p03-explore-row" onClick={onOpenMemo}>
            <span className="hig-p03-explore-badge">
              <img src="/assets/iteration/kanshan-search.png" alt="" draggable="false" />
            </span>
            <span className="hig-p03-explore-info">
              <span className="hig-p03-explore-title">看山外出知乎采风中</span>
              <span className="hig-p03-explore-sub">预计 1–4 小时</span>
            </span>
            <span className="hig-p03-explore-cta">
              <span>查看便签</span>
              <span style={{ fontSize: 18, lineHeight: '18px' }}>›</span>
            </span>
          </button>
        ) : !isPaused && (relatedExperiences.length > 0 || unreadExperienceCount > 0) ? (
          <button type="button" className="hig-p03-explore-row" onClick={onOpenKanshanBag}>
            <span className="hig-p03-explore-badge">
              <img src="/assets/iteration/kanshan-happy.png" alt="" draggable="false" />
            </span>
            <span className="hig-p03-explore-info">
              <span className="hig-p03-explore-title">看山采风回来了</span>
              <span className="hig-p03-explore-sub">
                带回了 {relatedExperiences.length > 0 ? relatedExperiences.length : unreadExperienceCount} 条相关知乎经验
              </span>
            </span>
            <span className="hig-p03-explore-cta">
              <span>去看看</span>
              <span style={{ fontSize: 18, lineHeight: '18px' }}>›</span>
            </span>
          </button>
        ) : null}

        <section className="hig-p03-records-section">
          {lastRecord ? (
            <>
              <p className="hig-section-title" style={{ fontSize: 15 }}>
                最新实践记录
              </p>
              <p className="hig-meta">
                {formatShortDate(lastRecord.time)} · 真实反馈 第 {lastRecord.version || versionNumber} 版
              </p>
              <p className="hig-body" style={{ fontSize: 14, lineHeight: '22px' }}>
                {lastRecord.text}
              </p>
            </>
          ) : (
            <>
              <p className="hig-section-title" style={{ fontSize: 15 }}>最新实践记录</p>
              <p className="hig-meta" style={{ fontSize: 14, lineHeight: '22px' }}>
                还没有写下真实反馈。点下方「记录反馈」写一句观察、感受或困难就好。
              </p>
            </>
          )}

          {practice.recordDraft?.trim() ? (
            <p className="hig-meta" style={{ color: 'var(--sh-brand)' }}>
              有一条未保存草稿已暂存，点击「记录反馈」可继续编辑。
            </p>
          ) : null}

          <button
            type="button"
            className="hig-text-link"
            style={{ width: '100%', justifyContent: 'space-between', minHeight: 44 }}
            onClick={onOpenTimeline}
          >
            <span>查看完整实践时间线（共 {Math.max(1, totalTimelineCount)} 条）</span>
            <span style={{ fontSize: 18 }}>›</span>
          </button>
        </section>
      </div>

      {isPaused ? (
        <footer className="hig-footer">
          <Button variant="primary" onClick={onResume}>恢复这次实践</Button>
          <div className="hig-footer-row">
            <Button variant="secondary" onClick={onOpenAdjust}>调整方案</Button>
            <Button variant="secondary" onClick={onOpenReview}>结束并复盘</Button>
          </div>
        </footer>
      ) : (
        <footer className="hig-footer">
          <Button variant="primary" onClick={onOpenRecord}>记录反馈</Button>
          <Button variant="secondary" onClick={onOpenChat}>和看山聊聊</Button>
        </footer>
      )}
      <HomeIndicator />

      {/* P03-M 实践管理菜单（完成复盘 / 先暂停一阵） */}
      {moreOpen ? (
        <BottomSheet title="管理这次实践" onClose={() => setMoreOpen(false)}>
          <Button
            variant="primary"
            onClick={() => {
              setMoreOpen(false)
              onOpenReview()
            }}
          >
            完成并复盘（生成手帐）
          </Button>
          <Button
            variant="secondary"
            onClick={() => {
              setMoreOpen(false)
              setPauseConfirmOpen(true)
            }}
          >
            先暂停一阵（保留记录）
          </Button>
        </BottomSheet>
      ) : null}

      {/* P03-PA 暂时搁置确认浮层 */}
      {pauseConfirmOpen ? (
        <BottomSheet title="暂时搁置实践？" showClose={false} onClose={() => setPauseConfirmOpen(false)}>
          <p className="hig-sheet-desc">
            看山会暂时停止跟进。已有记录和方案会保留，随时可以恢复。
          </p>
          <div className="hig-footer-row" style={{ marginTop: 4 }}>
            <Button variant="secondary" onClick={() => setPauseConfirmOpen(false)}>继续实践</Button>
            <Button
              variant="primary"
              onClick={() => {
                setPauseConfirmOpen(false)
                onPause()
              }}
            >
              暂时搁置
            </Button>
          </div>
        </BottomSheet>
      ) : null}
    </div>
  )
}

/* ---- P03-T: 完整实践时间线 ---- */
export function PracticeTimelineView({ practice, onBack, onOpenVersion }) {
  const versionCount = (practice.versions?.length || 0) + 1
  const recordsReversed = [...(practice.records || [])].reverse()

  return (
    <div className="hig-screen" data-artboard="P03-T">
      <TopNav title="我的实践" leftKind="back" onLeft={onBack} />

      <div className="hig-scroll">
        <h2 className="hig-page-title">实践时间线</h2>
        <div className="hig-timeline">
          {recordsReversed.map((rec) => (
            <div key={rec.id} className="hig-timeline-item">
              <p className="hig-meta">
                {formatShortDate(rec.time)} · 实践记录 · 第 {rec.version || versionCount} 版
              </p>
              <p className="hig-body">{rec.text}</p>
            </div>
          ))}

          {(practice.versions || []).map((ver, idx) => (
            <div key={`ver-${idx}`} className="hig-timeline-item hig-timeline-item--accent">
              <p className="hig-meta">
                {formatShortDate(ver.replacedAt)} · 更新至第 {idx + 2} 版
              </p>
              <p className="hig-body">{ver.reason || '根据真实反馈调整了行动方案。'}</p>
              <button
                type="button"
                className="hig-text-link"
                onClick={() => onOpenVersion(idx)}
              >
                查看方案和调整原因 ›
              </button>
            </div>
          ))}

          <div className="hig-timeline-item hig-timeline-item--accent">
            <p className="hig-meta">
              {formatShortDate(practice.startedAt || practice.createdAt)} · 开始实践 · 第 1 版
            </p>
            <p className="hig-body">{practice.versions?.[0]?.action || practice.action}</p>
          </div>
        </div>
      </div>

      <footer className="hig-footer">
        <Button variant="secondary" onClick={onBack}>返回实践概览</Button>
      </footer>
      <HomeIndicator />
    </div>
  )
}

/* ---- P03-V: 历史方案展开 ---- */
export function PracticeVersionView({ practice, versionIndex = 0, onBack, onShowToast }) {
  const ver = practice.versions?.[versionIndex]
  const displayAction = ver?.action || practice.action
  const displayReason = ver?.reason || '首次确认并采用的实践做法。'

  return (
    <div className="hig-screen" data-artboard="P03-V">
      <TopNav title="我的实践" leftKind="back" onLeft={onBack} />

      <div className="hig-scroll">
        <div className="hig-page-title-row">
          <h2 className="hig-page-title">{practice.title}</h2>
          <StatusTag label={`历史第 ${versionIndex + 1} 版`} tone="neutral" />
        </div>
        <p className="hig-meta">
          {formatShortDate(practice.startedAt || practice.createdAt)}开始采用
          {ver?.replacedAt ? ` · ${formatShortDate(ver.replacedAt)}由第 ${versionIndex + 2} 版替代` : ''}
        </p>

        <section className="hig-card">
          <div className="hig-kv-block">
            <p className="hig-kv-label">当时的做法</p>
            <p className="hig-kv-value">{displayAction}</p>
          </div>
          <div className="hig-divider" />
          <div className="hig-kv-block">
            <p className="hig-kv-label">调整依据</p>
            <p className="hig-kv-value">{displayReason}</p>
          </div>
        </section>

        {practice.source?.title ? (
          <LinkRow
            label={`查看这条参考经验 · ${practice.source.title}`}
            onClick={() => {
              if (practice.source.url) window.open(practice.source.url, '_blank', 'noopener,noreferrer')
              else onShowToast('此条为演示参考来源，真实原文将在知乎采风/导入中展示。')
            }}
          />
        ) : null}
      </div>

      <footer className="hig-footer">
        <Button variant="secondary" onClick={onBack}>返回完整时间线</Button>
      </footer>
      <HomeIndicator />
    </div>
  )
}

/* ---- P03-E: 已结束 · 历史回顾 ---- */
export function PracticeEndedView({ practice, onBack, onOpenVersion, onOpenJournal }) {
  const recordsReversed = [...(practice.records || [])].reverse()

  return (
    <div className="hig-screen" data-artboard="P03-E">
      <TopNav title="我的实践" leftKind="back" onLeft={onBack} />

      <div className="hig-scroll">
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <StatusTag label="已结束" tone="neutral" />
          <StatusTag label="复盘已保存" tone="brand" />
        </div>

        <h2 className="hig-page-title">{practice.title}</h2>

        {practice.review ? (
          <section className="hig-card">
            <p className="hig-kv-label">复盘结果</p>
            <p className="hig-body" style={{ whiteSpace: 'pre-wrap' }}>{getPracticeReviewSummary(practice)}</p>
            <p className="hig-meta">
              {practice.review.attempted} · {practice.review.result} · {practice.review.next}
            </p>
          </section>
        ) : null}

        <h3 className="hig-section-title" style={{ marginTop: 4 }}>实践时间线</h3>
        <div className="hig-timeline">
          {recordsReversed.map((rec) => (
            <div key={rec.id} className="hig-timeline-item">
              <p className="hig-meta">{formatShortDate(rec.time)} · 真实反馈 / 第 {rec.version || 1} 版</p>
              <p className="hig-body">{rec.text}</p>
            </div>
          ))}

          {(practice.versions || []).length > 0 ? (
            <LinkRow
              label="查看当时方案与调整原因"
              onClick={() => onOpenVersion(0)}
            />
          ) : null}

          <div className="hig-timeline-item hig-timeline-item--accent">
            <p className="hig-meta">{formatShortDate(practice.startedAt || practice.createdAt)} · 开始实践 / 第 1 版</p>
            <p className="hig-body">{practice.versions?.[0]?.action || practice.action}</p>
          </div>
        </div>
      </div>

      <footer className="hig-footer">
        <Button variant="primary" onClick={onOpenJournal}>查看关联手帐</Button>
      </footer>
      <HomeIndicator />
    </div>
  )
}

/* ---- P04 + P04-L: 记下这次的真实情况 & 未保存记录弹窗 ---- */
export function PracticeRecordView({
  practice,
  onUpdateDraft,
  onSaveRecord,
  onOpenChat,
  onExit,
}) {
  const [leaveSheetOpen, setLeaveSheetOpen] = useState(false)
  const textareaRef = useRef(null)
  const draftText = practice.recordDraft || ''
  const hasUnsaved = draftText.trim().length > 0

  useEffect(() => {
    if (!leaveSheetOpen) {
      // Focus stays friendly on open without hijacking scroll abruptly
    }
  }, [leaveSheetOpen])

  function requestLeave() {
    if (hasUnsaved) {
      setLeaveSheetOpen(true)
    } else {
      onExit()
    }
  }

  function handleSave() {
    const clean = draftText.trim()
    if (!clean) return
    onSaveRecord({
      id: newId(),
      text: clean,
      time: Date.now(),
      version: (practice.versions?.length || 0) + 1,
    })
  }

  return (
    <div className="hig-screen" data-artboard={leaveSheetOpen ? 'P04-L' : 'P04'}>
      <TopNav title="记下这次的真实情况" leftKind="back" onLeft={requestLeave} />

      <div className="hig-scroll">
        <p className="hig-body" style={{ fontSize: 16 }}>
          正在聊：{practice.title}
        </p>

        <div className="hig-kv-block" style={{ gap: 8 }}>
          <label className="hig-meta" htmlFor="p04-feedback-input">
            记下一点真实情况
          </label>
          <textarea
            ref={textareaRef}
            id="p04-feedback-input"
            className="hig-textarea"
            placeholder="写下这次尝试后的真实感受、顺手的地方，或卡住的原因…"
            maxLength={2000}
            value={draftText}
            onChange={(e) => onUpdateDraft(e.target.value)}
          />
          <p className="hig-meta">写一项观察、感受或困难就好。</p>
        </div>

        <button type="button" className="hig-text-link" onClick={onOpenChat}>
          通过对话记录
        </button>
      </div>

      <footer className="hig-footer">
        <Button variant="primary" disabled={!hasUnsaved} onClick={handleSave}>
          保存这条记录
        </Button>
        <Button variant="secondary" onClick={requestLeave}>
          返回
        </Button>
      </footer>
      <HomeIndicator />

      {/* P04-L 未保存记录确认弹窗（3 个明确选项，禁止误触关闭，隐藏重复×） */}
      {leaveSheetOpen ? (
        <BottomSheet
          title="这条记录还没保存"
          allowScrimClose={false}
          showClose={false}
          onClose={() => {
            setLeaveSheetOpen(false)
            setTimeout(() => textareaRef.current?.focus(), 0)
          }}
        >
          <p className="hig-sheet-desc">
            保留草稿后，下次可以接着写。放弃会清除这次未保存的内容。
          </p>
          <Button
            variant="primary"
            onClick={() => {
              // 保留当前 recordDraft 并返回来源页
              onUpdateDraft(draftText)
              setLeaveSheetOpen(false)
              onExit('draft-kept')
            }}
          >
            保留草稿并返回
          </Button>
          <div className="hig-footer-row">
            <Button
              variant="secondary"
              onClick={() => {
                // 回到表单并完整保留输入
                setLeaveSheetOpen(false)
                setTimeout(() => textareaRef.current?.focus(), 0)
              }}
            >
              继续编辑
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                // 仅清除本次未保存的 recordDraft，绝不删除任何已保存的 records[]
                onUpdateDraft('')
                setLeaveSheetOpen(false)
                onExit('discarded')
              }}
            >
              放弃记录
            </Button>
          </div>
        </BottomSheet>
      ) : null}
    </div>
  )
}
