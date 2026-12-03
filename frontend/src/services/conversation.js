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
      const responseText = await response.text()
      if (!responseText.trim()) throw new SyntaxError('empty response body')
      envelope = JSON.parse(responseText)
    } catch (error) {
      if (timedOut) throw new ConversationApiError('聊天服务请求超时，请重试。')
      if (import.meta.env?.DEV) {
        console.warn('[conversation-api] Non-JSON response', {
          path, status: response.status,
          contentType: response.headers.get('content-type') || 'missing',
          detail: error.message,
        })
      }
      throw new ConversationApiError('聊天服务暂时无法读取数据，请确认服务运行后重试。', { code: 'INVALID_RESPONSE', status: response.status })
    }
    if (!response.ok || envelope?.ok !== true) {
      throw new ConversationApiError(
        envelope?.error?.message || ('聊天请求失败（HTTP ' + response.status + '）'),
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
    if (import.meta.env?.DEV) console.warn('[conversation-api] Request failed', { path, detail: error.message })
    throw new ConversationApiError('无法连接聊天服务，请确认服务已启动后重试。', { code: 'NETWORK_ERROR' })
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
    throw new ConversationApiError('聊天服务的会话恢复数据格式不符合约定')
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
    throw new ConversationApiError('聊天服务的发送响应格式不符合约定')
  }
  return data
}

export { ConversationApiError }
