const cleanInline = text => text.replace(/\*\*([^*]+)\*\*/g, '$1').trim()
const planHeading = /(?:计划|安排|复习模板|怎么推进|执行步骤|时间表)/
const listItem = /^(?:\d+[.、]|[-–—•])\s*(.+)$/

function parseLegacyPlan(content) {
  const blocks = content.split(/\r?\n\s*\r?\n/)
  const sections = []
  let start = -1
  let timing = ''
  for (let index = 0; index < blocks.length; index++) {
    const [heading, ...lines] = blocks[index].split(/\r?\n/).map(line => line.trim())
    const match = heading.match(/^(?:#{1,4}\s+(.+)|\*\*(.+)\*\*)$/)
    const headingText = match?.[1] ?? match?.[2] ?? ''
    const items = lines.map(line => line.match(listItem)?.[1])
    if (!planHeading.test(headingText) || items.length < 2 || items.some(item => !item)) {
      if (start !== -1) break
      continue
    }
    if (start === -1) start = index
    const headingTiming = headingText.match(/[（(]([^）)]*(?:分钟|小时|天|周|月)[^）)]*)[）)]/)
    if (!timing && headingTiming) timing = headingTiming[1].trim()
    const title = headingTiming ? headingText.replace(headingTiming[0], '').trim() : headingText
    const steps = items.map(item => {
      const text = cleanInline(item)
      const parts = text.match(/^([^：:]{1,32})[：:]\s*(.+)$/)
      return parts ? { label: parts[1], detail: parts[2] } : { label: '', detail: text }
    })
    sections.push({ title, steps })
    if (sections.length === 3) break
  }
  if (start === -1) return null

  const before = blocks.slice(0, start).join('\n\n')
  const after = blocks.slice(start + sections.length).join('\n\n')
  const followUp = after && !after.includes('\n') && /[？?]/.test(after) ? after : ''
  const title = sections.some(section => /复习|考前/.test(section.title)) ? '复习计划' : '行动计划'
  return {
    content: cleanInline([before, followUp ? '' : after].filter(Boolean).join('\n\n')),
    plan: { title, timing, sections, followUp: cleanInline(followUp) },
  }
}

export function normalizeConversationPlan(message) {
  if (message.role !== 'assistant' || typeof message.content !== 'string') return message
  const { plan } = message
  if (plan && typeof plan.title === 'string' && typeof plan.timing === 'string'
    && typeof plan.followUp === 'string' && Array.isArray(plan.sections) && plan.sections.length
    && plan.sections.every(section => typeof section?.title === 'string'
      && Array.isArray(section.steps) && section.steps.length
      && section.steps.every(step => typeof step?.label === 'string' && typeof step.detail === 'string'))) {
    return { ...message, content: cleanInline(message.content) }
  }
  if (message.harnessAction) return plan ? { ...message, plan: undefined } : message
  const legacy = parseLegacyPlan(message.content)
  return legacy ? { ...message, ...legacy } : plan ? { ...message, plan: undefined } : message
}
