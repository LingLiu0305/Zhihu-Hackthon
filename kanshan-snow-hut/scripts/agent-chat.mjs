import { randomUUID } from 'node:crypto'
import { createInterface } from 'node:readline'
import { stdin, stdout } from 'node:process'

const base = process.argv[2] || 'http://127.0.0.1:8787'
let cookie
let conversationId

async function api(path, options = {}) {
  const response = await fetch(new URL(path, base), {
    ...options,
    redirect: 'error',
    signal: AbortSignal.timeout(35_000),
    headers: {
      ...(cookie ? { cookie } : {}),
      'Content-Type': 'application/json',
      'X-Kanshan-Agent-Debug': '1',
    },
  })
  const session = response.headers.get('set-cookie')?.match(/^kanshan_session=[^;]+/)
  if (session) cookie = session[0]
  const reply = await response.json()
  if (!response.ok || !reply.ok) throw new Error(`HTTP ${response.status} ${reply.error?.code ?? ''} ${reply.error?.message ?? ''}`)
  return reply.data
}

await api('/api/conversation')
const input = createInterface({ input: stdin, output: stdout, terminal: Boolean(stdin.isTTY) })
console.log('输入文字开始对话。/new 同一用户开启新对话，/history 查看历史，/memories 查看记忆，/clear 清除记忆，/exit 退出。')
input.setPrompt('你 > ')
if (stdin.isTTY && !input.closed) input.prompt()
for await (const line of input) {
  const content = line.trim()
  if (content === '/exit') break
  try {
    if (content === '/new') conversationId = undefined
    else if (content === '/history') {
      console.log(await api(`/api/conversation${conversationId ? `?id=${encodeURIComponent(conversationId)}` : ''}`))
    } else if (content === '/memories') console.log(await api('/api/conversation/memory'))
    else if (content === '/clear') console.log(await api('/api/conversation/memory', { method: 'DELETE' }))
    else if (content) {
      const data = await api('/api/conversation', {
        method: 'POST',
        body: JSON.stringify({ requestId: randomUUID(), content, conversationId }),
      })
      conversationId = data.conversationId
      console.log(`看山 > ${data.assistantMessage.content}`)
      console.log(JSON.stringify({ conversationId, plan: data.assistantMessage.plan, sources: data.assistantMessage.sources, debug: data.debug }, null, 2))
    }
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
  if (stdin.isTTY && !input.closed) input.prompt()
}
input.close()
