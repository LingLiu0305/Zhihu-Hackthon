// 拼装发给大模型的讨论背景：实践（item）与经验来源（source）各带自己的关键字段。
// 经验侧必须把「原文内容」也带进去，否则「带着这条经验继续聊」拿不到原文供模型参考。
export function discussionContext(item, source) {
  const practice = item && [
    item.title && '当前实践：' + item.title,
    item.action && '当前做法：' + item.action,
    item.records?.at(-1)?.text && '最近反馈：' + item.records.at(-1).text,
  ].filter(Boolean).join('\n')
  const sourceParts = [
    source?.title && '讨论来源：' + source.title,
    source?.summary && '经验摘要：' + source.summary,
    source?.content && '原文内容：' + source.content,
    source?.reason && '推荐理由：' + source.reason,
    source?.condition && '适用条件：' + source.condition,
    source?.author && '作者：' + source.author,
    source?.note && '摘要备注：' + source.note,
    source?.userExcerpt && '用户提供、未核验的片段：' + source.userExcerpt,
    source?.url && '原文链接：' + source.url,
  ].filter(Boolean).join('\n')
  return [practice, sourceParts].filter(Boolean).join('\n')
}
