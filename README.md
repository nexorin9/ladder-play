# 阶梯弈 — 抗菌药物分级管理阶梯用药推演游戏

## 项目简介

**阶梯弈（Ladder Play）** 是一款基于抗菌药物三级分级管理制度的严肃游戏，将临床抗菌药物合理使用决策抽象为阶梯棋盘推演。

游戏面向医院药师、临床医生、规培生及医学院学生，通过回合制病例推演，帮助玩家掌握：

- 抗菌药物三级分类（非限制使用级、限制使用级、特殊使用级）
- 不同职称医师的处方权限范围
- 抗菌药物合理选择（抗菌谱覆盖、联用合理性）
- 越级使用规则与紧急抢救用药规范
- 降阶梯治疗策略

> **设计背景**：抗菌药物分级管理是《抗菌药物临床应用管理办法》（卫生部令第84号）的核心制度。阶梯弈将这一制度转化为可交互的决策推演工具，帮助临床工作者在安全环境中反复练习用药决策。

## 功能一览

- 🎮 **CLI 交互模式** — 终端内回合制答题，带彩色输出和即时反馈
- 🌐 **Web 前端应用** — React 阶梯棋盘可视化交互
- ⚙️ **REST API 服务** — 后端规则引擎 API，支持集成到其他系统
- 📊 **玩家画像系统** — 自动分析用药风格（保守型/精准型/激进型等）
- 📈 **排行榜与统计** — 个人/科室级别统计对比
- 📝 **游戏报告导出** — JSON/CSV 格式复盘数据
- 🤖 **LLM 辅助病例生成**（可选）— AI 生成多样化训练场景

## 截图

> TODO: 添加截图
>
> - CLI 游戏界面
> - Web 端阶梯棋盘
> - 反馈与评分界面
> - 玩家画像雷达图

## 技术栈

- **语言/运行时**：TypeScript 6 / Node.js (ESM)
- **前端框架**：React 19 + React Router 7 + Vite 8
- **后端框架**：Express 5
- **图表库**：Recharts 3
- **测试**：Vitest 4 + Testing Library + Supertest
- **CLI 交互**：Commander.js + Chalk（彩色输出）
- **数据验证**：Zod 4
- **构建**：TypeScript 编译 + Vite 构建

## 快速开始

### 安装

```bash
# 克隆或进入项目目录
cd ladder-play

# 安装依赖
npm install
```

### 运行 CLI 模式

```bash
# 快速模式（默认5题）
npm run cli -- play

# 完整模式 - 10题，中级职称（主治医师）
npm run cli -- play --mode full --cases 10 --level intermediate

# 高级职称（主任医师），指定玩家名
npm run cli -- play --level senior --player 张三

# 带推理说明输入
npm run cli -- play --bypass-reason
```

### 运行 API 服务

```bash
# 启动 API 服务（默认端口 3001）
npm run api

# 指定端口
npm run start:api -- --port 4000 --host 0.0.0.0
```

API 服务默认运行在 `http://localhost:3001`

### 运行前端开发服务器

```bash
# 启动 Vite 前端（需先启动 API 服务）
npm run dev
```

前端开发服务器默认运行在 `http://localhost:5173`，API 请求自动代理到 `http://localhost:3001`

> **注意**：前端页面需要 API 服务同时运行才能正常交互。请先在一个终端中运行 `npm run api`，再在另一个终端中运行 `npm run dev`。

### 运行测试

```bash
# 运行所有测试
npm test

# 监视模式
npm run test:watch
```

### 构建生产版本

```bash
npm run build
```

构建产物位于 `dist/` 目录。

## CLI 使用详解

阶梯弈提供完整的命令行交互模式，适合快速体验和批量训练。

### 全局选项

```bash
npm run cli -- [command] [options]
```

### 子命令列表

#### play — 开始游戏（默认命令）

```bash
npm run cli -- play [options]
```

| 选项 | 说明 | 默认值 |
|------|------|--------|
| `--mode <mode>` | 游戏模式：`quick`（快速）或 `full`（完整） | `quick` |
| `--cases <n>` | 病例数量（1-30） | `5` |
| `--level <level>` | 医生职称：`junior`（住院医师）/ `intermediate`（主治医师）/ `senior`（主任医师） | `junior` |
| `--player <name>` | 玩家名称 | `未知玩家` |
| `--bypass-reason` | 是否输入越级原因说明 | `false` |

**示例**：

```bash
# 住院医师快速训练（5题）
npm run cli -- play --level junior --player 实习生小王

# 主治医师完整训练（15题）
npm run cli -- play --mode full --cases 15 --level intermediate --player 李医生

# 主任医师带理由说明
npm run cli -- play --level senior --player 张主任 --bypass-reason
```

#### history — 查看游戏历史

```bash
npm run cli -- history
```

列出所有历史游戏记录，包括玩家名称、日期、分数、准确率等信息。

#### replay — 复盘指定游戏

```bash
npm run cli -- replay <gameId>
```

逐步回放某一局游戏的每个病例选择和判定结果。

#### export — 导出游戏记录

```bash
npm run cli -- export <gameId> [options]
```

| 选项 | 说明 | 默认值 |
|------|------|--------|
| `--format <format>` | 导出格式：`json` 或 `csv` | `json` |
| `--output <path>` | 输出文件路径 | `data/games/{gameId}.json` |

#### leaderboard — 查看排行榜

```bash
npm run cli -- leaderboard
```

显示按玩家聚合的排行榜（总积分、平均准确率、游戏次数、最佳成绩）。

### CLI 游戏流程

1. 设置玩家名称、职称和病例数
2. 每回合展示一段病例（患者信息、症状、体征、实验室检查）
3. 从药品列表中选择合适的抗菌药物（按三级分类展示）
4. 若选择限制级或特殊使用级药品，系统会弹出处方权确认/越级确认
5. 提交后即时获得反馈（阶梯匹配、处方权、抗菌谱、联用、禁忌等多维度判定）
6. 全部病例完成后展示总分、准确率、用药风格画像、改进建议

## API 文档

启动 API 服务后，可通过 REST 接口访问完整功能：

```bash
# 启动 API
npm run api
```

### API 端点汇总

| 方法 | 端点 | 说明 |
|------|------|------|
| **游戏** | | |
| `GET` | `/api/health` | 健康检查 |
| `POST` | `/api/games` | 创建新游戏会话 |
| `GET` | `/api/games` | 获取游戏列表（按玩家名过滤） |
| `GET` | `/api/games/:id` | 获取游戏状态 |
| `DELETE` | `/api/games/:id` | 删除游戏记录 |
| `POST` | `/api/games/:id/actions` | 提交当前病例的药品选择 |
| `POST` | `/api/games/:id/next` | 进入下一病例 |
| `GET` | `/api/games/:id/result` | 获取游戏结果和画像 |
| **药品** | | |
| `GET` | `/api/games/:id/drugs` | 获取当前游戏可用药品列表 |
| `GET` | `/api/games/:id/drugs/:drugId` | 获取药品详情 |
| `GET` | `/api/drugs` | 获取所有药品 |
| **病例** | | |
| `GET` | `/api/cases` | 病例列表（支持过滤参数） |
| `GET` | `/api/cases/stats` | 病例统计 |
| `GET` | `/api/cases/random` | 随机抽取病例 |
| `GET` | `/api/cases/:id` | 病例详情 |
| `POST` | `/api/cases` | 添加自定义病例 |
| `PUT` | `/api/cases/:id` | 更新病例 |
| `DELETE` | `/api/cases/:id` | 删除病例 |
| **玩家** | | |
| `GET` | `/api/players/:name/profile` | 获取玩家画像 |
| `GET` | `/api/players/:name/history` | 玩家历史记录 |
| `GET` | `/api/players/leaderboard` | 排行榜 |
| **报告/统计** | | |
| `GET` | `/api/reports/accuracy` | 正确率分布统计 |
| `GET` | `/api/reports/tier-distribution` | 药品级别选择分布 |
| `GET` | `/api/reports/common-errors` | 常见错误排行榜 |
| `GET` | `/api/reports/department/:name` | 按科室聚合统计 |
| `GET` | `/api/reports/dashboard` | 全局概览统计 |
| `GET` | `/api/reports/export/:gameId` | 导出报告（支持 `?format=csv`） |
| **LLM（可选）** | | |
| `GET` | `/api/llm/status` | LLM 服务状态 |
| `POST` | `/api/llm/generate` | 生成病例场景 |
| `POST` | `/api/llm/generate-variation` | 生成病例变体 |
| `POST` | `/api/llm/validate` | 验证生成病例 |

### 创建游戏示例

```bash
curl -X POST http://localhost:3001/api/games \
  -H "Content-Type: application/json" \
  -d '{
    "doctorLevel": "intermediate",
    "caseCount": 5,
    "playerName": "李医生"
  }'
```

### 提交答案示例

```bash
curl -X POST http://localhost:3001/api/games/{gameId}/actions \
  -H "Content-Type: application/json" \
  -d '{
    "selectedDrugIds": ["amoxicillin"],
    "reasoning": "社区获得性肺炎，轻症，无过敏史",
    "bypassRequested": false
  }'
```

## 游戏规则

### 抗菌药物三级分类

| 级别 | 颜色 | 说明 | 处方权限 |
|------|------|------|----------|
| **非限制使用级** | 🟢 绿色 | 经临床长期应用安全有效，价格相对较低的抗菌药物 | 初级及以上职称医师 |
| **限制使用级** | 🟠 橙色 | 疗效或安全性存在一定局限，或价格较高的抗菌药物 | 中级及以上职称医师 |
| **特殊使用级** | 🔴 红色 | 不良反应明显、易产生耐药性或价格昂贵的抗菌药物 | 高级职称医师 + 会诊 |

### 处方权限规则

| 医生职称 | 非限制级 | 限制级 | 特殊使用级 |
|----------|----------|--------|------------|
| 住院医师（初级） | ✅ 可开具 | ❌ 不可开具 | ❌ 不可开具 |
| 主治医师（中级） | ✅ 可开具 | ✅ 可开具 | ❌ 不可开具 |
| 主任医师（高级） | ✅ 可开具 | ✅ 可开具 | ✅ 可开具（须会诊） |

### 越级使用规则

紧急抢救情况可**越级使用**，但须满足以下条件：
- 仅限于 1 天用量
- 24 小时内补办会诊和审批手续
- 仅限住院患者，禁止门诊越级使用特殊使用级药品

### 计分维度

| 维度 | 说明 | 分值影响 |
|------|------|----------|
| 阶梯匹配 | 用药级别是否匹配病情严重度 | 基础分 + 奖励 |
| 处方权限 | 医生职称是否满足药品级别要求 | 不满足则扣分 |
| 越级使用 | 是否合规越级 | 合理不变，不合理扣分 |
| 联用合理性 | 联合用药是否协同/拮抗/重复 | 合理加分，不合理扣分 |
| 抗菌谱覆盖 | 选药是否覆盖可能的病原菌 | 覆盖得分，不覆盖扣分 |
| 禁忌症 | 患者过敏史、基础病是否匹配 | 触及则扣分 |
| 降阶梯 | 从高级别降至合适级别 | 奖励加分 |
| 时间奖励 | 快速作答额外加分 | 加分 |

## 项目架构

```
ladder-play/
│
├── src/
│   ├── shared/              # 共享类型定义和常量
│   │   ├── types.ts         # 所有 TypeScript 类型/接口/枚举
│   │   └── constants.ts     # 药品数据库（30+ 种抗菌药物）、常量
│   │
│   ├── engine/              # 核心规则引擎（可独立运行）
│   │   ├── classification.ts  # 三级分类判定、处方权检查、越级判定
│   │   ├── rules.ts           # 用药合理性规则集（阶梯匹配/联用/抗菌谱/禁忌等）
│   │   ├── scoring.ts         # 多维度计分引擎
│   │   ├── profiling.ts       # 玩家画像分析（用药风格聚类）
│   │   └── game-state.ts      # 回合制游戏状态机
│   │
│   ├── cases/               # 病例管理
│   │   ├── preset-cases.ts    # 22 个预设典型病例
│   │   └── case-manager.ts    # 病例选择/过滤/随机抽取
│   │
│   ├── cli/                 # CLI 交互模式
│   │   ├── play.ts            # 终端游戏主循环（彩色输出）
│   │   └── report.ts          # 历史记录/复盘/导出/排行榜
│   │
│   ├── api/                 # Express REST API
│   │   ├── server.ts          # 服务配置（CORS/中间件/路由注册/错误处理）
│   │   ├── index.ts           # API 服务启动入口
│   │   ├── engine-instance.ts # 引擎单例
│   │   ├── routes/            # 路由定义
│   │   ├── controllers/       # 请求处理逻辑
│   │   └── validation/        # 请求验证（Zod）
│   │
│   ├── frontend/            # React 前端应用
│   │   └── src/
│   │       ├── main.tsx        # 入口
│   │       ├── App.tsx         # 路由配置
│   │       ├── components/     # 可复用组件
│   │       │   ├── GameBoard.tsx             # 阶梯棋盘（三级阶梯可视化）
│   │       │   ├── DrugCard.tsx              # 药品卡片
│   │       │   ├── CasePanel.tsx             # 病例信息面板
│   │       │   ├── FeedbackPanel.tsx         # 反馈展示面板
│   │       │   ├── BypassConfirmationModal.tsx # 越级确认弹窗
│   │       │   └── Layout.tsx                # 页面布局（导航栏/页脚）
│   │       ├── pages/          # 页面组件
│   │       │   ├── HomePage.tsx              # 首页
│   │       │   ├── GamePage.tsx              # 游戏主页面
│   │       │   ├── ResultPage.tsx            # 游戏结果
│   │       │   ├── ProfilePage.tsx           # 玩家画像（雷达图）
│   │       │   ├── CasesPage.tsx             # 病例浏览管理
│   │       │   ├── HistoryPage.tsx           # 历史记录
│   │       │   ├── LeaderboardPage.tsx       # 排行榜
│   │       │   ├── ReportsPage.tsx           # 统计报告
│   │       │   └── DashboardPage.tsx         # 全局看板
│   │       └── services/      # 前端服务
│   │           └── storage.ts # localStorage 封装
│   │
│   └── llm/                 # LLM 辅助模块（可选）
│       ├── generator.ts       # 病例场景生成
│       └── feedback.ts        # 个性化反馈解释生成
│
├── data/                     # 运行时数据（游戏记录等，不纳入版本管理）
├── dist/                     # 构建产物
├── tests/                    # 测试文件
│   ├── engine/               # 引擎单元测试
│   └── api/                  # API 集成测试
│
├── package.json
├── tsconfig.json
├── vite.config.ts
├── vitest.config.ts
├── .gitignore
├── README.md                 # 本文档（中文）
└── buymeacoffee.png          # 打赏二维码
```

### 核心模块关系

```
┌──────────┐    ┌──────────────┐    ┌────────────┐
│ 病例库    │───▶│ 游戏状态机    │───▶│ 规则引擎    │
│ cases/    │    │ engine/      │    │ rules/     │
└──────────┘    └──────┬───────┘    └──────┬─────┘
                       │                   │
                       ▼                   ▼
                ┌──────────────┐    ┌────────────┐
                │ 计分引擎      │    │ 分类引擎    │
                │ scoring/     │    │ class-     │
                └──────┬───────┘    │ ification/ │
                       │            └────────────┘
                       ▼
                ┌──────────────┐
                │ 画像分析      │
                │ profiling/   │
                └──────┬───────┘
                       │
         ┌─────────────┼─────────────┐
         ▼             ▼             ▼
    ┌────────┐   ┌──────────┐  ┌──────────┐
    │ CLI    │   │ API      │  │ 前端页面  │
    │ play.ts│   │ server.ts│  │ pages/   │
    └────────┘   └──────────┘  └──────────┘
```

### 数据流

1. **游戏流程**：病例管理器从预设库中抽取病例 → 游戏状态机初始化会话 → 前端/CLI 展示病例信息 → 用户选择药品 → 规则引擎验证合理性 → 计分引擎计算分数 → 返回多维反馈
2. **持久化**：游戏记录保存为 JSON 文件 → 可通过 CLI 或 API 查询历史/导出
3. **画像生成**：多局游戏数据聚合 → 分析用药模式 → 归类风格（保守/精准/激进/经验型）

## 玩家画像系统

阶梯弈会根据玩家的历史选择生成个性化用药风格画像：

| 风格 | 特征 | 典型表现 |
|------|------|----------|
| **保守型** | 倾向选择低级别药品 | 轻症必用非限制级，避免升级 |
| **精准型** | 匹配率高，用量得当 | 药品选择与病情严重度高度吻合 |
| **激进型** | 倾向使用高级别药品 | 轻中度也选择限制级或特殊级 |
| **经验型** | 经验用药为主，偶尔不匹配 | 对常见感染选药准确，罕见病例易出错 |
| **波动型** | 选择不稳定，模式不清晰 | 同级别病例不同选择，准确率波动大 |

画像系统会给出个性化改进建议和与同级医生的对比分析。

## 预设病例库

项目内置 **22 个典型抗菌药物治疗病例**，覆盖以下场景：

| 类别 | 病例数 | 示例 |
|------|--------|------|
| 社区获得性肺炎 | 4 | 轻症CAP、重症CAP、支原体肺炎 |
| 尿路感染 | 3 | 单纯性UTI、复杂性UTI、导管相关UTI |
| 腹腔感染 | 3 | 阑尾炎、胆道感染、胰腺炎 |
| 皮肤软组织感染 | 3 | 蜂窝织炎、糖尿病足、术后伤口感染 |
| 菌血症/脓毒症 | 3 | 不同病原体场景 |
| 术后预防用药 | 3 | 清洁/清洁-污染/污染手术 |
| 特殊人群 | 3 | 老年/儿童/孕妇/肝肾功能不全 |

## 后端启动方式对比

| 模式 | 命令 | 端口 | 适用场景 |
|------|------|------|----------|
| CLI 交互 | `npm run cli -- play` | 终端 | 快速训练、演示 |
| API 服务 | `npm run api` | 3001 | 前端开发、系统集成 |
| 生产构建 | `npm run build` + `npm run start` | 自定义 | 生产部署 |

## 贡献指南

欢迎贡献病例、规则改进或UI优化！

1. Fork 本项目
2. 创建特性分支：`git checkout -b feature/your-feature`
3. 提交更改：`git commit -m 'feat: add new feature'`
4. 推送到分支：`git push origin feature/your-feature`
5. 发起 Pull Request

### 开发约定

- 代码使用 TypeScript strict 模式
- 规则引擎逻辑保持无副作用（纯函数风格）
- 新增病例遵循 `src/cases/preset-cases.ts` 中的格式
- 提交前运行 `npm test` 确保测试通过
- 提交前运行 `npm run build` 确保构建无错误

## License

ISC

---

## 支持作者

如果您觉得这个项目对您有帮助，欢迎打赏支持！
Wechat:gdgdmp
![Buy Me a Coffee](buymeacoffee.png)

**Buy me a coffee (crypto)**

| 币种 | 地址 |
|------|------|
| BTC | `bc1qc0f5tv577z7yt59tw8sqaq3tey98xehy32frzd` |
| ETH / USDT | `0x3b7b6c47491e4778157f0756102f134d05070704` |
| SOL | `6Xuk373zc6x6XWcAAuqvbWW92zabJdCmN3CSwpsVM6sd` |
