# 🏮 会意 (Huiyi)

> **懂你也懂书的私人阅读伴侣**

会意是一款自部署的 AI 阅读应用。不追求替代微信读书，不服务成千上万的陌生人——它只服务你，以及你愿意分享书架的家人。

设计初衷很简单：有一个人（或一家人）想安静读书，有一个 AI 真的知道你读过什么、喜欢什么、在哪些段落停留过。所有数据在你自己的机器上，AI 的回应只为你一人定制。

一套后台 API 同时驱动网页端和移动端，无论在电脑前还是手机上，打开就能继续读。AI 模型也不绑定单一服务商——你可以用自己的 API Key，接入任何兼容 OpenAI 接口的大模型，甚至直连本地 Ollama。

东方美学为底色，宣纸质感让每一次阅读都有温度。

---

## ✨ 当前功能

### 📚 书架（`/`）
- 支持 **TXT / PDF / EPUB / MOBI** 多格式上传（单本最大 50MB），自动提取文件元数据
- 新建账号内置《红楼梦》《生育制度》《长安的荔枝》《基层女性》四部示例书目
- 根据书名哈希自动生成独特渐变色封面
- 「继续阅读」卡片直达上次停驻页码，实时同步阅读进度百分比
- 支持按阅读状态、文件格式筛选与关键词搜索，以及重命名、原文件下载与删除

### 📖 沉浸式阅读器（`/reader/:bookId`）
- 中文标点友好的仿真分页显示，自动恢复上次阅读页码与进度
- 四种阅读主题：**宣纸 / 白天 / 护眼 / 深色**，支持字号、行距与衬线/无衬线字体切换，偏好本地记忆
- 支持键盘方向键、触控滑动与点击页面边缘翻页
- 增强章节目录识别，并优先读取 **EPUB / PDF 原生目录**
- 支持书签添加/切换与书内关键词搜索（高亮并跨页跳转）

### ✍️ 划线与笔记（`/notes`）
- 阅读中划选文字即可标注 **4 色高亮**（琥珀 / 青黛 / 朱砂 / 靛蓝）
- 支持私人笔记弹窗编辑与阅读器侧栏集中查看
- 全局笔记管理页面 `/notes`，按书籍、颜色与关键词检索，一键跳转回对应原文页码
- 一键导出全部或单本书籍笔记为 Markdown 文件（`huiyi-notes.md`）

### 🤖 AI 伴读「会意」（`/chat`）
- 阅读器内划词即问，也可在独立 `/chat` 会话页面开展长对话
- **多轮对话记忆持久化**，自动关联当前书架藏书、近期划线批注与正在阅读的段落上下文
- 支持自定义 OpenAI 兼容模型：内置 **阿里云 DashScope**（默认 `qwen-flash-character`）、**DeepSeek**、**OpenAI**、**Moonshot Kimi**、**本地 Ollama** 以及任意自定义 Base URL
- 内置 **5 种 AI 角色人设**（温柔知己 / 犀利书评人 / 学术导师 / 苏格拉底追问 / 自定义提示词）
- API Key 服务端掩码展示，支持一键连接测试并返回延迟与模型状态

### 🏛️ 公版经典书库（`/library`）
- 内置 **10 部**公版古籍与域外经典：《道德经》《孙子兵法》《论语精选》《诗经精选》《世说新语精选》《浮生六记精选》《陶庵梦忆精选》《唐诗名篇选》《沉思录精选》《瓦尔登湖节选》
- 支持按分类与关键词浏览搜索
- 一键**零拷贝**加入个人书架（直接引用服务端 `static/public_books/`，不重复占用磁盘）

### 📊 阅读统计与读书日历（`/profile`）
- 阅读器自动上报阅读时长心跳，累计每日时长与阅读页数
- 展示藏书分布（已读完 / 在读 / 未读）、划线总数、AI 对话数与连续阅读天数（当前连续 / 最长连续）
- 提供**月历视图 + 53 周年度热力图**，回望这一年的阅读足迹

### 👤 用户系统与单用户免登录模式（`/login`、`/register`）
- 支持多 profile（家庭成员共用同一实例），登录页支持快捷选择成员档案
- 5 款手绘风格 SVG 头像、用户名与个性签名均可编辑
- 支持 `SINGLE_USER_MODE=true` 一键免登录：打开即进入书架，免去每次输入密码

### 📱 多端支持
- **响应式 Web + PWA**：适配桌面与移动浏览器，内置 `manifest.json` 可添加到主屏幕
- **React Native + Expo 移动端（`mobile/`）**：基于 Expo SDK 52，与 Web 端共享同一套 REST API、分页逻辑与宣纸美学设计令牌

---

## 🧭 项目定位

**会意不是微信读书的竞品，也不想做所有人的阅读工具。**

它更像一本私人的读书笔记本 + 一个真正了解你阅读品味的书友。你读到某段触动你的文字，划一下，它陪你聊；你翻过哪些书、在哪一页停留了很久，它都记得。

这意味着优先级不按"多用户 SaaS"编排：
- 安全加固（JWT、限流、密码复杂度）——在个人/家庭使用场景下不重要
- AI 的记忆深度、阅读痕迹留存、阅读习惯感知——这些才是会意的核心价值
- 数据私密性——所有数据跑在你自己的机器上，不存在被平台分析和利用的可能

---

## 🏗️ 技术架构

本项目经历了一次完整的技术栈升级，从原型阶段的零依赖实现演进为生产级全栈架构。

### 原始架构（原型阶段）

```
原生 HTML + Tailwind CSS + 原生 JS
       │ REST JSON API
       ▼
Python 标准库 http.server
  └── SQLite
  └── DashScope API（AI 对话）
```

特点：零框架依赖，快速验证产品想法，单文件部署。

### 当前架构

```
React SPA (Vite + TypeScript + Tailwind + PWA)       ← 网页端
       │
Mobile App (React Native + Expo SDK 52)              ← 移动端
       │
       ├── REST JSON API (docs/openapi.json)
       ▼
FastAPI (Python 3.12)
  ├── SQLModel / SQLAlchemy（ORM，启动自动建表与轻量列迁移）
  ├── SQLite（本地快速启动）/ PostgreSQL + psycopg2-binary（生产数据库）
  ├── 文档解析（pypdf / ebooklib / mobi；可选 OCR：rapidocr-onnxruntime + pypdfium2）
  └── LLM 网关（DashScope / DeepSeek / OpenAI / Moonshot / Ollama / 自定义兼容接口）
```

| 层级 | 技术选型 |
|------|---------|
| 后端框架 | FastAPI + Pydantic v2 + SQLModel |
| 数据库 | SQLite（本地开发与测试）/ PostgreSQL + `psycopg2-binary`（生产） |
| 文档解析 | `pypdf`（PDF）/ `ebooklib`（EPUB）/ `mobi`（MOBI）+ 可选离线 OCR（`rapidocr-onnxruntime` + `pypdfium2` + `pillow`） |
| Web 前端 | React 18 + TypeScript strict + Vite + React Router v6 + PWA manifest |
| 样式与表单 | Tailwind CSS + React Hook Form + Zod |
| 数据获取 | TanStack Query + `openapi-typescript` 生成类型契约 |
| 移动端 | React Native 0.76 + Expo SDK 52 + React Navigation + EAS Build + TypeScript |
| 代码规范 | Ruff + Mypy（后端）/ Biome（前端） |
| 测试 | Pytest（后端 112 tests）/ Vitest（前端 199 tests / 移动端 22 tests，含实机联调集成测试） |
| 部署 | Render.com（FastAPI 直接托管 `frontend/dist/` 构建产物） |
| AI | 阿里云 DashScope `qwen-flash-character`（默认）/ 支持自定义 OpenAI 兼容模型与本地 Ollama |

### 架构改造亮点

1. **后端分层与多格式引擎**：路由 → 服务 → SQLModel 数据模型清晰分层；引入 `DocumentParser` 统一解析 TXT / PDF / EPUB / MOBI 正文、元数据与原生目录，并缓存至数据库
2. **契约驱动的前后端集成**：由 FastAPI 自动导出 `docs/openapi.json`，前端通过 `pnpm openapi:gen` 生成 TypeScript 类型，消除手写类型漂移风险
3. **跨端统一 API**：Web 端与 React Native / Expo 移动端复用同一套 REST API、智能中文分页逻辑与视觉设计令牌
4. **完善的质量体系**：后端集成与单元测试（Pytest）+ 前端组件与 hook 测试（Vitest + MSW）+ Ruff / Mypy strict / Biome 静态检查

---

## 💡 定位的演变

会意最初只是一个个人实验——用最原始的技术栈（原生 HTML + Python http.server）快速验证"AI 陪读"这个想法是否成立。

原型跑通后做了全栈重构（FastAPI + React），那时很自然地按照"正经全栈项目"的模板来规划：多用户系统、JWT 认证、安全加固…… 把路线图排得像一个 SaaS 产品的 backlog。

但回头审视才发现这偏离了初衷：

- 用这个应用的人，大概率就是我自己，或者加上家人。不存在"陌生人互相窥探数据"的场景。
- 微信读书有上百人的团队、海量内容版权、成熟的推荐算法——在这里拼功能齐全毫无意义。
- 会意真正独特的地方只有一个：**一个 AI，只了解你一个人的书架，只陪你一个人读书。** 这是任何大平台做不到的。

所以路线图推倒重排：JWT 和密码复杂度不再重要；AI 能不能记住上次聊过什么、能不能在你划线的地方留下笔记、能不能让你回望这个月的阅读足迹——这些才是会意该做的事。

**会意不是一个"更小更弱的微信读书"，它是一个完全不同的东西：一个懂你的私人阅读伴侣。**

---

## 🚀 快速开始

### 前置要求

- Python 3.12+（推荐使用 [`uv`](https://docs.astral.sh/uv/)）
- Node.js 20+，`pnpm`
- 可选：PostgreSQL（生产部署或需要时使用；本地开发可直接用 SQLite，零额外依赖）

### 本地运行（SQLite 快速启动）

```bash
# 1. 克隆项目
git clone git@github.com:leeing/HuiYi.git
cd HuiYi

# 2. 安装后端依赖
cd backend
uv sync

# 3. 配置环境变量
cp .env.example .env
# 默认即使用 SQLite（DATABASE_URL=sqlite:///./huiyi.db），开箱即用
# 可按需编辑 backend/.env：
#   - 生产环境改为：DATABASE_URL=postgresql+psycopg2://user:password@localhost:5432/huiyi
#   - 个人免登录模式：SINGLE_USER_MODE=true（可通过 SINGLE_USER_NAME 自定义默认昵称）
#   - 服务端默认 AI Key：DASHSCOPE_API_KEY=sk-...（也可留空，登录后在应用内配置）

# 4. 安装前端依赖并构建
cd ../frontend
pnpm install
pnpm build

# 5. 启动服务
cd ../backend
uv run uvicorn app.main:app --host 0.0.0.0 --port 8000

# 访问 http://localhost:8000
```

> **提示 · 自定义 AI 模型**：如果不填写服务端 `DASHSCOPE_API_KEY`，启动后进入「我的 → AI 模型设置」即可填写真实可用的 DeepSeek / OpenAI / Moonshot / 阿里云 DashScope / 自定义 OpenAI 兼容 API Key，或直连本地 Ollama，并可点击「测试连接」验证连通性。

### 开发模式（前后端分离）

```bash
# 终端 1 — 后端（热重载）
cd backend && uv run uvicorn app.main:app --reload

# 终端 2 — 前端（Vite dev server，支持 HMR）
cd frontend && pnpm dev
```

### 移动端（Expo）快速开始

```bash
cd mobile
pnpm install
pnpm start
```

启动后在应用首次打开的「服务器配置」页填入后端地址即可联调（iOS 模拟器用 `http://127.0.0.1:8000`，Android 模拟器用 `http://10.0.2.2:8000`，真机 Expo Go 用 `http://<电脑局域网IP>:8000`）。已内置东方美学应用图标/启动图资源与 `eas.json`（支持 `eas build --profile preview` 产出 Android APK），详见 [`mobile/README.md`](./mobile/README.md)。

### 常用检查与测试命令

```bash
# 后端（如需本地启用扫描版 PDF 离线 OCR，安装时加上 --extra ocr）
cd backend
uv sync --extra dev --extra ocr
uv run pytest
uv run ruff check .
uv run mypy app

# 前端
cd frontend
pnpm test
pnpm check
pnpm typecheck

# 移动端（含 Metro Android 打包校验与双端联调集成测试）
cd mobile
pnpm typecheck
pnpm test
pnpm bundle:check
# 连接真实运行中的后端执行端到端集成测试：
# HUIYI_LIVE_API_URL=http://127.0.0.1:8000 pnpm test
```

---

## 🗺️ 路线图

方向由项目定位驱动：**不追求大而全，按需演进，每一步都可以真正用起来。**

### 第一阶段：可读
- ✅ **EPUB 格式支持**：提取正文、元数据与原生目录
- ✅ **PDF 格式支持**：支持文本层 PDF 提取、书签大纲解析，以及基于 RapidOCR + `pypdfium2` 的可选扫描版离线 OCR（按页懒加载、结果缓存）
- ✅ **MOBI 格式支持**：支持 MOBI/KF8 电子书解析
- ✅ 网页端 + 一套 API，在电脑上获得完整的阅读体验

### 第二阶段：可聊
- ✅ **划线标记与笔记**：4 色高亮、私人批注、全局笔记管理与 Markdown 导出
- ✅ **AI 伴读与自定义模型**：划词即问、独立对话页，支持自定义 OpenAI 兼容模型与 5 种 AI 人设

### 第三阶段：进阶体验
- ✅ **移动端 APP**：React Native + Expo SDK 52 客户端（含图标/启动图资源、`eas.json` 打包配置、Metro 打包验证）
- ✅ **AI 对话记忆**：多会话持久化，自动关联书架与划线批注
- ✅ **读书日历与阅读统计**：阅读时长心跳、连续阅读天数、月历与 53 周年度热力图
- ✅ **公共书库**：内置 10 部公版古籍与域外经典，一键零拷贝加入书架
- ✅ **单用户免登录模式**：`SINGLE_USER_MODE=true` 打开即读

---

## ⚠️ 已知限制

- 扫描版（纯图片）PDF OCR 为可选依赖（`uv sync --extra ocr`）；未安装时会自动降级为仅提取文本层，默认单书最多 OCR 前 `50` 页（可通过 `OCR_MAX_PAGES`、`OCR_RENDER_SCALE`、`OCR_ENABLED` 调节）
- MOBI / KF8 解析效果依赖源文件完整性与内部结构，部分损坏或带 DRM 的文件可能无法提取
- 阅读进度、笔记与对话均持久化于服务端数据库，但客户端会话仍基于本地存储的 `user_id`（无 JWT 或复杂权限控制，符合个人/家庭自部署定位）
- 移动端已完成 Expo Android Metro 打包校验与 `eas.json` 商店构建配置，正式上架仍需开发者自备 Expo/Apple/Google 签名凭证
- 自动化测试默认使用 SQLite in-memory，多并发或正式部署建议配置 PostgreSQL

---

## ☁️ 部署

### Render.com

1. Fork 本仓库
2. 在 Render 新建 Web Service，连接仓库
3. 配置环境变量：`DATABASE_URL`（PostgreSQL）、可选 `DASHSCOPE_API_KEY`、`SINGLE_USER_MODE`（默认为 `false`）、`OCR_ENABLED`（若启用扫描 PDF OCR，可将 `render.yaml` 构建命令改为 `uv sync --project backend --extra ocr`）、`CORS_ORIGINS`（按需）
4. 点击部署，`render.yaml` 已预配置构建与启动命令（已固定 pnpm 10 与 Node 22）

构建命令会自动完成：安装 Python 依赖 → 安装 pnpm → 前端构建 → FastAPI 托管产物。

---

## 📂 目录结构

```
HuiYi/
├── backend/
│   ├── app/
│   │   ├── main.py              # FastAPI 应用入口，托管 React SPA 与 PWA manifest
│   │   ├── api/routes/          # 路由层（auth / books / users / chat / public_library / highlights / stats）
│   │   ├── services/            # 业务逻辑层与多格式文档解析（document_parser.py）
│   │   ├── models/              # SQLModel 数据模型
│   │   ├── schemas/             # Pydantic 请求/响应 DTO
│   │   ├── db/                  # 数据库引擎、建表与轻量列迁移
│   │   └── core/                # 配置、日志、密码哈希
│   ├── .env.example             # 环境变量示例
│   └── tests/                   # Pytest 单元与 API 集成测试
├── frontend/
│   ├── public/manifest.json     # PWA 清单
│   ├── src/
│   │   ├── app/                 # Router、AuthContext、GuestRoute、ProtectedRoute
│   │   ├── api/                 # TanStack Query hooks、API client、生成的 OpenAPI 类型
│   │   ├── components/          # AppShell 等通用组件
│   │   ├── features/            # 页面模块（auth / bookshelf / reader / library / notes / chat / profile / settings）
│   │   └── lib/                 # 分页算法、阅读偏好、封面渐变
│   └── dist/                    # Vite 构建产物（由 FastAPI 托管）
├── mobile/                      # React Native + Expo 移动端（Expo SDK 52）
│   ├── App.tsx                  # 应用入口
│   ├── index.js                 # Metro 入口
│   ├── metro.config.js          # Metro pnpm 模块解析配置
│   ├── app.json                 # Expo 配置
│   ├── eas.json                 # EAS Build / Submit 构建配置
│   ├── assets/                  # 东方美学图标、自适应图标与启动图
│   ├── package.json             # 依赖与脚本
│   └── src/                     # api / context / lib / navigation / screens / theme / __tests__
├── docs/
│   ├── openapi.json             # FastAPI 自动导出的 OpenAPI 契约
│   ├── API.md                   # 完整 API 速查文档
│   ├── PRD.md                   # 产品需求文档
│   ├── design-mockups/          # 视觉设计稿
│   └── superpowers/plans/       # 阶段性重构与实现计划
├── scripts/
│   ├── generate_avatars.py      # 生成默认 SVG 头像
│   └── import_books.py          # 批量导入书籍脚本
├── static/
│   ├── avatars/                 # 5 款默认手绘风格 SVG 头像
│   ├── books/                   # 示例与上传书籍文件存储
│   └── public_books/            # 10 部内置公版经典原文
├── Procfile                     # 进程启动定义
└── render.yaml                  # Render 部署配置
```

---

## 📄 License

MIT License
