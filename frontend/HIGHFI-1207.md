# 1207 高保真接入映射与验收（2026-12-08）

## 工作基线与运行边界

- 最新远端 main 已通过 Git fetch 及 GitHub 分支读取核对：`657719878a65b90c8c246c650e5760c05373f84d`。
- 原工作目录 `C:\Users\lenovo\Documents\Zhihu-Hackathon-1205` 停留在 `af8da67`；其源码、附件、未跟踪文件、配置和数据库未覆盖或重置。
- 本轮实际目录：`C:\Users\lenovo\.codex\worktrees\1207-highfi\Zhihu-Hackthon`。
- 本轮分支：`codex/1207-highfi`，HEAD 仍为上述 main；修改未提交、未推送、未合并。
- 前端：<http://127.0.0.1:5177/>。5177 原先未监听，现由本轮 worktree 的 Vite 提供；5174 未操作。
- 后端：本轮 worktree 的最新 main，8787 原先空闲。使用现有被忽略配置启动，未打印或改写凭据。因 Turbopack 不接受目录外的依赖链接，使用原脚本的 `--webpack` 参数运行，未修改后端代码。
- 后端运行库：`kanshan-snow-hut/data/highfi-1207-validation.sqlite`，是独立验收库。旧聊天和旧记录不会自动出现在这里；原库完整保留。原浏览器中的旧会话 ID 因匿名会话/库不同可能返回不可恢复，必须由用户选择新聊，不能清空草稿绕过。
- 本轮预览的 conversation 和 practices 使用真实接口；真实模型返回 429 后已停止后续模型请求。其他检索能力未通过模拟回退。

## 实现选择

main 中同时存在 `hig/` 的界面实现与 `wireframe/` 的真实能力实现。前者的实践状态使用本地 notebook，后者保存了 Harness、revision 实践、独立 Agent 反馈/复盘、私人手帐和已验证的 requestId 恢复。本轮复用后者作为运行入口（现有 `ClassicApp.jsx`，名称为历史命名），将 1207 结构和公共视觉接到其真实组件上，不另起应用、不复制第二套请求状态。

设计唯一来源为 Figma [305:15793](https://www.figma.com/design/RNK2xNH6IdKAARzEFW17tX/?node-id=305-15793)，优先使用 [388:11729](https://www.figma.com/design/RNK2xNH6IdKAARzEFW17tX/?node-id=388-11729)「新一轮迭代」对应布局。已读取各组节点结构，以及首页、聊天四态/长回复、计划、双背包、实践、筛选、调整、复盘、手帐、分享和公共组件的设计上下文/截图。未修改 Figma。

## 页面映射

网页使用现有 React 页面栈，不为设计编号新增独立 URL 路由。以下名称是组件内部页面名。

| 网页入口/页面状态 | Figma 节点 | 原差异与本轮修改 | 尚缺素材/能力或验收范围 |
| --- | --- | --- | --- |
| 首页 `home` | [305:15795](https://www.figma.com/design/RNK2xNH6IdKAARzEFW17tX/?node-id=305-15795) / [305:15794](https://www.figma.com/design/RNK2xNH6IdKAARzEFW17tX/?node-id=305-15794) | 保留分层雪屋、正式站姿和统一缩放；换原生入口标签；雪窗保持静态；正常地址隐藏开发入口 | 站姿优先于示意角色；未改角色造型和固定锚点 |
| 便签 `notice` | [404:17733](https://www.figma.com/design/RNK2xNH6IdKAARzEFW17tX/?node-id=404-17733)、[404:17753](https://www.figma.com/design/RNK2xNH6IdKAARzEFW17tX/?node-id=404-17753)、[404:17775](https://www.figma.com/design/RNK2xNH6IdKAARzEFW17tX/?node-id=404-17775) | 去旧纸张上的重复底板，原生状态标题/说明与等比地图；去掉空卡；真实数量只取 status.cardsFound，缺失不推断为零 | 浏览器核对在家态；本轮未启动新采风来验收全部归来状态 |
| 普通聊天 `chat` 开场 | [388:11730](https://www.figma.com/design/RNK2xNH6IdKAARzEFW17tX/?node-id=388-11730) | 独立场景渐变、站姿欢迎、公共胶囊输入；顶部直接历史/新对话；无假系统栏 | 文案为开场提示，回复仍来自服务端 |
| 搜索/思考、回复及长消息 | [388:11781](https://www.figma.com/design/RNK2xNH6IdKAARzEFW17tX/?node-id=388-11781)、[388:11832](https://www.figma.com/design/RNK2xNH6IdKAARzEFW17tX/?node-id=388-11832)、[388:11883](https://www.figma.com/design/RNK2xNH6IdKAARzEFW17tX/?node-id=388-11883)、[397:1901](https://www.figma.com/design/RNK2xNH6IdKAARzEFW17tX/?node-id=397-1901) | 流式文本保留；原生气泡、角色标签、长回复自然滚动；无随机情绪或假进度；保存草稿/阅读位置 | 当前真实接口429；完整真实回复与刷新未重新验收通过，长消息用明确标记夹具检查 |
| 聊天计划卡/确认 `agent-start` | [305:16132](https://www.figma.com/design/RNK2xNH6IdKAARzEFW17tX/?node-id=305-16132) / [305:16123](https://www.figma.com/design/RNK2xNH6IdKAARzEFW17tX/?node-id=305-16123) | 保留动态 plan、版本确认及 Harness；公共卡片/按钮/输入统一；无设计稿示例写死 | 计划字段沿用实际 schema；不补造缺失周期/目标字段；完整 Agent 模型链未重新跑通 |
| 知乎轻引用、草案 `zhihu/source/plan/experience` | [305:16582](https://www.figma.com/design/RNK2xNH6IdKAARzEFW17tX/?node-id=305-16582)、[305:16584](https://www.figma.com/design/RNK2xNH6IdKAARzEFW17tX/?node-id=305-16584)、[305:16586](https://www.figma.com/design/RNK2xNH6IdKAARzEFW17tX/?node-id=305-16586)、[305:16588](https://www.figma.com/design/RNK2xNH6IdKAARzEFW17tX/?node-id=305-16588) | 编辑草案分为目标/周期/频率卡与行动卡；引用及来源字段保留，长中文随容器宽度换行 | 知乎内容演示入口仍明确演示；未重新采集知乎内容；不把引用摘要当全文 |
| B00 `bags` | [403:1681](https://www.figma.com/design/RNK2xNH6IdKAARzEFW17tX/?node-id=403-1681)，[305:16954](https://www.figma.com/design/RNK2xNH6IdKAARzEFW17tX/?node-id=305-16954) | 两张整卡入口、独立背包资源、原生文字；去掉重复“打开”色块；下级不再重复双背包切换 Tab | 沿用已交付第二款背包，外观与 Figma 的重复背包示例有意不同 |
| 我的问题 `bag/我的问题` | [305:16948](https://www.figma.com/design/RNK2xNH6IdKAARzEFW17tX/?node-id=305-16948)、[305:16956](https://www.figma.com/design/RNK2xNH6IdKAARzEFW17tX/?node-id=305-16956)、[305:16958](https://www.figma.com/design/RNK2xNH6IdKAARzEFW17tX/?node-id=305-16958) | 保留问题/实践 Tab；原生列表、空状态、筛选浮层和归档恢复；筛选/滚动不丢 | 当前这条旧问题整理链仍本地保存；筛选覆盖实际存在的已确认/已归档/全部，不伪造“待整理”记录 |
| 看山背包/经验 `bag/看山的背包/experience` | [403:1700](https://www.figma.com/design/RNK2xNH6IdKAARzEFW17tX/?node-id=403-1700)、[404:17635](https://www.figma.com/design/RNK2xNH6IdKAARzEFW17tX/?node-id=404-17635)、[403:1730](https://www.figma.com/design/RNK2xNH6IdKAARzEFW17tX/?node-id=403-1730)、[405:1642](https://www.figma.com/design/RNK2xNH6IdKAARzEFW17tX/?node-id=405-1642)、[405:1711](https://www.figma.com/design/RNK2xNH6IdKAARzEFW17tX/?node-id=405-1711) | 共用列表、标签、按钮、空/错误状态；保留全文、demo、cardMode、适用条件、推荐理由和原文；详情才已读 | 未做真实采风任务的完整验收；未接入能力不因设计稿出现而新增接口 |
| 实践列表/筛选 `bag/我的实践` | [305:17922](https://www.figma.com/design/RNK2xNH6IdKAARzEFW17tX/?node-id=305-17922)、[305:17947](https://www.figma.com/design/RNK2xNH6IdKAARzEFW17tX/?node-id=305-17947)、[316:11865](https://www.figma.com/design/RNK2xNH6IdKAARzEFW17tX/?node-id=316-11865) | 全部实践标题+筛选按钮；多选原生浮层；重置/确认等宽；搁置仍归进行中；真实空状态 | 后端 revision 保存及冲突/重试路径保留 |
| 普通进行中/采用调整详情 `practice` | [398:1575](https://www.figma.com/design/RNK2xNH6IdKAARzEFW17tX/?node-id=398-1575)、[305:17924](https://www.figma.com/design/RNK2xNH6IdKAARzEFW17tX/?node-id=305-17924)、[305:19071](https://www.figma.com/design/RNK2xNH6IdKAARzEFW17tX/?node-id=305-19071) | 目标/行动/周期/频率与最新反馈分区，完整时间线可展开；顶部直接复盘+暂停；固定底部反馈/聊天 | 不编造调整标记，版本/内容来自实际实践 |
| Agent 关联详情 `agent-practice` | 同上 | 复用相同顶部导航操作；保留独立 Agent 反馈/复盘与参考卡；新增底部入口通向已有反馈和聊天；状态同步按 ID 隔离 | Agent 外观/状态用明确标记夹具检查；未把夹具当真实持久化验收 |
| 搁置/恢复/结束 | [305:17934](https://www.figma.com/design/RNK2xNH6IdKAARzEFW17tX/?node-id=305-17934)、[305:17936](https://www.figma.com/design/RNK2xNH6IdKAARzEFW17tX/?node-id=305-17936)、[305:17938](https://www.figma.com/design/RNK2xNH6IdKAARzEFW17tX/?node-id=305-17938) | 原生暂停确认，取消不改状态；恢复走原 revision 更新；搁置顶部显示播放图标；已结束不显示暂停/再次结束 | 普通实践真接口通过；Agent 夹具验证同步。没有取消已有检索 |
| 反馈/时间线/方案历史 | [305:17926](https://www.figma.com/design/RNK2xNH6IdKAARzEFW17tX/?node-id=305-17926)、[305:17928](https://www.figma.com/design/RNK2xNH6IdKAARzEFW17tX/?node-id=305-17928)、[305:17930](https://www.figma.com/design/RNK2xNH6IdKAARzEFW17tX/?node-id=305-17930)、[305:17932](https://www.figma.com/design/RNK2xNH6IdKAARzEFW17tX/?node-id=305-17932)、[305:17940](https://www.figma.com/design/RNK2xNH6IdKAARzEFW17tX/?node-id=305-17940) | 正文滚动与底部操作分离；反馈等待回执、原文/版本/草稿保留；统一未保存退出原生浮层 | 普通反馈保存/刷新通过；未模拟失败写入用户原记录 |
| 追踪/调整 `follow/adjust` | [305:19056](https://www.figma.com/design/RNK2xNH6IdKAARzEFW17tX/?node-id=305-19056)、[305:19067](https://www.figma.com/design/RNK2xNH6IdKAARzEFW17tX/?node-id=305-19067)、[305:19069](https://www.figma.com/design/RNK2xNH6IdKAARzEFW17tX/?node-id=305-19069) | 沿用真实上下文，统一旧做法、新做法、调整原因的表单/按钮；确认后才追加版本 | 不根据固定计时伪造模型理解；本轮未重新调用调整模型 |
| 轻量复盘 `review` / Agent 准备复盘 | [305:19401](https://www.figma.com/design/RNK2xNH6IdKAARzEFW17tX/?node-id=305-19401)、[305:19403](https://www.figma.com/design/RNK2xNH6IdKAARzEFW17tX/?node-id=305-19403)、[305:19405](https://www.figma.com/design/RNK2xNH6IdKAARzEFW17tX/?node-id=305-19405)、[305:19407](https://www.figma.com/design/RNK2xNH6IdKAARzEFW17tX/?node-id=305-19407) | 普通实践复用原生三组选项与可编辑总结，最终提交才通过 revision 保存结束；Agent 保留原模型复盘流程；返回不结束 | 普通真实结束通过。Agent 不是手填总结冒充模型；其生成与最终云手帐链因限流未重新验收 |
| 手帐列表 `journal` | [305:19667](https://www.figma.com/design/RNK2xNH6IdKAARzEFW17tX/?node-id=305-19667)、[316:11896](https://www.figma.com/design/RNK2xNH6IdKAARzEFW17tX/?node-id=316-11896) | 双列真实封面；整卡可点；私人/日期/来源原生文字；空状态不填假记录；旧观察手帐降级文字入口 | 私人服务端手帐与旧本地手帐明确分开 |
| 手帐详情 `entry/agent-entry` | [305:19669](https://www.figma.com/design/RNK2xNH6IdKAARzEFW17tX/?node-id=305-19669) | 白底原生正文/总结卡、可编辑私人感想、本地保存提示；更多导航对齐；底部操作移出正文 | 继续使用简约封面；Agent 私人手帐沿用现有服务端接口，旧版个人感想仍本地，不自动上传 |
| 分享 `share` | [305:19811](https://www.figma.com/design/RNK2xNH6IdKAARzEFW17tX/?node-id=305-19811)、[305:19813](https://www.figma.com/design/RNK2xNH6IdKAARzEFW17tX/?node-id=305-19813)、[305:19832](https://www.figma.com/design/RNK2xNH6IdKAARzEFW17tX/?node-id=305-19832) | 轻量雪窗预览、可编辑标题/正文、私人内容选择独立；正式发布禁用；复制仍明确演示，不触发纸飞机 | 无可信发布接口；匿名发布、发布成功/已公开不能按 Figma 假启用 |
| 公共组件、空/加载/失败/确认层 | [323:11890](https://www.figma.com/design/RNK2xNH6IdKAARzEFW17tX/?node-id=323-11890)、[316:11834](https://www.figma.com/design/RNK2xNH6IdKAARzEFW17tX/?node-id=316-11834)、[420:11905](https://www.figma.com/design/RNK2xNH6IdKAARzEFW17tX/?node-id=420-11905) | #1768DF、白/浅灰、24px正文边距、16px卡片、48px/14px按钮、24px线性图标与44px热区；原生 dialog、Tab循环/Escape/焦点返回；技术状态保留 | 语音仅使用现有 Web Speech API，未做真实录音/识别验收，不支持时没有假录音 |

## 资源清单

未增加整页参考图、临时 Figma URL、ZIP、生成脚本或新依赖。复用：

- `src/highfiAssets.js` → `public/assets/highfi-1206/`：独立场景、雪窗、便签、背包、手帐、地图。文件名历史日期不代表本轮使用旧布局；本轮以最新节点结构核对。
- `src/coreAssets.js` / `coreAssets.json` → `public/assets/core-1206/`：正式待机、出门/归来、第二款背包、定位标记、简约封面/内页。
- `src/animationAssets.js` / `wireframe/AnimationPreview.jsx` → 原透明单次动画副本。仍按可视高度及脚底锚点统一放置，减少动态时静态。
- `public/assets/wireframe/home.svg`、`back.svg`：已有线性导航。
- `PracticeNavigationActions.jsx` 和聊天导航 SVG：原生可访问线性图标，非位图截图。

当前不缺阻塞已有页面使用的场景资源；“空手帐”的专用插画与个别稿中装饰没有独立正式资源，保留原生空状态，不生成替代美术。站姿与原动画优先保留；不退回稿中的示意坐姿。

## 本轮修改文件

- `src/main.jsx`：复用现有真实功能入口。
- `src/styles/highfi-1207.css`：集中公共视觉、各布局容器及响应式；旧 tokens 继续复用，不安装 Tailwind。
- `src/wireframe/ui.jsx`：公共空状态/输入、真实语音能力及原生浮层。
- `src/wireframe/SnowhouseScene.jsx`：场景标签原生化，雪窗无点击。
- `src/wireframe/Snowhouse.jsx`：页面/导航/正文/底部操作、历史入口、普通/Agent 路径及手帐结构。
- `src/wireframe/PracticePages.jsx`：计划、实践、筛选、复盘、分享的真实 React 结构。
- `src/components/PracticeNavigationActions.jsx`、`ConversationHistory.jsx`、`PracticeCompanion.jsx`、`ChatPractice.jsx`：复用操作组件、真实历史抽屉和 Agent 状态同步。
- `src/state/useConversation.js`：历史切换不会把上一会话的失败请求/草稿带进其他会话。
- `src/wireframe/practiceExploration.js`：缺失检索数量不能宣称零结果。
- 测试：`tests/highfi-navigation.test.mjs`、`tests/conversation-recovery.test.mjs`、`tests/practice-exploration.test.mjs`。

## 实际验证

隔离浏览器上下文运行本机已有 Playwright + Edge，没有安装或改项目依赖。真实写入全部进入独立验收库/匿名 Cookie，未发送原浏览器的“验收保留草稿，不发送”。

已通过：

- 8787直连与5177代理的 health、conversation GET 均HTTP200、ok:true、JSON结构正确。
- 实践创建未开始 → 浏览器开始 → 暂停取消/确认 → 恢复 → 保存反馈 → 刷新读取；两项实践记录隔离。
- 点击复盘仅进入，未结束；普通实践最终确认后服务端状态ended；手帐本地生成与结束状态分离。
- 私人感想未默认进入公开正文；正式发布禁用，无假发布/纸飞机。
- 正常首页无开发控制；雪窗非按钮；B00、问题筛选、实践多选筛选正常。
- 原生浮层正反Tab、Escape、焦点返回、背景程序聚焦被阻止。
- 长回复/长计划无横向越界，阅读位置关闭重开保留；Agent 顶部双入口、底部反馈/聊天和暂停状态同步通过明确标记的布局夹具。
- 桌面、390×844、320×500截图与滚动检查；短屏输入及浮层操作可达。
- 单次问候后回静态且角色热区不跳；390/320/桌面图片自然比例与实际显示比例一致；减少动态静态可用。
- 最终 `npm.cmd run build` 通过；`npm.cmd test` 68/68通过（含新增5项针对性回归）；`git diff --check` 退出码0。浏览器脚本/截图/临时数据保存在仓库外。

未标为通过：

- 真实聊天请求已看到流式正文，但最终验证收到HTTP429。本轮完整真实回复、刷新恢复及新的原requestId重试链停止，不将预览流片段当作完成回执。恢复与幂等逻辑单元回归仍通过。
- Agent 模型复盘 → 真实私人手帐最终写入，本轮未再调用模型；Agent布局夹具不能替代该接口验收。
- 新采风的全部便签状态、实际知乎原文失败/归来未读场景，本轮未重新发任务。
- 真机软键盘、中文输入法组合、麦克风授权及真实识别、系统通知、正式发布未做或无接口。
- 未宣称全部 Figma 变体逐像素一致；没有把所有设计编号做成独立路由。待确认业务或服务端缺项保留现有能力与明确限制。

## 复看截图

截图在仓库外：
`C:\Users\lenovo\.codex\visualizations\2026\11\30\01a22d36-a35b-7ac1-aa04-4b6fbada2bb3\1207-validation\`

主要文件：home-static-final-390.jpg、home-desktop.jpg、b00-390.jpg、notice-home-390.jpg、practice-active-390.jpg、practice-paused-390.jpg、pause-confirm-320.jpg、review-390.jpg、journal-list-390.jpg、journal-detail-390.jpg、share-preview-320.jpg。

带 `fixture` 的聊天、计划及Agent截图是明确标识的布局夹具，不能当作模型结果或真实接口验收。`chat-response-390.jpg` 为本轮真实429失败状态。

对照截图另有 figma-home.png、figma-practice.png、figma-chat-long.png（均为仓库外验收参考，不进入public）。最终手帐更多入口焦点返回及320×500公开正文实际编辑也已通过。
