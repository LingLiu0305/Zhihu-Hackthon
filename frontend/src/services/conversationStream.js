export async function readConversationStream(body, onFrame) {
  const reader = body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ''
  try {
    for (;;) {
      const { value = '', done } = await reader.read()
      const lines = (buffer + value).split('\n')
      buffer = lines.pop() || ''
      if (done && buffer) lines.push(buffer)
      for (const line of lines) {
        if (!line.trim()) continue
        const frame = JSON.parse(line)
        if (frame.type === 'final') return frame
        onFrame(frame)
      }
      if (done) throw new Error('回复中断，请用原文重试。')
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
}
