export const mockGoal = { question: '尝试改变熬夜习惯', intent: '尝试改变熬夜习惯，观察手机使用与作息' }
export const mockCards = { user: [], fox: [
  { id: 'demo-phone', title: '让手机离开床边', summary: '睡前把手机放在床够不到的地方，减少顺手拿起的机会。', condition: '适合主要被手机分心时', reason: '减少触发刷屏的便利性', sourceUrl: null, demo: true },
  { id: 'demo-plan', title: '给收尾留出缓冲', summary: '睡前安排一个短的收尾步骤，避免任务拖到深夜。', condition: '适合作业或工作延迟入睡时', reason: '区分刷屏与任务占用时间', sourceUrl: null, demo: true },
] }
export function mockAnalysis(feedback = '') {
  const text = String(feedback).toLowerCase()
  if (/平板|继续刷|又刷/.test(text)) return { analysis: '手机放远后改用平板继续刷，说明分心入口转移到了另一台设备。', suggestion: '今晚12点把手机和平板都放到床够不到的地方。', reason: '反馈提到了换设备继续刷，先减少可替代设备的触达。' }
  if (/作业|凌晨一点|做到/.test(text)) return { analysis: '你没有刷手机，但作业做到凌晨一点，主要困难是任务收尾时间过晚。', suggestion: '今晚11点半先停下来，写下作业剩余部分并安排明天继续。', reason: '反馈显示时间被作业占用，建议先设置收尾点。' }
  return { analysis: '这是一条基于反馈文本的本地演示规则分析，不是大模型。', suggestion: '今晚12点把手机放到床够不到的地方。', reason: '先尝试降低睡前拿手机的便利性。' }
}
