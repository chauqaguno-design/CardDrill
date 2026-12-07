# CardDrill · 简卡

**极轻、本地优先、一键安装的个人面试刷题桌面软件（Windows 独立 `.exe`，安装包仅 ~1.8 MB）。**

CardDrill 把 **八股基础（参考小林 coding `CS-Base` 知识体系提炼的 180 题）**、**LeetCode 算法（模板卡 + Hot 100 高频 40 题）** 和 **个人项目深挖（追问链）** 统一收口到一套 **「原子得分点自测 + 得分点粒度遗忘调度算法 + 本地可编辑面试官 Skills（对接 `gemini` / `codex` CLI）」** 的离线桌面工作台中——零后端常驻进程、零账号登录、纯本地 Markdown 题库真源。

---

## 一键下载安装（Windows 桌面应用）

无需安装 Node.js、Python 或 Rust，下载后像普通软件一样双击安装，自动创建桌面快捷方式与开始菜单入口：

| 平台 | 一键下载 | 安装包体积 | 说明 |
| :--- | :--- | :---: | :--- |
| **Windows 10 / 11 (x64)** | **[下载最新版 CardDrill-Setup.exe](https://github.com/chauqaguno-design/CardDrill/releases/latest/download/CardDrill-Setup.exe)** | **~2.1 MB** | Tauri 2 + NSIS 中文安装器，复用系统自带 WebView2 |
| **Android 手机 App（APK）** | **[下载最新版 CardDrill.apk](https://github.com/chauqaguno-design/CardDrill/releases/latest/download/CardDrill.apk)** | **~4–6 MB** | Capacitor 原生壳，内置全部 288 题可彻底离线刷题；连电脑自动双向同步并支持 App 内一键直录语音发 Gemini 判分 |
| **全部历史版本** | **[GitHub Releases 列表](https://github.com/chauqaguno-design/CardDrill/releases)** | — | 查看更新日志与双端自动构建产物 |

> **如何接入本地 AI 考官（可选，不装也能 100% 离线键盘刷题）**：
> - 推荐 **Gemini CLI**：在终端运行 `npm i -g @google/gemini-cli` 并完成一次登录，回到软件右上角 **「CLI / 导入 / 设置」** 选中 `gemini` 即可；
> - 同步兼容 **Codex CLI**：已安装 `@openai/codex` 时自动亮绿，一键切换即可使用。

---

## 软件界面与核心流程实拍

### 1. 三分区彻底隔离 · 选章节直接背八股 + 跨领域知识串联网络（内置 228 题）
告别把八股、算法、项目搅成一锅粥——左侧将 **🚀 项目深挖（支持 `+ 新建项目` 多项目独立隔离）**、**💻 算法 LeetCode（独立分区与统计）**、**📚 八股基础（8 大章节选章即刷）** 完全拆开；每题显式标注所属章节与阶段（`新学 / 复习 / 巩固`），180 道八股内置 **200 条无环前置依赖（DAG）与 206 条跨领域联动边**（如 Kafka 零拷贝直连 OS `Page Cache` / `sendfile` 与 MySQL `WAL`），点任意关联题一键直达学习并可从顶部 **「← 返回原题」** 无缝回到原队列。

![CardDrill 三分区工作台：显式章节标签、前置先修提醒与跨领域知识串联跳转](docs/images/01-studio-review.png)

### 2. 三阶段自适应「今日学习计划」+ `plan-daily.md` 教练 Skill
内置 **新学 / 复习 / 巩固** 三阶段自动分层与按前置依赖拓扑排序，每日按板块分组列出配额任务（默认 `八股新学 6 + 八股复习/巩固上限 12 + LeetCode 2 + 项目 1`，支持一键切换节奏或指定主攻章节）；近期错题率偏高或积压严重时自动减负清错，也可一键调用 **`plan-daily.md` Skill** 让本地 Gemini CLI 自适应重排，队列结束后自动衔接下一任务块。

![CardDrill 深色主题：三阶段自适应今日学习计划与显式章节卡片](docs/images/04-daily-plan.png)

### 3. LeetCode 独立专区与白板计时 + AI 考官审思路/代码
算法卡内置 **15 / 20 / 30 分钟白板计时器**、无自动补全代码框、力扣原题直达链接、`独立 AC / 看提示 AC / 未做出` 独立度记录与 6 类卡壳标签；可切换 **「作答让 Gemini 判分」**（Windows 按 `Win + H` 可直接免费语音口述），由算法面试官 Skill 审查不变量、边界条件与时空复杂度并自动勾分。

![CardDrill LeetCode 白板模式：计时器、代码作答、AI 考官判分与卡壳标注](docs/images/02-leetcode-whiteboard.png)

### 4. 6 套护眼主题 + 统计与遗忘诊断
支持 **自动 / 浅色 / 深色 / 暖色 / 阅读 / 夜读** 6 套主题与 `85%–130%` 字号缩放；统计页汇总 12 周学习热力图、三板块掌握度、**Top 15 易忘得分点**、**LeetCode 题型 × 卡壳矩阵**，支持一键调用 `diagnose-forgetting.md` Skill 生成 **今日遗忘清零处方** 并直接拉起特训轮次。

![CardDrill 深色主题：12 周热力图、三板块统计与遗忘清零诊断](docs/images/03-dark-stats.png)

---

## 内置 288 张精炼卡片一览（开箱即刷）

全部卡片以纯 Markdown 保存在本地 `deck/cards/` 目录，**支持在软件内直接新建/编辑，也支持任意 Markdown / Obsidian 编辑器修改后点 `↻` 秒同步**。

| 板块 | 分类模块 | 卡片数 | 核心追问链 (`链:`) 覆盖 |
| :--- | :--- | ---: | :--- |
| **📚 八股基础**（240 题，覆盖小林 coding 完整高频大题） | `1.1 Java 基础与并发` | **38** | Java 基础与集合、ArrayList/CopyOnWrite、HashMap/红黑树、ConcurrentHashMap、线程状态/JMM/happens-before、锁升级/AQS、线程池/CompletableFuture/BlockingQueue/虚拟线程、动态代理与 NIO/Netty |
| | `1.2 MySQL` | **34** | InnoDB vs MyISAM、B+ 树与自增主键、最左前缀/ICP/深分页、MVCC 与事务隔离、锁机制与死锁、redo/undo/binlog 两阶段提交、Buffer Pool、主从复制与分库分表 |
| | `1.3 Redis` | **32** | 五种类型与 int/embstr/raw/listpack/跳表、单线程/多线程 IO、事务/Pipeline/Lua、RDB/AOF、过期删除与 LRU/LFU 淘汰、缓存一致性与穿透击穿雪崩、脑裂/哨兵/Cluster/HashTag 与 Redisson 分布式锁 |
| | `1.4 JVM` | **22** | 运行时数据区 vs JMM、对象创建/TLAB/逃逸分析、四类引用、元空间与直接内存、Safepoint/晋升条件/GC 收集器（CMS/G1/ZGC）、类加载与 Full GC/OOM 排查 |
| | `1.5 计算机网络` | **30** | TCP 三次握手/四次挥手/可靠传输/拥塞控制、HTTP/1.1→2→3(QUIC)、强缓存/协商缓存、Cookie/Session/JWT、HTTPS/TLS 握手、XSS/CSRF/SQL注入/SYN Flood、CDN/LVS/Nginx、IP/NAT/ARP 与 502/504/499 排障 |
| | `1.6 操作系统` | **26** | 进程线程协程、虚拟内存/TLB/内存回收与 OOM Killer、互斥/自旋/信号量/条件变量、fork COW、硬/软中断与网卡收包、select/poll/epoll/Reactor、Buffered/Direct IO/mmap/零拷贝与死锁活锁饥饿 |
| | `1.7 Spring 与消息队列` | **32** | IoC/Bean 生命周期/三级缓存/BeanFactory vs FactoryBean/扩展点、SpringMVC 流程、MyBatis 原理与缓存、事务传播与失效、Spring Boot/Cloud、Kafka 与 RocketMQ（CommitLog/半事务消息/本地消息表/积压与顺序幂等） |
| | `1.8 分布式与系统设计` | **20** | CAP/BASE、Raft/ZAB(ZooKeeper)、雪花算法、一致性 Hash、TCC(空回滚/防悬挂)/Seata AT、限流熔断降级、RPC 框架设计、秒杀/短链/点赞计数/延迟任务/大文件分片/Feed 流、线上接口超时与 QPS 暴涨 10× 应急与微服务拆分 |
| | `1.9 Linux 运维与 Docker 容器` | **6** | CPU 100% 五步定位、Load Average/free/Swap 瓶颈判断、ss/tcpdump/awk/sed 日志与网络排障、Docker Namespace/Cgroups/Overlay2、多阶段镜像瘦身与 K8s 核心架构 |
| **💻 算法 LeetCode**（40 题） | 模板卡 + Hot 100 高频 | **40** | **4 张题型模板卡**（二分/滑窗/单调栈/背包）+ **36 道经典高频原题**（数组哈希、链表树图、DP 回溯、二分贪心堆栈） |
| **🚀 项目深挖**（8 题） | `CutSieve` 示范项目 | **8** | Agent Harness、上下文帧卸载与压缩、FTS5 vs 向量取舍、FFmpeg 渲染验收、异步状态恢复（可直接按此格式扩展自己的简历项目） |
| **合计** | **全库唯一 ID，0 重复** | **288** | 每张卡片均自带 **3–5 条原子得分点 + 结构化「完整答案」（原理展开 + 对比表 + 面试追问点）** |

---

## 核心工程亮点

1. **得分点加权遗忘调度算法（Rubric-Weighted FSRS-Lite）**（[scheduler.ts](src/core/scheduler.ts)）
   - 追踪每条原始得分点的累计漏答次数 `rubricMissCounts[i]`，曾遗忘 ≥ 2 次的顽固点自动获得 `1.5×` 加权并标红提醒 **`⚠ 易忘×N`**；
   - LeetCode 卡叠加独立度系数（`独立 AC 1.0` / `看提示 0.8` / `未做出 0.45`）与白板超时衰减，且记忆间隔上限收紧至 30 天（八股/项目 90 天）防止长时间不写代码手生；
   - 按 `Urgency` 紧迫度公式自动排定每日复习队列与「遗忘清零特训」。
2. **8 份可编辑本地面试官与教练 `skills/*.md`**（[deck/skills/](deck/skills/)）
   - `interviewer-bagu.md`、`interviewer-algo.md`、`interviewer-project.md`、`distill-xiaolin.md`、`diagnose-forgetting.md`、`plan-daily.md`、**`tutor-bagu.md`（AI 费曼精讲）**、**`qa-assistant.md`（本地八股 RAG 问答助教）**；
   - 可在软件内直接微调提示词（例如针对特定大厂提高追问严格度），**无需重新编译安装包**；
   - 每次 AI 判分除返回结构化得分点判定外，还会附带 **1 个最致命二层追问**，点一下 **「+ 加入当前追问链」** 即可永久写入原 Markdown 文件。
3. **🎓 特殊教学阶段（AI 费曼精讲）+ 💬 本地八股 RAG 问答抽屉 & 问题库 + 🎛 模型与思考难度切换**
   - **不懂这题 · AI 精讲**：遇到完全没印象或吃不透的题目，一键进入独立教学阶段——AI 结合本题及前置知识输出「生活类比 → 核心因果链 → 高频混淆坑点 → 一句话口诀（可一键存入我的口诀）→ 理解检验小问」，**绝不污染错题本与遗忘统计**，听懂后点击「我听懂了，开始自测」无缝切回背诵；
   - **问八股（`Ctrl+K`）+ 问题库**：零依赖本地检索（`<5ms`）实时在全部 228 张卡片中定位 Top 4 相关八股作为参考上下文，解答自动沉淀到左侧 **「问题库」**，带可点击跳转的本地引用芯片，并支持 **一键「转为复习闪卡」**；
   - **软件内切换模型 & 思考难度**：支持在设置页与问答抽屉直接切换 `gemini` / `codex` 模型（含 `auto`、`gemini-4-neon`、`gemini-4-hydrogen`、`gemini-3.8-flash`、`gemini-3.5-flash`、`gemini-3.1-pro-preview`、`gemini-2.5-pro` 及任意自定义模型 ID），并统一调节 **思考难度（自动 / 极速 / 低 / 中 / 高 / 极高）**，无需手动修改 `~/.gemini/settings.json`。
4. **📱 手机端 PWA + 电脑桌面一键联动（双向实时同步 + 远程共享本机 AI CLI）**
   - 运行 `npm run mobile` 或双击电脑桌面 **`启动 CardDrill 手机联动`**，自动启动局域网联动服务（端口 `5177`）并弹出扫码控制台；
   - 手机扫码即可免注册永久配对，支持 iPhone Safari / Android Chrome **「添加到主屏幕」** 像独立原生 App 一样全屏打开（专属底部 5 标签导航、侧滑章节/题单抽屉、断网离线缓存并在重连时自动合并复习进度与问题库）；
   - 直接共享桌面端 `AppData` 同一份 Markdown 题库与 `progress.json`，并在手机上无缝调用电脑本机的 `gemini` / `codex` CLI（含 AI 费曼精讲、问八股与系统录音转 16kHz WAV 语音判分）。
5. **🎙 语音口述直喂 Gemini CLI + 极简零门槛体验**
   - 卡片页内置零依赖 `16kHz 单声道 .wav` 麦克风录音，直接将音频喂给本机 **`gemini CLI`** 判分（中英技术术语零听错），自动回填口述逐字稿 `transcript` 并给出语速/停顿点评；
   - 支持 **`Ctrl+Z` / 一键撤销提交**、**★ 重点收藏** 与 **我的记忆口诀（考前 30 分钟急救自动高亮）**、**粘贴简历 5 行描述一键生成独立项目深挖卡组**，以及设置页 **一键 Ping 连接与鉴权诊断**。
5. **面经一键转卡 + 小林 `CS-Base` 仓库蒸馏**
   - **面经转卡**：粘贴牛客/个人复盘文本 → CLI 拆卡并自动做相似度去重，命中已有题自动给原题 **`freq + 1`**；
   - **小林 `CS-Base` 蒸馏**：在软件内一键克隆或关联本地 [`xiaolincoder/CS-Base`](https://github.com/xiaolincoder/CS-Base) 仓库，按章节蒸馏出新的得分点卡片（尊重版权，不内置第三方原文全文）。
6. **考前 30 分钟急救 + 轻量结构化模拟面试**
   - **考前急救**：紧凑速览项目卡 + 高危漏答得分点，上下键极速过一遍，不污染复习间隔；
   - **模拟面试**：按配比抽题（如 `2 八股 + 1 项目 + 1 算法`），结束后生成评分卡并一键将漏点写入遗忘队列。

---

## 全键盘盲操快捷键

| 按键 | 动作 |
| :--- | :--- |
| `1` – `9` | 勾选 / 取消第 N 条原子得分点（答出） |
| `Shift + 1..9` | 标记 / 取消第 N 条得分点为「模糊」 |
| `A` | 全部答出（全中） |
| `Space` | 首次按展开「原子得分点」（防剧透），再次按展开 / 收起「完整答案」 |
| `G` / `Ctrl + Enter` | 触发本机 `gemini` / `codex` CLI 考官判分 |
| `Enter` | 提交当前卡片并切到下一题 |
| `Ctrl + K` | 随时打开 / 关闭「问八股」AI 问答抽屉（检索本地八股 + 沉淀问题库） |
| `Ctrl + Z` | 撤销上一题提交（恢复原复习间隔与错题状态） |
| `↑` / `↓` | 返回上一题复核 / 跳过当前题 |
| `/` | 聚焦顶部全局搜索框 |

---

## 本地开发与自动构建

```powershell
# 克隆并启动前端开发预览（含 /__dev_cli 本地 CLI 调试桥接）
git clone https://github.com/chauqaguno-design/CardDrill.git
cd CardDrill
npm ci
npm run dev

# 启动电脑 ↔ 手机局域网联动服务并自动打开扫码控制台
npm run mobile

# 全量测试（41/41）与类型/生产构建
npm test
npm run build

# 同步前端到原生安卓 Capacitor 工程
npx cap sync android

# 若本机装有 Rust + MSVC，可直接构建本地 Windows 安装包（~2 MB）
npm run tauri build -- --bundles nsis
```

推送代码到 `main` 或打 `v*` Tag（如 `git tag v0.6.0 && git push origin v0.6.0`），[release-windows.yml](.github/workflows/release-windows.yml) 与 [release-android.yml](.github/workflows/release-android.yml) 会并行在云端完成单测、编译并发布最新版 `CardDrill-Setup.exe` 与 `CardDrill.apk`。从旧版升级时，桌面端会自动无损合并新增的 60 道小林核心八股大题，同时完整保留复习进度与自定义卡片。

完整产品与算法设计细节见 [docs/DESIGN.md](docs/DESIGN.md)。
