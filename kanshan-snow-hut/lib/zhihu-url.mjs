export function normalizeZhihuAnswerUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return null
  try {
    const url = new URL(value.trim())
    const validPath = /^\/question\/\d+\/answer\/\d+\/?$/.test(url.pathname)
      || /^\/answer\/\d+\/?$/.test(url.pathname)
    if (url.protocol !== 'https:' || url.hostname !== 'www.zhihu.com' || !validPath) return false
    return `${url.origin}${url.pathname.replace(/\/$/, '')}`
  } catch {
    return false
  }
}
