import assert from 'node:assert/strict'
import test from 'node:test'
import { resolve } from 'node:path'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { buildReport, configState, databasePath, formatReport } from '../scripts/check-config.mjs'

const configured = {
  ZHIHU_ACCESS_SECRET: 'real-secret-value',
  KANSHAN_CARD_MODEL_API_KEY: 'real-key-value',
  KANSHAN_CARD_MODEL_BASE_URL: 'https://llm.example.com/v1',
  KANSHAN_CARD_MODEL_ID: 'model-x',
}

test('配置状态：缺失、空白、模板占位值与真实值', () => {
  assert.equal(configState(undefined), 'missing')
  assert.equal(configState(''), 'missing')
  assert.equal(configState('   '), 'missing')
  assert.equal(configState('replace-with-your-zhihu-access-secret'), 'placeholder')
  assert.equal(configState('your-model-id'), 'placeholder')
  assert.equal(configState('https://api.example.com/v1'), 'placeholder')
  assert.equal(configState('real-secret-value'), 'configured')
  assert.equal(configState('false'), 'configured')
})

test('数据库路径：默认相对当前目录，自定义必须为绝对路径', () => {
  const fallback = databasePath({}, '/tmp/project')
  assert.equal(fallback.path, resolve('/tmp/project', 'data/kanshan.sqlite'))
  assert.equal(fallback.absolute, true)
  assert.equal(fallback.explicit, false)
  assert.equal(databasePath({ KANSHAN_DB_PATH: '/var/lib/kanshan.sqlite' }).absolute, true)
  const relative = databasePath({ KANSHAN_DB_PATH: 'data/kanshan.sqlite' })
  assert.equal(relative.absolute, false)
  assert.equal(relative.explicit, true)
})

test('报告：必需配置齐全且目录可写时 ready', t => {
  const dir = mkdtempSync(resolve(tmpdir(), 'kanshan-config-test-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const report = buildReport({ ...configured, KANSHAN_DB_PATH: resolve(dir, 'kanshan.sqlite') }, { dotEnvExists: true })
  assert.equal(report.ready, true)
  assert.deepEqual(report.missing, [])
  assert.deepEqual(report.problems, [])
  assert.equal(report.database.directoryWritable, true)
})

test('报告：占位值、缺失与相对 DB 路径都被识别为未就绪', () => {
  const env = {
    ...configured,
    ZHIHU_ACCESS_SECRET: 'replace-with-your-zhihu-access-secret',
    KANSHAN_CARD_MODEL_ID: '',
    KANSHAN_DB_PATH: 'relative/kanshan.sqlite',
  }
  const report = buildReport(env, { cwd: process.cwd(), dotEnvExists: true })
  assert.equal(report.ready, false)
  assert.equal(report.missing.length, 2)
  assert.ok(report.problems.some(problem => problem.includes('绝对路径')))
})

test('报告：缺少 .env.local 时给出提示', () => {
  const report = buildReport({}, { cwd: process.cwd(), dotEnvExists: false })
  assert.equal(report.ready, false)
  assert.equal(report.missing.length, 4)
  assert.ok(report.problems.some(problem => problem.includes('.env.local')))
})

test('报告文本不泄露任何凭据值', () => {
  const text = formatReport(buildReport(configured, { cwd: process.cwd(), dotEnvExists: true }))
  assert.ok(text.includes('ZHIHU_ACCESS_SECRET'))
  assert.ok(!text.includes('real-secret-value'))
  assert.ok(!text.includes('real-key-value'))
  assert.ok(!text.includes('llm.example.com'))
  assert.match(text, /不代表已部署/)
})
