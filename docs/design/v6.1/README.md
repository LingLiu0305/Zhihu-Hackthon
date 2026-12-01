# 看山雪屋 V6.1｜A · UI/UX 开发交付

设计基线：**自然交流为核心，知识按需展开，记忆自愿留下**。六大模块为非线性入口；不恢复强制目标、出门/归巢、实践汇报、选卡或保存任务链。

[Figma 可编辑设计稿与核心原型](https://www.figma.com/design/kEs1R3JRNie6IL7BLMAiqy) · [42张参考图索引](reference/完整界面索引.html) · [完整页面/状态索引](spec/页面与状态索引.json)

## 实际完成进度（2026-12-01）

- 42张已确认静态参考图完整保留：19核心＋22分支＋V02。静态参考复用已有成果，未重新渲染；部分参考图尚未画麦克风，以最新公共输入组件为准。
- Figma已完成下表10张代表性可编辑低保真画板，以及V02录音状态；其余**31张**仍为静态开发参考。此前“其余32张”包含后来补建的V02，现单独扣除。
- 已建立颜色变量、文字样式及共享组件；气泡、输入、关闭、主次按钮等以实例复用。**完整21组件族的所有Variants/Properties未全部落地**，组件清单区分合同与已实现节点。
- 公共输入母组件3:31已加入24px麦克风图标、44×44点击区，当前6个实例（01/04/05/07/08/13）已继承，placeholder未改变。其他交流页后续复用；链接/普通表单/手账编辑框不加语音。
- 已连接代表性核心路径、麦克风入口与返回；未制作页面不以错误替代跳转冒充完成。08/18长文视口已分层，但Figma纵向滚动属性仍需手动补设。
- 原型不实现真实输入、AI、录音、转写、声检或持久化；尚未通过移动端实机验收。

| 编号 | 已完成可编辑低保真界面 | Figma |
|---|---|---|
| 01 | 雪屋首页 | [打开画板](https://www.figma.com/design/kEs1R3JRNie6IL7BLMAiqy?node-id=4-93) |
| 04 | 开始交流与文字输入 | [打开画板](https://www.figma.com/design/kEs1R3JRNie6IL7BLMAiqy?node-id=6-387) |
| 05 | 连续对话与角色回应 | [打开画板](https://www.figma.com/design/kEs1R3JRNie6IL7BLMAiqy?node-id=6-388) |
| 07 | 获得实质性知识回应 | [打开画板](https://www.figma.com/design/kEs1R3JRNie6IL7BLMAiqy?node-id=6-390) |
| 08 | 深入阅读与来源展开 | [打开画板](https://www.figma.com/design/kEs1R3JRNie6IL7BLMAiqy?node-id=6-391) |
| 09 | 知乎链接及内容导入 | [打开画板](https://www.figma.com/design/kEs1R3JRNie6IL7BLMAiqy?node-id=6-392) |
| 11 | 上次交流与话题续接 | [打开画板](https://www.figma.com/design/kEs1R3JRNie6IL7BLMAiqy?node-id=6-394) |
| 13 | 个人经历与知识对照 | [打开画板](https://www.figma.com/design/kEs1R3JRNie6IL7BLMAiqy?node-id=6-396) |
| 16 | 手账首页 | [打开画板](https://www.figma.com/design/kEs1R3JRNie6IL7BLMAiqy?node-id=6-399) |
| 18 | 单条记录详情与续聊 | [打开画板](https://www.figma.com/design/kEs1R3JRNie6IL7BLMAiqy?node-id=6-401) |
| V02 | 沉浸式录音与 Reaction（静态状态＋交互标注） | [打开画板](https://www.figma.com/design/kEs1R3JRNie6IL7BLMAiqy?node-id=6-425) |

语音流程：点击即录音；权限成功后开始采集；结束后转写回填，用户编辑后手动发送；取消保留原稿与上下文。权限/识别失败降级文字输入。Reaction沿用确认规格，阈值与动效参数为实机调优初始值，不代表实时语义理解。

## 按模块查看

- [01_雪屋空间_组合总览](reference/组合图片/01_雪屋空间_组合总览.jpg)
- [02_自然交流与语音_组合总览](reference/组合图片/02_自然交流与语音_组合总览.jpg)
- [03_雪窗_组合总览](reference/组合图片/03_雪窗_组合总览.jpg)
- [04_便签_组合总览](reference/组合图片/04_便签_组合总览.jpg)
- [05_双背包_组合总览](reference/组合图片/05_双背包_组合总览.jpg)
- [06_观察手账_组合总览](reference/组合图片/06_观察手账_组合总览.jpg)

## 开发资料入口

- B：[场景美术与物件规格](handoff/B_雪屋场景美术.md)；C：[角色素材与Reaction需求](handoff/C_刘看山角色美术.md)。素材锚点：[配置参考](figma/角色与场景锚点.json)。原始临时/正式美术不在本次提交中，当前可从Figma独立素材层查看；正式资源由B/C交付。
- D：[前端交付与验收](handoff/D_前端交付.md)；E：[AI/后端数据要求](handoff/E_AI后端交付.md)。API格式由D/E共同确认。
- [用户旅程与状态](spec/用户旅程与状态.md) · [交互关系](spec/产品交互关系_V6.1.mmd) · [全部画板映射](figma/全部画板与交互映射.csv)
- [Design Tokens JSON](design-system/tokens.json) · [CSS Tokens](design-system/tokens.css) · [组件与布局规范](design-system/规范与Figma绑定要求.md) · [组件清单与实际节点](figma/组件制作清单.json)
- [公共输入规格](spec/公共输入组件_V6.1.json) · [语音与Reaction最终规范](design-system/语音输入_Reaction规范.md) · [文字/热区/滚动参考数据](spec/原画板文字热区与滚动数据.json)

仅提交本目录的V6.1设计交付；不修改程序、正式美术或main。知乎展示内容为演示/来源未核验，不作为真实检索结果。HTML索引下载后用浏览器打开，GitHub中直接点击core/states及模块JPG即可查看。
