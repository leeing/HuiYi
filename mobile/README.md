# 会意 (HuiYi) 移动端

基于 **Expo SDK 52 + React Native + TypeScript** 构建的「会意」自托管阅读客户端，与 Web 端共享相同的 API 契约、CJK 智能分页逻辑及东方宣纸美学设计令牌。

## 功能概览

- **服务器配置**：支持连接任意自托管 HuiYi 后端地址，自动探测 `/api/app_config` 与 `SINGLE_USER_MODE` 免登录模式。
- **家庭档案与账号**：支持用户名密码登录、家庭成员快速切换、注册（可选头像与个性签名）。
- **书架**：继续阅读卡片、搜索与阅读状态筛选、通过系统文件选择器上传 TXT / EPUB / PDF / MOBI。
- **沉浸阅读器**：分页翻阅、滑动/按钮翻页、目录跳转、宣纸/护眼/白天/深色四套主题、字号与行高调节、书签切换、划线笔记、阅读中呼出 AI 伴读、阅读时长心跳上报。
- **公版书库**：分类筛选与关键词搜索 10 部经典公版书，一键加入书架。
- **划线笔记**：按颜色与关键词筛选、行内编辑批注、删除、一键跳回对应书页。
- **AI 伴读**：多会话切换、书籍上下文选择、快捷提问与多轮对话。
- **个人中心**：头像与签名编辑、阅读统计 KPI、近几日阅读记录、自定义 LLM 服务商 / 模型 / API Key / 伴读人格。

## 快速开始

### 1. 安装依赖

```bash
cd mobile
pnpm install
```

### 2. 配置后端地址

启动 HuiYi 后端服务（默认端口 `8000`），在应用首次打开的「服务器配置」页填入局域网或公网地址：

- iOS 模拟器：`http://127.0.0.1:8000`
- Android 模拟器：`http://10.0.2.2:8000`
- 真机（Expo Go）：`http://<你的电脑局域网IP>:8000`
- 自托管域名：`https://huiyi.example.com`

应用会通过 `GET /api/app_config` 检测连通性并持久化保存地址。

### 3. 启动与调试

```bash
# 启动 Expo 开发服务器（可扫码用 Expo Go 打开）
pnpm start

# Android 模拟器 / 真机
pnpm android

# iOS 模拟器（macOS）
pnpm ios

# Web 预览
pnpm web
```

### 4. 应用图标与启动资源

`mobile/assets/` 已内置符合会意东方宣纸美学的矢量栅格化 PNG 资源，并已在 `app.json` 中完成挂载：

- `assets/icon.png`（1024×1024，RGB）：应用主图标（宣纸底纹、朱砂「意」字印章与线装书意象）
- `assets/adaptive-icon.png`（1024×1024，RGBA）：Android 自适应图标前景（居中置于安全区内）
- `assets/splash-icon.png`（1024×1024，RGBA）：启动页透明徽标与「会意」衬线字标
- `assets/favicon.png`（64×64，RGBA）：Web 预览站点图标

### 5. 类型检查、测试与打包验证

```bash
pnpm typecheck
pnpm test
pnpm bundle:check
```

- `pnpm test` 默认使用进程内有状态 Mock Backend 运行单元测试与端到端 API 集成测试，无需外部依赖即可快速通过。
- 若需针对真实启动的 FastAPI 后端执行全链路集成测试，可设置 `HUIYI_LIVE_API_URL`：

```bash
HUIYI_LIVE_API_URL=http://127.0.0.1:8000 pnpm test
```

- `pnpm bundle:check` 会执行 `expo export --platform android --output-dir .expo/bundle-check`，验证真实 Metro JS 打包与静态资源解析无误。

### 6. EAS Build 云端构建

项目已提供 `eas.json` 构建配置（`cli.version >= 14.0.0`，远程版本源 `appVersionSource: "remote"`）：

```bash
# 安装并登录 EAS CLI
npm install -g eas-cli
eas login

# 开发客户端（内部分发）
eas build --profile development --platform all

# Android 内测 APK
eas build --profile preview --platform android

# 正式发布构建（自动递增版本号）
eas build --profile production --platform all
```

