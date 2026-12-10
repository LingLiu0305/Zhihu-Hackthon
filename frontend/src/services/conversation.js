import { normalizeConversationPlan } from "./conversationPlan.js"

class ConversationApiError extends Error {
  constructor(message, { code = null, status = 0 } = {}) {
    super(message)
    this.name = 'ConversationApiError'
    this.code = code
    this.status = status
  }
}

async function readConversationStream(body, onPreview) {
  const reader = body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ''
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) throw new ConversationApiError('回复中断，请重试。', { code: 'STREAM_INTERRUPTED' })
      buffer += value
      const lines = buffer.split('\n')
      buffer = lines.pop()
      for (const line of lines) {
        if (!line.trim()) continue
        const frame = JSON.parse(line)
        if (frame.type === 'preview' && typeof frame.text === 'string') onPreview?.(frame.text)
        if (frame.type === 'final' && Number.isInteger(frame.status)) return frame
      }
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
}

async function request(path, options = {}, onPreview) {
  const controller = new AbortController()
  const externalSignal = options.signal
  const abortFromCaller = () => controller.abort()
  if (externalSignal?.aborted) controller.abort()
  else externalSignal?.addEventListener('abort', abortFromCaller, { once: true })
  let timedOut = false
  const timeout = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, onPreview ? 45_000 : 30_000)
  try {
    const response = await fetch(path, {
      credentials: 'same-origin',
      ...options,
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json', ...options.headers },
    })
    let envelope
    let status = response.status
    try {
      if (onPreview && response.body && response.headers.get('content-type')?.includes('application/x-ndjson')) {
        const final = await readConversationStream(response.body, onPreview)
        envelope = final.envelope
        status = final.status
      } else {
        const responseText = await response.text()
        if (!responseText.trim()) throw new SyntaxError('empty response body')
        envelope = JSON.parse(responseText)
      }
    } catch (error) {
      if (timedOut) throw new ConversationApiError('聊天服务请求超时，请重试。')
      if (error instanceof ConversationApiError || externalSignal?.aborted) throw error
      if (import.meta.env?.DEV) {
        console.warn('[conversation-api] Non-JSON response', {
          path, status: response.status,
          contentType: response.headers.get('content-type') || 'missing',
          detail: error.message,
        })
      }
      throw new ConversationApiError('聊天服务暂时无法读取数据，请确认服务运行后重试。', { code: 'INVALID_RESPONSE', status: response.status })
    }
    if (status < 200 || status >= 300 || envelope?.ok !== true) {
      throw new ConversationApiError(
        envelope?.error?.message || ('聊天请求失败（HTTP ' + status + '）'),
        { code: envelope?.error?.code || null, status },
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

function normalizeAssistantSources(message) {
  if (message.role !== 'assistant' || !Array.isArray(message.sources) || !message.sources.length) return message
  const sources = message.sources.filter(source => {
    if (typeof source?.sourceId !== 'string' || typeof source.title !== 'string'
      || !source.title.trim() || typeof source.url !== 'string') return false
    try {
      const url = new URL(source.url)
      return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password
        && (url.hostname === 'zhihu.com' || url.hostname.endsWith('.zhihu.com'))
    } catch {
      return false
    }
  })
  // Early Agent replies also stored this exact citation footer inside content.
  const footer = sources.map(({ title, url }) => `\n\n${title}：${url}`).join('')
  const content = footer && message.content?.endsWith(footer)
    ? message.content.slice(0, -footer.length)
    : message.content
  return { ...message, content, sources }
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
  return { ...data, messages: data.messages.map(message => normalizeConversationPlan(normalizeAssistantSources(message))) }
}

export async function postConversation({ requestId, content, conversationId, signal, onPreview }) {
  const body = { requestId, content }
  if (conversationId) body.conversationId = conversationId
  const data = await request('/api/conversation', {
    method: 'POST',
    body: JSON.stringify(body),
    signal,
    ...(onPreview ? { headers: { Accept: 'application/x-ndjson' } } : {}),
  }, onPreview)
  if (typeof data.conversationId !== 'string' || data.userMessage?.role !== 'user' || data.assistantMessage?.role !== 'assistant') {
    throw new ConversationApiError('聊天服务的发送响应格式不符合约定')
  }
  return { ...data, assistantMessage: normalizeConversationPlan(normalizeAssistantSources(data.assistantMessage)) }
}

export { ConversationApiError }

const practicePath = '/api/conversation/practice'

export async function listChatPractices(signal) {
  const data = await request(practicePath, { signal })
  return data.practices
}

export async function getChatPractice(id, signal) {
  const data = await request(`${practicePath}?id=${encodeURIComponent(id)}`, { signal })
  return data.practice
}

export async function confirmChatPlan(conversationId, versionId, signal) {
  const { harness } = await request(practicePath, {
    method: 'POST', signal, body: JSON.stringify({ action: 'confirm_plan', conversationId, versionId }),
  })
  return harness
}

export async function startChatPractice(input, signal) {
  return request(practicePath, { signal, method: 'POST', body: JSON.stringify(input) })
}

export async function prepareChatPracticeReview(id, signal) {
  const { practice } = await request(practicePath, {
    method: 'POST', signal, body: JSON.stringify({ action: 'prepare_review', id }),
  })
  return practice
}

export async function saveChatPracticeFeedback(id, feedback) {
  const data = await request(practicePath, { method: 'PATCH', body: JSON.stringify({ id, feedback }) })
  return data.practice
}

export async function generateChatPracticeReview(id, signal) {
  const data = await request(`${practicePath}/review`, {
    method: 'POST', signal, body: JSON.stringify({ id }),
  })
  return data.practice
}

export async function saveChatPracticeJournal({ id, feedbackRevision, analysis, next, finish }, signal) {
  return request(`${practicePath}/review`, {
    method: 'PUT', signal, body: JSON.stringify({ id, feedbackRevision, analysis, next, finish }),
  })
}

export async function listChatPracticeJournal(signal) {
  const { history } = await request('/api/journal', { signal })
  return history.filter(entry => entry.practiceId)
}

export async function startChatPracticeExploration(id, topic, signal) {
  const data = await request(`${practicePath}/explore`, {
    method: 'POST', signal, body: JSON.stringify({ id, topic }),
  })
  return data.practice
}

export async function selectChatPracticeCards(id, exploreId, selectedCardIds, signal) {
  const data = await request(`${practicePath}/explore`, {
    method: 'PUT', signal, body: JSON.stringify({ id, exploreId, selectedCardIds }),
  })
  return data.practice
}
