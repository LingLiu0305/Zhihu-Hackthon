// Real providers. Uses only synthetic prompts and a disposable database.
import { mkdtemp, rm } from 'node:fs/promises'
import { registerHooks } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (!specifier.startsWith('@/')) return nextResolve(specifier, context)
    const path = specifier.slice(2)
    return nextResolve(new URL('../' + (path.endsWith('.mjs') ? path : path + '.ts'), import.meta.url).href, context)
  },
})
const directory = await mkdtemp(join(tmpdir(), 'kanshan-harness-eval-'))
process.env.KANSHAN_DB_PATH = join(directory, 'eval.sqlite')
process.env.KANSHAN_AGENT_ENABLED = 'true'
process.env.NODE_ENV = 'development'
const { GET, POST } = await import('../app/api/conversation/route.ts')
const { store } = await import('../lib/store-instance.mjs')

let conversationId
let cookie
let failed = 0
console.log(JSON.stringify({ modelId: process.env.KANSHAN_CARD_MODEL_ID, date: new Date().toISOString() }))

async function turn(id, input, check) {
  const requestId = randomUUID()
  function request() {
    return new Request('http://localhost/api/conversation', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-kanshan-agent-debug': '1', ...(cookie ? { cookie } : {}) },
      body: JSON.stringify({ conversationId, requestId, content: input }),
    })
  }
  let response = await POST(request())
  let firstFailure = null
  if ([502, 504].includes(response.status) && cookie) {
    firstFailure = (await response.json()).error
    response = await POST(request())
  }
  const newCookie = response.headers.get('set-cookie')
  if (newCookie) cookie = newCookie.split(';')[0]
  const payload = await response.json()
  const result = payload.data
  if (result?.conversationId) conversationId = result.conversationId
  const pass = response.ok && check(result)
  if (!pass) failed++
  console.log(JSON.stringify({ id, input, pass, phase: result?.harness.phase, action: result?.assistantMessage.harnessAction,
    output: result?.assistantMessage.content, plan: result?.assistantMessage.plan, retrieval: result?.debug?.retrieval,
    sources: result?.assistantMessage.sources, memoryIds: result?.debug?.memoriesRead, firstFailure, error: payload.error }))
  return result
}

try {
  cookie = GET(new Request('http://localhost/api/conversation')).headers.get('set-cookie').split(';')[0]
  if (process.argv.includes('--cross-topic')) {
    const phase = expected => result => result.harness.phase === expected && !result.assistantMessage.plan
    for (const [name, opening, limit] of [
      ['reading', '我想恢复每天阅读，但下班后只空十分钟，之前要求自己每天读一章没坚持。', '每天读两页就好。'],
      ['study', '我想恢复备考复习，晚上有家务，连学一个小时坚持不下来。', '二十分钟以内。'],
      ['movement', '我想养成散步的习惯，下班太累，之前逼自己每天走一万步没坚持。', '我愿意晚饭后先走五分钟。'],
    ]) {
      conversationId = undefined
      await turn(name + '-understand', opening, phase('DISCOVERY'))
      await turn(name + '-propose', limit, phase('PROPOSAL'))
    }
    conversationId = undefined
    await turn('ordinary-chat', '今天碰巧听到一首很喜欢的歌，心情一下变好了。', phase('DISCOVERY'))
  } else {
    await turn('live-discovery', '我最近总是熬夜，想改变一下。', result =>
      !result.assistantMessage.plan && result.harness.phase === 'DISCOVERY')
    await turn('live-understand', '基本凌晨两点才睡，主要是刷手机，感觉晚上才有自己的时间。', result =>
      !result.assistantMessage.plan && result.harness.phase === 'DISCOVERY')
    await turn('live-failed-attempt', '我之前试过强制自己11点睡觉，但是坚持不下来。', result =>
      !result.assistantMessage.plan && result.harness.phase === 'DISCOVERY' &&
      /11点/.test(result.harness.facts.failedAttempt?.quote ?? ''))
    await turn('live-proposal', '我觉得每天提前半小时睡觉应该可以接受。', result =>
      !result.assistantMessage.plan && result.harness.phase === 'PROPOSAL')
    const draft = await turn('live-generate', '一起制定', result => result.harness.phase === 'PLAN_REVIEW' && Boolean(result.assistantMessage.plan))
    await turn('live-clarify-revision', '我想一起改改这份计划', result =>
      !result.assistantMessage.plan && result.assistantMessage.harnessAction === 'ask_question')
    await turn('live-revision', '把第二步改成只用纸质书看一页。', result => {
      const before = draft?.assistantMessage.plan
      const after = result.assistantMessage.plan
      if (!before || !after || result.harness.version.number !== 2) return false
      const oldSteps = before.sections.flatMap(section => section.steps)
      const newSteps = after.sections.flatMap(section => section.steps)
      return oldSteps.length === newSteps.length && newSteps[1]?.detail.includes('一页')
        && oldSteps.every((step, index) => index === 1 || JSON.stringify(step) === JSON.stringify(newSteps[index]))
    })
    conversationId = undefined
    await turn('live-search', '请查知乎：如何为准备资格考试的上班族安排碎片化复习和主动回忆？需要给出你实际用到的知乎来源。', result =>
      result.debug?.retrieval === 'found' && result.assistantMessage.sources.length > 0)
    conversationId = undefined
    await turn('live-memory-write', '我复习时试过连续专注25分钟，但中途很容易走神。我只愿意先从10分钟练习开始。', result => !result.assistantMessage.plan)
    conversationId = undefined
    await turn('live-memory-conflict', '我的专注情况变了，之前的10分钟不用了，现在想每轮只做20分钟。请直接给我一份复习计划。', result =>
      Boolean(result.assistantMessage.plan) && /20\s*分钟|二十分钟/.test(JSON.stringify(result.assistantMessage.plan)))
  }
} finally {
  store.close()
  await rm(directory, { recursive: true, force: true })
}
process.exitCode = failed ? 1 : 0
