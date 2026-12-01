import { spawn as nodeSpawn } from 'node:child_process'
import { resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

export function startWorkerSupervisor({
  spawnWorker = nodeSpawn,
  workerEntry = fileURLToPath(new URL('../worker/explore.mjs', import.meta.url)),
  restartDelayMs = 1_000,
  env = process.env,
  logError = console.error,
} = {}) {
  let child = null
  let restartTimer = null
  let restartPending = false
  let stopping = false

  const scheduleRestart = message => {
    if (stopping || restartPending) return
    restartPending = true
    logError(`[worker-supervisor] ${message}; restarting in ${restartDelayMs}ms`)
    restartTimer = setTimeout(() => {
      restartPending = false
      launch()
    }, restartDelayMs)
  }

  const launch = () => {
    if (stopping) return
    const current = spawnWorker(process.execPath, ['--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', '--experimental-strip-types', workerEntry], {
      cwd: process.cwd(), env, stdio: 'inherit',
    })
    child = current
    current.once('exit', (code, signal) => {
      if (current !== child || stopping) return
      scheduleRestart(`worker exited (code=${code ?? 'null'}, signal=${signal ?? 'none'})`)
    })
    current.once('error', error => {
      if (current !== child || stopping) return
      scheduleRestart(`worker could not start (${error.message})`)
    })
  }

  launch()
  return {
    stop(signal = 'SIGTERM') {
      stopping = true
      if (restartTimer) clearTimeout(restartTimer)
      if (child && child.exitCode === null) child.kill(signal)
    },
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const supervisor = startWorkerSupervisor()
  process.once('SIGINT', () => supervisor.stop('SIGINT'))
  process.once('SIGTERM', () => supervisor.stop('SIGTERM'))
}
