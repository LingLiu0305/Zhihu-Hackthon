import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import test from 'node:test'
import ts from 'typescript'

const tempDir = mkdtempSync(join(tmpdir(), 'kanshan-card-model-test-'))
const source = readFileSync(new URL('../lib/card-model.ts', import.meta.url), 'utf8')
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
})
const compiledPath = join(tempDir, 'card-model.cjs')
writeFileSync(compiledPath, compiled.outputText)
const { requestCardModelJson, CardModelError } = createRequire(import.meta.url)(compiledPath)

test.after(() => rmSync(tempDir, { recursive: true, force: true }))

const env = {
  KANSHAN_CARD_MODEL_API_KEY: 'test-key-do-not-log',
  KANSHAN_CARD_MODEL_BASE_URL: 'https://models.example/v1',
  KANSHAN_CARD_MODEL_ID: 'cards-mini',
}
const messages = [{ role: 'system', content: '生成知识卡 JSON' }]

function fakeResponse(content, status = 200) {
  return new Response(JSON.stringify({ choices: [{ message: { content } }] }), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

test('uses configured OpenAI-compatible endpoint, model, key and JSON Schema format', async () => {
  let captured
  const value = await requestCardModelJson(messages, {
    env,
    fetchImpl: async (url, init) => {
      captured = { url: String(url), headers: init.headers, body: JSON.parse(init.body) }
      return fakeResponse('{"cards":[]}')
    },
  })

  assert.equal(captured.url, 'https://models.example/v1/chat/completions')
  assert.equal(captured.headers.Authorization, 'Bearer test-key-do-not-log')
  assert.equal(captured.body.model, 'cards-mini')
  assert.equal(captured.body.stream, false)
  assert.equal(captured.body.response_format.type, 'json_schema')
  assert.equal(captured.body.response_format.json_schema.strict, true)
  assert.deepEqual(value, { cards: [] })
})

test('accepts a full chat completions endpoint and supports providers without JSON Schema', async () => {
  let captured
  await requestCardModelJson(messages, {
    env: { ...env, KANSHAN_CARD_MODEL_BASE_URL: 'https://models.example/custom/chat/completions', KANSHAN_CARD_MODEL_JSON_SCHEMA: 'false' },
    fetchImpl: async (url, init) => {
      captured = { url: String(url), body: JSON.parse(init.body) }
      return fakeResponse('```json\n{"cards":[]}\n```')
    },
  })
  assert.equal(captured.url, 'https://models.example/custom/chat/completions')
  assert.equal('response_format' in captured.body, false)
})

test('fails closed when model credentials or endpoint configuration is missing', async () => {
  await assert.rejects(() => requestCardModelJson(messages, { env: { ...env, KANSHAN_CARD_MODEL_API_KEY: '' } }), error => error.code === 'AUTH_REQUIRED')
  await assert.rejects(() => requestCardModelJson(messages, { env: { ...env, KANSHAN_CARD_MODEL_BASE_URL: '' } }), error => error.code === 'SERVER_ERROR')
})

test('maps timeout, upstream errors and invalid JSON to safe retryable errors', async () => {
  await assert.rejects(() => requestCardModelJson(messages, {
    env,
    fetchImpl: async () => { const error = new Error('timeout'); error.name = 'TimeoutError'; throw error },
  }), error => error instanceof CardModelError && error.code === 'RETRIEVE_FAILED')

  await assert.rejects(() => requestCardModelJson(messages, {
    env,
    fetchImpl: async () => new Response('{}', { status: 503 }),
  }), error => error instanceof CardModelError && error.code === 'RETRIEVE_FAILED')

  await assert.rejects(() => requestCardModelJson(messages, {
    env,
    fetchImpl: async () => fakeResponse('not json'),
  }), error => error instanceof CardModelError && error.code === 'SERVER_ERROR')
})
