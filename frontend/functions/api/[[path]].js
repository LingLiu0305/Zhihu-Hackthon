// Cloudflare Pages Functions：把 /api/* 反向代理到后端（Tunnel 或云服务器公网地址）。
// 本地开发用 vite.config.js 的 proxy 直连 localhost:8787；线上部署时由本函数接管 /api/*。
export async function onRequest(context) {
  const { request, params, env } = context
  const backendBase = (env.BACKEND_URL || '').trim().replace(/\/+$/, '')

  if (!backendBase) {
    return new Response(
      JSON.stringify({ error: 'Missing BACKEND_URL environment variable' }),
      { status: 500, headers: { 'Content-Type': 'application/json' } },
    )
  }

  const subPath = (params.path || []).join('/')
  const incomingUrl = new URL(request.url)
  const targetUrl = `${backendBase}/api/${subPath}${incomingUrl.search}`

  // 转发方法、请求头与请求体（GET/HEAD 不带 body）。
  const headers = new Headers(request.headers)
  headers.delete('host') // 目标主机由 backendBase 决定，避免 Host 头串味

  const init = {
    method: request.method,
    headers,
    redirect: 'follow',
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    init.body = request.body
  }

  try {
    const upstream = await fetch(new Request(targetUrl, init))
    const respHeaders = new Headers(upstream.headers)
    // 允许前端页面跨域读取（正常情况下 Pages 与后端非同源时必需）。
    respHeaders.set('Access-Control-Allow-Origin', '*')
    respHeaders.set('Access-Control-Allow-Headers', 'Content-Type, Authorization')
    respHeaders.set('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS')
    return new Response(upstream.body, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers: respHeaders,
    })
  } catch (err) {
    return new Response(
      JSON.stringify({ error: 'Backend unreachable', detail: String(err && err.message || err) }),
      { status: 502, headers: { 'Content-Type': 'application/json' } },
    )
  }
}
