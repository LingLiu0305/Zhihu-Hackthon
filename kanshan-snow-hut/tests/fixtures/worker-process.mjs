import { createStore } from '../../lib/store.mjs'
import { processNextExplore } from '../../worker/explore.mjs'

const [dbPath, mode] = process.argv.slice(2)
const store = createStore(dbPath)
if (mode === 'hold') {
  const keepAlive = setInterval(() => {}, 1_000)
  await processNextExplore(store, {
    now: 1_100,
    leaseMs: 50,
    search: async () => {
      process.stdout.write('LEASED\n')
      return new Promise(() => {})
    },
  })
  clearInterval(keepAlive)
} else {
  const worked = await processNextExplore(store, {
    now: 1_200,
    clock: () => 1_200,
    leaseMs: 50,
    search: async () => [{ id: 'f-recovered', title: '恢复卡', summary: '测试替身', condition: '测试', reason: '替身', sourceUrl: 'https://www.zhihu.com/answer/1', demo: false }],
  })
  process.stdout.write(worked ? 'FINISHED\n' : 'NO_TASK\n')
}
store.close()
