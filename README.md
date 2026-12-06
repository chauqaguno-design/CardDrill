# CardDrill · 简卡

面向个人技术面试的本地优先刷卡桌面应用：八股基础、LeetCode 白板实战、项目深挖。题库是可编辑 Markdown，复习进度独立保存。

## 开箱功能

- 原子得分点手动自测，Rubric-Weighted FSRS-Lite 透明排期；遗忘点加权、逾期、错题本与高频组卷。
- 49 张起始卡：Java / MySQL / Redis / 网络与操作系统、Hot 100 代表题与模板、CutSieve 项目追问。
- 考前速览、追问链、模拟面试、易忘点统计与 12 周热力图。
- 可选本机 Gemini/Codex CLI 判分与追问、面经转卡、小林 CS-Base 蒸馏及遗忘诊断。没有 CLI 也可手动使用。

## 本地 Web 开发

```sh
npm ci
npm run dev
npm test
npm run build
```

浏览器访问 http://127.0.0.1:5176。Web 模式通过 localStorage 保存进度、编辑的卡片和 Skill；Vite 开发服务器可调用本机 CLI。静态部署不具备本机文件系统及 CLI 能力。

## 桌面开发（Windows）

安装 Rust stable、Visual Studio Build Tools 的 Desktop development with C++ 工作负载及 WebView2 Runtime 后，运行：

```sh
npm run tauri dev
npm run tauri build
```

首启将默认题库复制到应用数据目录下的 `deck/`。通过设置选择其他题库文件夹；每个题库的进度保存到 `.carddrill/progress.json`，写入采用临时文件替换。请使用备份功能或自行备份整个目录。

## 可选本地 CLI

安装并按各 CLI 官方指引完成认证（CLI 可能需要联网并产生模型服务费用）：

```sh
npm install -g @google/gemini-cli
npm install -g @openai/codex
gemini --version
codex --version
```

重启 CardDrill 后在设置中切换提供商。AI 判分仅为建议，确认前可手动修正；CLI 超时或无效 JSON 不影响正常手动刷题。作答、代码和所选章节将交给所选 CLI 处理，请勿提交不允许发送给模型服务的资料。

## 小林 CS-Base 工作流

安装 Git 后，在桌面端选择已有 `xiaolincoder/CS-Base` 目录或一键同步至题库的 `sources/CS-Base`。选择 network/os/mysql/redis 章节，蒸馏为带原子得分点和追问链的简短 Markdown 卡片；人工核对再保存。应用不分发第三方章节全文。

## 一键生成 Windows 安装器

GitHub 仓库 → **Actions → Windows installer → Run workflow**（或创建 `v*` 标签）。工作流在 Windows runner 安装依赖、测试、构建 Web 前端，再用 Tauri 官方 Action 构建 NSIS 安装器。下载构建结果中的 **CardDrill-Setup** artifact，解压并双击 `CardDrill-Setup.exe`。

无需本机 Rust 即可安装 CI 产物；未签名安装器可能出现 Windows SmartScreen 提示。安装包设计目标约 6–10 MB，实际大小以 CI 产物为准。
