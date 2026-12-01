# E｜AI/后端交付

最新V6.1：自然交流立即可用，检索按需，记忆自愿。闲聊、好奇讨论、困难求助均支持；不必生成行动计划，不以确认目标/实践反馈/选卡/接受建议/保存作为回复前提。仓库根目录API.md仅代表当前远端历史契约，不代表V6.1已实现。

## D/E共同确认的数据需求（逻辑字段，不是已发布API）

- Conversation：稳定conversationId、messageId、role、content、createdAt、上下文引用；支持续聊、草稿与阅读锚点由D保存，消息幂等和会话隔离由D/E对齐。
- Reply：核心回应、可选补充解释、可选知识片段/引用、可选建议；允许用户拒绝/改话题，拒绝后无需强迫生成下一步。
- Retrieval：requestId、conversationId、query、status(loading/ready/empty/failed/cancelled)、error及可重试标志；实际检索成功与AI一般推断严格区分。失败时可先继续对话，不编造知乎依据。
- KnowledgeCard：id/title/summary/condition/reason/sourceUrl/demo，沿用当前卡片可兼容字段；增加来源可核验状态、作者/来源标题与内容引用定位（有真实数据才展示），不虚构作者、点赞、链接。sourceUrl为空必须明确来源不可用；演示数据demo=true，不计入真实检索数量。
- WindowImport：链接或摘录、原始输入、解析状态、可选来源元信息、导入片段id；解析失败保留原文且可用摘录继续；不要求重复解释当前问题。
- Backpack：用户自述片段与知识片段分别引用原消息/卡片；任一侧可空；对照可直接交流，不要求选卡后才给帮助。
- NoteResume：最近主题、最后交流片段、conversationId、消息锚点；不存在显示空状态，读取失败仍允许新聊。
- Memory：id、用户选择的content、可选title、可选knowledgeRefs、可选experienceRefs、createdAt/updatedAt、来源会话引用。明确自愿留存，不要求goal/tried/next全有值。需列表、详情、修改、删除及撤销能力契约；并发修订策略及持久化/匿名会话隔离由D/E确认。
- Transcription：音频输入、requestId、状态、识别文本、错误与取消策略；不自动变成聊天消息，不做实时双向通话。支持格式、大小/时长上限、超时、识别服务及临时音频生命周期由D/E共同确认，UI不虚构固定值。

## 现状差异

只读检查main：有goal/explore/status/exchange/journal路由，根README声明知乎检索尚未接入、手账进程内存重启丢失；API.md仍要求确认双方任务后探索、接受/确认下一步后保存。当前不能据已有路由判断自然多轮对话、语音转写、手账编辑删除、来源校验或长期记忆已具备。
D/E先确认V6.1适配方案：已有服务能力可内部复用，但不得让旧任务模型成为用户必经流程；新端点名称和JSON格式共同确认，不由设计文档擅自冻结。错误返回保持可恢复，不把零结果当技术失败。


## 2026-12-01｜公共语音输入实际落地更新

Figma公共输入母组件3:31已加入麦克风；[V02代表性录音画板](https://www.figma.com/design/kEs1R3JRNie6IL7BLMAiqy?node-id=6-425)及原型仅演示状态，不表示真实识别已接入。完整前端约束见D交付同日更新。

转写是独立请求，不生成聊天消息、不触发知识检索，也不自动保存手账。结果与requestId/conversationId/draftRevision关联，由D检查当前上下文后回填；用户编辑并明确发送后才进入正常对话。取消或离开后的迟到结果须丢弃，重复回调需幂等。失败与空结果返回可恢复状态，不清空原稿、不伪造识别文字。

音频格式、大小/时长上限、超时、服务与临时文件生命周期仍由D/E确认，不在设计中虚构服务能力。Reaction由前端声音活动及停顿驱动，完整复用已确认规范，不需实时语义推理或双向音频接口；Reaction不等于识别、理解或保存成功。实机权限、网络中断、取消、迟到回调与减少动态效果仍待联调验收。
