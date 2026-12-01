import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import test from 'node:test'
import ts from 'typescript'

const tempDir = mkdtempSync(join(tmpdir(), 'kanshan-search-test-'))
const source = readFileSync(new URL('../lib/zhihu-search.ts', import.meta.url), 'utf8')
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
})
const compiledPath = join(tempDir, 'zhihu-search.cjs')
writeFileSync(compiledPath, compiled.outputText)
const { searchZhihuCandidates } = createRequire(import.meta.url)(compiledPath)

test.after(() => rmSync(tempDir, { recursive: true, force: true }))

test('returns at most five unique Zhihu candidates with round-local IDs and original URLs', async () => {
  let requestUrl
  const results = [
    { Title: '回答一', Url: 'https://www.zhihu.com/question/1/answer/10?from=search', ContentText: '<p>摘要&nbsp;一</p>' },
    { Title: '重复链接', Url: 'https://www.zhihu.com/question/1/answer/10?from=other', ContentText: '重复' },
    ...Array.from({ length: 6 }, (_, index) => ({ Title: `回答${index + 2}`, Url: `https://www.zhihu.com/answer/${index + 20}`, ContentText: `摘要${index + 2}` })),
    { Title: '非知乎链接', Url: 'https://example.com/answer/1', ContentText: '不应保留' },
  ]
  const candidates = await searchZhihuCandidates({ question: '熬夜', intent: '改善睡眠' }, {
    env: { ZHIHU_ACCESS_SECRET: 'test-secret' },
    fetchImpl: async url => {
      requestUrl = new URL(url)
      return new Response(JSON.stringify({ Code: 0, Data: { Items: results } }), { status: 200 })
    },
  })

  assert.equal(requestUrl.searchParams.get('Count'), '5')
  assert.equal(candidates.length, 5)
  assert.equal(candidates[0].url, results[0].Url)
  assert.equal(candidates[0].excerpt, '摘要 一')
  assert.ok(candidates.every(item => item.sourceId.startsWith('src_')))
  assert.equal(new Set(candidates.map(item => item.sourceId)).size, candidates.length)
})

test('returns an empty array for a successful zero-result search', async () => {
  const candidates = await searchZhihuCandidates({ question: '无结果', intent: '无结果' }, {
    env: { ZHIHU_ACCESS_SECRET: 'test-secret' },
    fetchImpl: async () => new Response(JSON.stringify({ Code: 0, Data: { Items: [] } }), { status: 200 }),
  })
  assert.deepEqual(candidates, [])
})

test('still rejects an upstream search failure', async () => {
  await assert.rejects(() => searchZhihuCandidates({ question: '熬夜', intent: '改善睡眠' }, {
    env: { ZHIHU_ACCESS_SECRET: 'test-secret' },
    fetchImpl: async () => new Response('{}', { status: 503 }),
  }), /知乎搜索暂不可用/)
})
