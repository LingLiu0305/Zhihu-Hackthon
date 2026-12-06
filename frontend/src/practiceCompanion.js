export function practiceCompanion({ status, action, feedback }) {
  if (status !== 'active' && status !== 'paused') return null
  if (feedback?.trim()) {
    return {
      text: '这条记录可以帮我们判断，哪一步值得保留，哪一步可以试着调整。',
      detail: feedback,
      action: 'review',
      label: '带着这条记录去复盘',
    }
  }
  if (status === 'active') {
    return {
      text: '今天先试这一小步。做了一部分也可以回来记，哪一步卡住了同样有用。',
      detail: action,
      action: 'record',
      label: '记下实际情况',
    }
  }
  return null
}
