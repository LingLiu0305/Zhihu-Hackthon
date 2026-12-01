# V6.1 Design System 制作合同

基础数值唯一来源 tokens.json / tokens.css；本文件补充绑定与实现规则，不修改已确认视觉方向。以下为待制作合同，不表示 Figma 已有变量或组件。

## 字体与中文阅读

PingFang SC，回退 Noto Sans SC / system-ui / sans-serif。Display 28/500/38；H1 24/500/34；H2 20/500/28；H3 18/500/26；Body 16/400/26；BodySmall 14/400/22；Button 14/500/20；Label 13/500/20；Caption 12/400/18。字间距0，段间距12。中文使用自然换行，句末标点不落行首；不手工拆完整句子，不缩字塞屏。中英文数字沿同一基线，URL可断行；仅单行功能标签允许明确截断，正文不可隐式省略。

## 布局与层级

390×844逻辑基准，4px单位；左右20，组件gap12/16，模块24/32，padding16/20；点击至少44×44，邻近热区至少8。输入基础56，多行上限160，其后内部滚动。底部安全区取 env(safe-area-inset-bottom)，静态例34。状态栏示例不作为H5额外叠加的真实系统栏。
层序：环境z0，独立物件z10，角色z20，对话和内容z30，公共输入/录音控制z40，菜单/确认反馈z50。录音隐藏其他功能入口，环境保持清晰。角色与气泡构成主体；内容阅读允许局部聚焦与阅读面板，不强制叠在全景上。
长内容使用纵向Auto Layout和滚动容器；固定输入上方预留其实际高度+16，标题下留16；键盘展开以visualViewport可见区计算，输入紧贴键盘上方并保留8间隔，内容区缩短可滚动，当前焦点和最后输入行可见。用户已向上阅读时不强制滚回底部。
320–430 CSS px：功能内容宽=W-40；字体保持原尺寸，不整体缩放。场景艺术容器按cover裁切，UI层独立；物件使用归一化锚点、角色按脚底锚点定位，宽屏最大内容宽430并居中，横屏优先内容滚动而非压缩字。

## 颜色与组件

文本#292929，次级#666666，辅助#767676，暖白#FFFDF8，白#FFFFFF，描边#343434，知识#E3EDF2，个人经历#F1E8D8，雪夜#354D76。辅助色有语义，不随机着色。普通文本对比目标4.5:1，操作图标/边界3:1。#767676在暖白上约4.47:1，不用于暖白小字，改用#666666；白底可用。成功/错误不只依赖颜色，用图标+直白文案。
气泡radius16/padding16/stroke1/Body；知识卡radius8/padding20/H3标题/Body正文；纸片radius4。按钮44高、paddingX20、胶囊，主深色实心、次暖白细描边、文字按钮不增加底色；disabled保留可读文字且不可点；focus外环2、offset4；按压100ms不改变占位；局部聚焦220ms；减少动态效果直接终态。图标16/20/24，线宽1.5。阴影为黑12%、blur5、y3，不依赖阴影承担边界。

## Variables / Styles / Components

Collections：Primitives、Semantic、Layout；默认单一Light模式，不虚构暗色模式。颜色原始值→语义alias；为变量绑定Web代码名。文本色仅TEXT_FILL，表面FRAME_FILL/SHAPE_FILL，描边STROKE_COLOR，间距GAP，圆角CORNER_RADIUS，描边宽STROKE_FLOAT。字号、行高、字重通过九级Text Styles统一；阴影Effect Style统一。
21个组件族见 figma/组件制作清单.json。依赖顺序：图标→按钮/标签→输入与气泡→卡片/反馈→物件/手账→角色/Reaction→场景组合。Main Components在02组件库，页面仅放Instances；文字用TEXT属性，显隐用BOOLEAN，素材用INSTANCE_SWAP，状态用Variants，避免逐页独立复制。内容型组件Auto Layout；场景绝对定位仅限艺术层和锚定气泡，不用于长文排版。
