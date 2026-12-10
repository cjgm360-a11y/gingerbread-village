# 姜饼村 · Gingerbread Village

一个圣诞雪夜里的姜饼村：月亮、雪地、四栋小屋和一棵大圣诞树，点一下就开始接糖果。

Built with **Factory Workstreams** for *12 Days of Guildmas* (Stop O) — several agents planned and built the scene in parallel, then integrated it into one seamless scene.

## 打开方式 / Run it

用浏览器直接打开 `index.html` 即可：不用安装依赖、不用构建、不用联网。

Open `index.html` in any browser. No build step, no dependencies, works offline.

## 玩法 / How to play

- **点击画面开始**：驾着雪橇接住掉落的糖果与礼物，点亮小镇。
- **移动鼠标 / 手指**控制雪橇，也可以用 **← →** 或 **A / D**。
- 有得分和三颗心，结束后可以点 **再玩一次**（或按空格 / 回车）。

## 构建过程 / How it was built

在 **Factory Workstreams** 中创建了名为 `gingerbread village` 的 workstream，由 orchestrator 拆任务、agent 实现，orchestrator 与 agents 均使用 **Opus 5.5**：

- **TASK-1**：搭建圣诞姜饼村场景——画面、动效与初版互动；
- **TASK-2**：把互动升级为场景内的小游戏"驾雪橇接糖果与礼物"，分数逐档点亮小屋，最终触发圣诞树亮灯与极光。

过程截图如下（本机路径与机器名已打码）：

**Workstream 任务列表与 orchestrator 对话**

![Workstream 任务与对话](evidence/workstream-tasks.png)

**运行设置：本机运行，orchestrator 与 agents 均为 Opus 5.5**

![模型与运行设置](evidence/workstream-models.png)

**TASK-2：从"点亮小屋"迭代为接糖果小游戏**

![玩法迭代对话](evidence/workstream-game-task.png)

## 文件 / Files

- `index.html`：页面结构
- `style.css`：界面样式
- `village.js`：Canvas 场景、动画与游戏逻辑
