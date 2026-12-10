#!/usr/bin/env node
// 部署前配置自检：只报告配置项是否就绪，绝不打印任何凭据值。
// 通过自检仅表示本机配置齐备，不代表服务已部署、已上线或已接入监控。
import { accessSync, constants, existsSync } from 'node:fs'
import { dirname, isAbsolute, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const PLACEHOLDER = /^(?:replace-with-|your-|https:\/\/api\.example\.com)/i

export const CONFIG_CHECKS = [
  { key: 'ZHIHU_ACCESS_SECRET', level: 'required', purpose: '知乎真实检索（缺失时检索报错，不得回退伪造内容）' },
  { key: 'KANSHAN_CARD_MODEL_API_KEY', level: 'required', purpose: '知识卡整理模型凭据' },
  { key: 'KANSHAN_CARD_MODEL_BASE_URL', level: 'required', purpose: '模型服务地址' },
  { key: 'KANSHAN_CARD_MODEL_ID', level: 'required', purpose: '模型 ID' },
  { key: 'KANSHAN_AGENT_ENABLED', level: 'optional', purpose: '大模型主导对话开关' },
  { key: 'KANSHAN_DB_PATH', level: 'optional', purpose: 'SQLite 绝对路径' },
]

// 只判断值是否可用，不返回也不打印值本身。
export function configState(value) {
  if (typeof value !== 'string') return 'missing'
  const trimmed = value.trim()
  if (!trimmed) return 'missing'
  if (PLACEHOLDER.test(trimmed)) return 'placeholder'
  return 'configured'
}

export function databasePath(env, cwd = process.cwd()) {
  const configured = env.KANSHAN_DB_PATH?.trim()
  if (!configured) return { path: resolve(cwd, 'data/kanshan.sqlite'), absolute: true, explicit: false }
  return { path: configured, absolute: isAbsolute(configured), explicit: true }
}

export function buildReport(env = process.env, { cwd = process.cwd(), dotEnvExists = null } = {}) {
  const items = CONFIG_CHECKS.map(check => ({ ...check, state: configState(env[check.key]) }))
  const db = databasePath(env, cwd)
  const problems = []
  if (!db.absolute) problems.push('KANSHAN_DB_PATH 必须是绝对路径，否则服务启动会失败。')
  let directoryWritable = true
  try { accessSync(dirname(db.path), constants.W_OK) } catch {
    directoryWritable = false
    problems.push('SQLite 文件所在目录不可写或不存在，请先创建目录。')
  }
  const missing = items.filter(item => item.level === 'required' && item.state !== 'configured')
  const localEnvFile = dotEnvExists ?? existsSync(resolve(appDir, '.env.local'))
  if (!localEnvFile && missing.length) problems.push('未发现 .env.local；请由 .env.example 复制后填入真实值，切勿提交或打印。')
  return {
    items,
    database: { ...db, directoryWritable },
    localEnvFile,
    missing,
    problems,
    ready: missing.length === 0 && problems.length === 0,
  }
}

const STATE_LABEL = { configured: '已配置', placeholder: '占位值', missing: '缺失' }

export function formatReport(report) {
  const lines = [
    '看山雪屋 · 部署前配置自检',
    '（仅检测本机配置；不代表已部署、已上线或已接入监控）',
    '',
  ]
  for (const item of report.items) {
    lines.push(`[${STATE_LABEL[item.state]}] ${item.key} — ${item.purpose}`)
  }
  lines.push('')
  lines.push(`SQLite：${report.database.path}`)
  lines.push(`目录可写：${report.database.directoryWritable ? '是' : '否'}；自定义路径：${report.database.explicit ? '是' : '否'}`)
  lines.push(`.env.local：${report.localEnvFile ? '存在' : '不存在'}`)
  if (report.problems.length) {
    lines.push('', '需要处理：')
    for (const problem of report.problems) lines.push(`- ${problem}`)
  }
  lines.push('', report.ready
    ? '结论：必需配置已就绪。下一步仍需自行部署、配置反向代理与监控，本脚本不代替上线。'
    : `结论：配置未就绪（${report.missing.length} 项必需配置缺失/占位，${report.problems.length} 项问题）。`)
  lines.push('参考：API.md「未实现与受限模块」章节；凭据切勿提交 Git 或打印。')
  return lines.join('\n')
}

function main() {
  const report = buildReport()
  console.log(formatReport(report))
  if (process.argv.includes('--strict') && !report.ready) process.exitCode = 1
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main()
