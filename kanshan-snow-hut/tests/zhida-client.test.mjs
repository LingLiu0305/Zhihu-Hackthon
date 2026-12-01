import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import test from 'node:test'
import ts from 'typescript'

const sourcePath = new URL('../lib/zhida.ts', import.meta.url)
const tempDir = mkdtempSync(join(tmpdir(), 'kanshan-zhida-test-'))
const compiledPath = join(tempDir, 'zhida.cjs')
const source = readFileSync(sourcePath, 'utf8')
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
})
writeFileSync(compiledPath, compiled.outputText)
const { requestZhidaAnalysis, requestZhidaJson, ZhidaClientError } = createRequire(import.meta.url)(compiledPath)

test.after(() => rmSync(tempDir, { recursive: true, force: true }))

const goal = { question: '尝试改变熬夜习惯', intent: '减少睡前刷屏并改善作息' }
const selectedCards = [{
  id: 'zhihu-round-card',
  title: '睡前使用电子设备',
  summary: '给设备设置明确的睡前收尾动作。',
  condition: '睡前持续使用设备时',
  reason: '与本轮反馈有关',
  sourceUrl: 'https://www.zhihu.com/question/123',
  demo: false,
}]

function fakeResponse(content, status = 200) {
  return new Response(JSON.stringify({ choices: [{ message: { content } }] }), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

test('sends zhida-fast-1p5 as non-streaming and returns validated JSON', async () => {
  let captured
  const result = await requestZhidaAnalysis({ goal, feedback: '手机放远了，但我换平板继续刷', selectedCards }, {
    env: { ZHIHU_ACCESS_SECRET: 'secret-for-test' },
    fetchImpl: async (url, init) => {
      captured = { url: String(url), init, body: JSON.parse(init.body) }
      return fakeResponse(JSON.stringify({
        analysis: '刷屏转移到了平板。',
        suggestion: '今晚把手机和平板都放到卧室外充电。',
        reason: '只移走手机仍有替代设备。',
        usedCardIds: ['卡片1'],
      }))
    },
  })

  assert.equal(captured.url, 'https://developer.zhihu.com/v1/chat/completions')
  assert.equal(captured.body.model, 'zhida-fast-1p5')
  assert.equal(captured.body.stream, false)
  const prompt = captured.body.messages.at(-1).content
  assert.match(prompt, /"id":"卡片1"/)
  assert.doesNotMatch(prompt, /zhihu-round-card/)
  assert.deepEqual(result.usedCardIds, ['zhihu-round-card'])
})

test('includes the user supplied attempted action in review context', async () => {
  let requestBody
  await requestZhidaAnalysis({
    goal: { question: '改善睡眠', intent: '减少晚睡' },
    feedback: '换平板继续刷',
    attemptedAction: '把手机放到卧室外',
    selectedCards: [],
  }, {
    env: { ZHIHU_ACCESS_SECRET: 'test-secret', ZHIHU_ZHIDA_MODEL: 'zhida-fast-1p5' },
    fetchImpl: async (_url, options) => {
      requestBody = JSON.parse(options.body)
      return Response.json({ choices: [{ message: { content: JSON.stringify({ analysis: '分析', suggestion: '建议', reason: '理由', usedCardIds: [] }) } }] })
    },
  })
  assert.match(requestBody.messages.at(-1).content, /把手机放到卧室外/)
})

test('allows empty selected cards and requires empty usedCardIds', async () => {
  await assert.doesNotReject(() => requestZhidaAnalysis({ goal, feedback: '作业做到凌晨一点', selectedCards: [] }, {
    env: { ZHIHU_ACCESS_SECRET: 'secret-for-test' },
    fetchImpl: async () => fakeResponse(JSON.stringify({
      analysis: '作业收尾过晚。',
      suggestion: '今晚先设作业收尾闹钟，响后写下明天第一步并合上电脑。',
      reason: '反馈指出是作业挤占睡眠。',
      usedCardIds: [],
    })),
  }))
})

test('rejects model references outside the selected card IDs', async () => {
  await assert.rejects(() => requestZhidaAnalysis({ goal, feedback: '反馈', selectedCards }, {
    env: { ZHIHU_ACCESS_SECRET: 'secret-for-test' },
    fetchImpl: async () => fakeResponse(JSON.stringify({
      analysis: '分析', suggestion: '下一步', reason: '理由', usedCardIds: ['other-round-card'],
    })),
  }), (error) => error instanceof ZhidaClientError && error.code === 'SERVER_ERROR')
})

test('rejects malformed model JSON without falling back to a rule result', async () => {
  await assert.rejects(() => requestZhidaAnalysis({ goal, feedback: '反馈', selectedCards: [] }, {
    env: { ZHIHU_ACCESS_SECRET: 'secret-for-test' },
    fetchImpl: async () => fakeResponse('not json'),
  }), (error) => error instanceof ZhidaClientError && error.code === 'SERVER_ERROR')
})

test('extracts one complete validated JSON object from surrounding model prose', async () => {
  const result = await requestZhidaAnalysis({ goal, feedback: '反馈', selectedCards: [] }, {
    env: { ZHIHU_ACCESS_SECRET: 'secret-for-test' },
    fetchImpl: async () => fakeResponse(`结果如下：\n${JSON.stringify({
      analysis: '手机换成平板后仍在刷屏。',
      suggestion: '今晚把手机和平板放到卧室外充电。',
      reason: '反馈显示替代设备没有纳入约定。',
      usedCardIds: [],
    })}\n请按需调整。`),
  })

  assert.match(result.suggestion, /平板/)
})

test('rejects empty answer content and incomplete required fields', async () => {
  for (const content of ['', JSON.stringify({ analysis: '分析', suggestion: '', reason: '理由', usedCardIds: [] })]) {
    await assert.rejects(() => requestZhidaAnalysis({ goal, feedback: '反馈', selectedCards: [] }, {
      env: { ZHIHU_ACCESS_SECRET: 'secret-for-test' },
      fetchImpl: async () => fakeResponse(content),
    }), (error) => error instanceof ZhidaClientError && error.code === 'SERVER_ERROR')
  }
})

test('maps upstream failures to a retryable retrieval error', async () => {
  await assert.rejects(() => requestZhidaAnalysis({ goal, feedback: '反馈', selectedCards: [] }, {
    env: { ZHIHU_ACCESS_SECRET: 'secret-for-test' },
    fetchImpl: async () => new Response('{}', { status: 503 }),
  }), (error) => error instanceof ZhidaClientError && error.code === 'RETRIEVE_FAILED')
})

test('requires a server-side access secret', async () => {
  await assert.rejects(() => requestZhidaAnalysis({ goal, feedback: '反馈', selectedCards: [] }, {
    env: {},
    fetchImpl: async () => { throw new Error('must not call upstream') },
  }), (error) => error instanceof ZhidaClientError && error.code === 'AUTH_REQUIRED')
})

test('maps an upstream timeout to a retryable retrieval error', async () => {
  await assert.rejects(() => requestZhidaAnalysis({ goal, feedback: '反馈', selectedCards: [] }, {
    env: { ZHIHU_ACCESS_SECRET: 'secret-for-test' },
    fetchImpl: async () => { const error = new Error('timed out'); error.name = 'TimeoutError'; throw error },
  }), (error) => error instanceof ZhidaClientError && error.code === 'RETRIEVE_FAILED')
})

test('shares the same authenticated Zhida transport and JSON extraction for card curation', async () => {
  let body
  const result = await requestZhidaJson([{ role: 'user', content: '只返回 JSON' }], {
    env: { ZHIHU_ACCESS_SECRET: 'secret-for-test', ZHIHU_ZHIDA_MODEL: 'custom-fast-model' },
    fetchImpl: async (_url, init) => {
      body = JSON.parse(init.body)
      return fakeResponse('```json\n{"cards":[]}\n```')
    },
  })
  assert.equal(body.model, 'custom-fast-model')
  assert.equal(body.stream, false)
  assert.deepEqual(result, { cards: [] })
})
