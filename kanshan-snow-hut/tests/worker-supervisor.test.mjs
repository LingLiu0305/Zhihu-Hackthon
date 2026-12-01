import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import test from 'node:test'
import { startWorkerSupervisor } from '../scripts/worker-supervisor.mjs'

test('restarts an exited worker and stops restarting after shutdown', async () => {
  const children = []
  const spawnWorker = () => {
    const child = new EventEmitter()
    child.exitCode = null
    child.kill = signal => { child.killedWith = signal }
    children.push(child)
    if (children.length === 1) process.nextTick(() => child.emit('exit', 1, null))
    return child
  }
  const supervisor = startWorkerSupervisor({ spawnWorker, restartDelayMs: 5, logError: () => {} })
  await new Promise((resolve, reject) => {
    const deadline = setTimeout(() => reject(new Error('worker was not restarted')), 1_000)
    const check = setInterval(() => {
      if (children.length === 2) { clearInterval(check); clearTimeout(deadline); resolve() }
    }, 2)
  })
  supervisor.stop('SIGTERM')
  assert.equal(children.length, 2)
  assert.equal(children[1].killedWith, 'SIGTERM')
})
