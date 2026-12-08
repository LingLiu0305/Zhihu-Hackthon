import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { startWorkerSupervisor } from './worker-supervisor.mjs'

const require = createRequire(import.meta.url)
require('@next/env').loadEnvConfig(process.cwd(), true)

const next = spawn(process.execPath, [
  require.resolve('next/dist/bin/next'), 'dev', '--port', '8787', ...process.argv.slice(2),
], { stdio: 'inherit' })
const worker = startWorkerSupervisor()

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => {
    worker.stop(signal)
    next.kill(signal)
  })
}
next.once('error', error => {
  worker.stop()
  console.error(error.message)
  process.exitCode = 1
})
next.once('exit', code => {
  worker.stop()
  process.exitCode = code ?? 0
})
