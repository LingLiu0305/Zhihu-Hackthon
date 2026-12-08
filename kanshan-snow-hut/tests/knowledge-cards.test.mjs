import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import test from 'node:test'
import ts from 'typescript'

const tempDir = mkdtempSync(join(tmpdir(), 'kanshan-knowledge-cards-'))
const source = readFileSync(new URL('../lib/knowledge-cards.ts', import.meta.url), 'utf8')
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
})
const compiledPath = join(tempDir, 'knowledge-cards.cjs')
writeFileSync(compiledPath, compiled.outputText)
const { curateKnowledgeCards, createSearchExcerptCards } = createRequire(import.meta.url)(compiledPath)

test.after(() => rmSync(tempDir, { recursive: true, force: true }))

const goal = { question: '尝试改变熬夜习惯', intent: '减少睡前刷屏并改善作息' }
const candidates = [
  { sourceId: 'src-a', title: '睡前设备管理', excerpt: '睡前将电子设备放到卧室外充电。', url: 'https://www.zhihu.com/question/1/answer/11?utm_source=search' },
  { sourceId: 'src-b', title: '作业收尾', excerpt: '为晚间任务设定明确的停止时间。', url: 'https://www.zhihu.com/question/2/answer/22' },
]

test('curates up to three cards and restores URLs only from this round candidates', async () => {
  let messages
  const result = await curateKnowledgeCards(goal, candidates, async inputMessages => {
    messages = inputMessages
    return { cards: [
      { sourceId: 'src-a', title: '睡前设备收尾', summary: '睡前把设备放到卧室外充电。', condition: '睡前容易继续刷屏时', reason: '减少床边设备带来的继续使用机会。' },
      { sourceId: 'src-b', title: '给作业设停止点', summary: '预先设定作业停止时间。', condition: '晚间任务容易拖延时', reason: '让剩余任务有明确的次日安排。' },
    ] }
  })

  assert.equal(result.cardMode, 'model')
  assert.equal(result.cards.length, 2)
  assert.equal(result.cards[0].sourceUrl, candidates[0].url)
  assert.equal(result.cards[0].demo, false)
  assert.notEqual(messages[1].content.includes(candidates[0].url), true)
})

test('allows zero candidates without calling the model', async () => {
  let called = false
  const result = await curateKnowledgeCards(goal, [], async () => { called = true; return { cards: [] } })
  assert.deepEqual(result, { cards: [], cardMode: null })
  assert.equal(called, false)
})

test('a valid empty model result stays empty', async () => {
  const result = await curateKnowledgeCards(goal, candidates, async () => ({ cards: [] }))
  assert.deepEqual(result, { cards: [], cardMode: null })
})

test('accepts Zhida knowledgeCards wrapping while deriving missing conditions honestly', async () => {
  const result = await curateKnowledgeCards(goal, candidates, async () => ({
    goal: goal.question,
    knowledgeCards: [{
      sourceId: 'src-a', title: '睡前设备管理', content: '睡前把电子设备放到卧室外充电。',
      sourceTitle: candidates[0].title, relevance: '减少床边设备触发刷屏的机会。',
    }],
    notes: [],
  }))
  assert.equal(result.cardMode, 'model')
  assert.equal(result.cards[0].condition, '原文未说明')
  assert.equal(result.cards[0].reason, '减少床边设备触发刷屏的机会。')
  assert.equal(result.cards[0].sourceUrl, candidates[0].url)
})

test('rejects unknown, duplicate, malformed, or excessive model card references', async () => {
  const invalidDrafts = [
    { cards: [{ sourceId: 'other-round', title: '卡片', summary: '摘要', condition: '适用', reason: '原因' }] },
    { cards: [
      { sourceId: 'src-a', title: '卡片一', summary: '摘要', condition: '适用', reason: '原因' },
      { sourceId: 'src-a', title: '卡片二', summary: '摘要', condition: '适用', reason: '原因' },
    ] },
    { cards: [{ sourceId: 'src-a', title: '', summary: '摘要', condition: '适用', reason: '原因' }] },
    { cards: [{ sourceId: 'src-a', title: '这是一条标题超过十六个字的知识卡标题', summary: '摘要', condition: '适用', reason: '原因' }] },
    { cards: [{ sourceId: 'src-a', title: '睡前设备', summary: '摘'.repeat(61), condition: '适用', reason: '原因' }] },
    { cards: Array.from({ length: 4 }, (_, index) => ({ sourceId: `src-${index}`, title: '卡片', summary: '摘要', condition: '适用', reason: '原因' })) },
  ]

  for (const draft of invalidDrafts) {
    await assert.rejects(() => curateKnowledgeCards(goal, candidates, async () => draft))
  }
})

test('rejects a card summary copied verbatim from the source excerpt', async () => {
  await assert.rejects(() => curateKnowledgeCards(goal, candidates, async () => ({ cards: [{
    sourceId: 'src-a', title: '设备收尾', summary: candidates[0].excerpt,
    condition: '原文未说明', reason: '与目标相关。',
  }] })), /复制了搜索原文/)
})

test('retries repeated source IDs with unique-source instructions before returning model cards', async () => {
  const card = { sourceId: 'src-a', title: '设备收尾', summary: '睡前把电子设备带出卧室。', condition: '原文未说明', reason: '减少睡前刷屏机会。' }
  let attempts = 0
  const result = await curateKnowledgeCards(goal, candidates, async messages => {
    if (++attempts === 1) return { cards: [card, card] }
    assert.match(messages.at(-1).content, /每个来源编号最多使用一次/)
    return { cards: [card] }
  })
  assert.equal(attempts, 2)
  assert.equal(result.cardMode, 'model')
  assert.equal(result.cards[0].sourceUrl, candidates[0].url)
})

test('builds honest search excerpt fallback cards with original source links', () => {
  const cards = createSearchExcerptCards(candidates)
  assert.equal(cards.length, 2)
  assert.equal(cards[0].sourceUrl, candidates[0].url)
  assert.equal(cards[0].condition, '原文未说明')
  assert.match(cards[0].reason, /知乎搜索摘要/)
  assert.equal(cards[0].demo, false)
})

test('an excerpt without content tells the user to open the source', () => {
  const [card] = createSearchExcerptCards([{ ...candidates[0], excerpt: '' }])
  assert.match(card.summary, /打开原文/)
})

test('keeps fallback card summaries short', () => {
  const [card] = createSearchExcerptCards([{ ...candidates[0], excerpt: '🌙'.repeat(500) }])
  assert.equal(card.summary, `${'🌙'.repeat(59)}…`)
  assert.ok(card.summary.endsWith('…'))
})
