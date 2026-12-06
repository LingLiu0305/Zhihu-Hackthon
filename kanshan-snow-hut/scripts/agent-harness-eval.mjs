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
  await turn('habit-opening', '我想培养一下每天睡前能看半个小时书的习惯', result =>
    result.debug?.retrieval === 'skipped' && !result.assistantMessage.plan &&
    (result.assistantMessage.content.match(/[？?]/gu)?.length ?? 0) === 1 &&
    /睡前|半个小时|半小时|30分钟/u.test(result.assistantMessage.content))
  conversationId = undefined
  const reading = [
    ['reading-advice', '我现在想每天读半个小时的书 我该怎么做呢？', /半\s*(?:个\s*)?小时|(?:30|三十)\s*分钟/u],
    ['reading-distraction', '我觉得是容易分心', /分心|走神|注意力|干扰/u],
    ['reading-duration', '就半个小时', /半\s*(?:个\s*)?小时|(?:30|三十)\s*分钟/u],
  ]
  for (const [id, input, expected] of reading) {
    await turn(id, input, result => expected.test(result.assistantMessage.content) &&
      result.harness.confirmedVersionId === null &&
      !/(?:想|能|可以|愿意).{0,12}(?:读|看).{0,5}(?:多久|多长)|(?:从|读)\s*(?:多久|多长)/u.test(result.assistantMessage.content))
  }

  if (process.argv.includes('--cross-topic')) {
    for (const [name, opening, limit, expected] of [
      ['study', '我想恢复备考复习，晚上有家务，连学一个小时坚持不下来。有什么办法？', '二十分钟以内。', /(?:20|二十)\s*分钟/u],
      ['movement', '我想养成散步的习惯，下班太累，之前逼自己每天走一万步没坚持。有什么办法？', '我愿意晚饭后先走五分钟。', /(?:5|五)\s*分钟/u],
    ]) {
      conversationId = undefined
      await turn(name + '-advice', opening, result => Boolean(result.assistantMessage.content))
      await turn(name + '-limit', limit, result => expected.test(result.assistantMessage.content) &&
        result.harness.confirmedVersionId === null)
    }
    conversationId = undefined
    await turn('ordinary-chat', '今天碰巧听到一首很喜欢的歌，心情一下变好了。', result => !result.assistantMessage.plan)
  } else {
    const draft = await turn('live-generate', '帮我把这件事写成三天的阅读计划，至少列两步。', result =>
      result.harness.phase === 'PLAN_REVIEW' && result.harness.confirmedVersionId === null &&
      (result.assistantMessage.plan?.sections.flatMap(section => section.steps).length ?? 0) >= 2)
    await turn('live-clarify-revision', '我想一起改改这份计划', result =>
      !result.assistantMessage.plan && result.harness.version?.versionId === draft?.harness.version?.versionId)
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
