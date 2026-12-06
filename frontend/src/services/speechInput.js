// Web Speech API 仅由浏览器提供。纯函数抽离出来，便于在 Node 测试中验证合并与错误映射。
export function speechRecognitionConstructor(scope = globalThis) {
  return scope?.SpeechRecognition || scope?.webkitSpeechRecognition || null
}

export function speechInputSupported(scope = globalThis) {
  return Boolean(speechRecognitionConstructor(scope))
}

// 把识别结果合并进已有草稿：以「开始识别时的草稿」为基准整体重算，
// 这样 interim 结果反复刷新也不会重复追加；中文之间不加多余空格。
export function mergeSpeechDraft(draft, finalText = '', interimText = '') {
  const original = typeof draft === 'string' ? draft : ''
  const base = original.replace(/\s+$/, '')
  const spoken = `${finalText ?? ''}${interimText ?? ''}`.trim()
  if (!spoken) return original
  if (!base) return spoken
  const needsSpace = !/[，。！？、,.!?;；:：\u3400-\u9fff]$/.test(base)
  return needsSpace ? `${base} ${spoken}` : `${base}${spoken}`
}

export function speechErrorMessage(code) {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return '麦克风权限被拒绝，请在浏览器设置里允许后重试。'
    case 'no-speech':
      return '没有听到声音，请靠近麦克风再试一次。'
    case 'network':
      return '语音识别服务连接失败，请检查网络后重试。'
    case 'audio-capture':
      return '没有可用的麦克风设备。'
    case 'aborted':
      return ''
    default:
      return '语音识别暂时不可用，请重试或改用文字输入。'
  }
}
