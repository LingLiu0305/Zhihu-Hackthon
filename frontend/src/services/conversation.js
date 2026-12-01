class ConversationApiError extends Error {
  constructor(message, { code = null, status = 0 } = {}) {
    super(message)
    this.name = 'ConversationApiError'
    this.code = code
    this.status = status
  }
}

async function request(path, options = {}) {
  const controller = new AbortController()
  const externalSignal = options.signal
  const abortFromCaller = () => controller.abort()
  if (externalSignal?.aborted) controller.abort()
  else externalSignal?.addEventListener('abort', abortFromCaller, { once: true })
  let timedOut = false
  const timeout = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, 30_000)
  try {
    const response = await fetch(path, {
      credentials: 'same-origin',
      ...options,
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json', ...options.headers },
    })
    let envelope
    try {
      envelope = await response.json()
    } catch (error) {
      if (timedOut) throw new ConversationApiError('聊天服务请求超时，请重试。')
      throw new ConversationApiError(`聊天服务返回了无法解析的数据（HTTP ${response.status}）：${error.message}`, { status: response.status })
    }
    if (!response.ok || envelope?.ok !== true) {
      throw new ConversationApiError(
        envelope?.error?.message || `聊天请求失败（HTTP ${response.status}）`,
        { code: envelope?.error?.code || null, status: response.status },
      )
    }
    if (!envelope.data || typeof envelope.data !== 'object') {
      throw new ConversationApiError('聊天服务响应缺少 data 数据', { status: response.status })
    }
    return envelope.data
  } catch (error) {
    if (externalSignal?.aborted || error instanceof ConversationApiError) throw error
    if (timedOut) throw new ConversationApiError('聊天服务请求超时，请重试。')
    throw new ConversationApiError(`无法连接聊天服务：${error.message}`)
  } finally {
    clearTimeout(timeout)
    externalSignal?.removeEventListener('abort', abortFromCaller)
  }
}

export async function getConversation(conversationId, { signal } = {}) {
  const query = conversationId ? `?id=${encodeURIComponent(conversationId)}` : ''
  const data = await request(`/api/conversation${query}`, { signal })
  const validMessages = Array.isArray(data.messages) && data.messages.every(message =>
    typeof message?.messageId === 'string' &&
    (message.role === 'user' || message.role === 'assistant') &&
    typeof message.content === 'string' &&
    typeof message.createdAt === 'string'
  )
  if (!(data.conversationId === null || typeof data.conversationId === 'string') || !validMessages) {
    throw new ConversationApiError('聊天服务的会话恢复数据格式不符合契约')
  }
  return data
}

export async function postConversation({ requestId, content, conversationId, signal }) {
  const body = { requestId, content }
  if (conversationId) body.conversationId = conversationId
  const data = await request('/api/conversation', {
    method: 'POST',
    body: JSON.stringify(body),
    signal,
  })
  if (typeof data.conversationId !== 'string' || data.userMessage?.role !== 'user' || data.assistantMessage?.role !== 'assistant') {
    throw new ConversationApiError('聊天服务的发送响应格式不符合契约')
  }
  return data
}

export { ConversationApiError }
