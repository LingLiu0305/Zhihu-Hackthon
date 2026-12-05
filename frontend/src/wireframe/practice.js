export const emptyNotebook = { practices: [], drafts: {}, questions: [], seen: [], hidden: [] }

export const statuses = { ready: '未开始', active: '进行中', paused: '已搁置', ended: '已结束' }

export function createPractice(draft, id) {
  return { ...draft, id, status: 'ready', records: [], versions: [], recordDraft: '', privateDraft: '', privateNote: '' }
}

export function finishPractice(practice, review) {
  if (practice.review || !review.attempted || !review.result || !review.next || !review.summary.trim()) return practice
  return { ...practice, status: 'ended', review: { ...review }, sharing: 'private' }
}

export function publicPost(practice, includePrivate = false) {
  return [
    practice.title,
    '实践方法：' + practice.action,
    '实践回顾：' + practice.review.summary,
    '下一步：' + practice.review.next,
    practice.source?.url && '参考来源：' + practice.source.url,
    includePrivate && practice.privateNote && '个人感想：' + practice.privateNote,
  ].filter(Boolean).join('\n\n')
}
