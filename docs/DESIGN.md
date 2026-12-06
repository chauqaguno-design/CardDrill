# CardDrill（简卡）· 轻量级个人面试刷题桌面端产品与技术设计文档

> **定位**：单人本地优先、极轻桌面应用（Tauri 2，安装包 **~6–10 MB**、内存 **~50 MB**），围绕 **「八股基础 · 算法（LeetCode）· 项目深挖」** 三大核心板块，采用 **原子得分点自测 + 得分点粒度遗忘调度算法 + 模块化本地面试官 `skills/`（对接 `gemini` CLI，兼容 `codex` CLI）**，把刷题、小林 coding 八股蒸馏、面经沉淀、模拟面试与遗忘清零收口在一个轻便工具内。

---

## 一、三大板块与核心功能范围（最终定稿）

### 1. 三大核心板块
1. **📚 八股基础（含小林 coding `xiaolincoder/CS-Base` 辅助）**
   - 支持本地目录关联或一键克隆 `xiaolincoder/CS-Base`（`network/`、`os/`、`mysql/`、`redis/`）；
   - 按章节调用 `distill-xiaolin.md` Skill 一次性蒸馏为带**原子得分点 + 追问链 (`链:`) + 原文图解锚点**的本地 Markdown 卡片，缓存落盘后零延迟反复刷。
2. **💻 算法（LeetCode）**
   - 左侧独立算法区（按题型树组织：`哈希 / 双指针 / 滑窗 / 链表 / 二叉树 / 回溯 / DP / 图论 / 单调栈`），内置 Hot 100 精简题单索引与力扣原题直达链接；
   - 每个题型置顶 1 张 **「模板得分卡」**（如二分边界、背包遍历顺序、单调栈不变量）；
   - 卡片内置 **白板无补全代码框 + 15/20 分钟静默计时器**，支持**快刷口述思路**或**写代码交由算法面试官 Skill 审阅**，记录 `独立 AC / 看提示 AC / 未做出`、耗时与卡壳类型。
3. **🚀 项目深挖**
   - 独立管理个人简历项目（如 `CutSieve`、`硕士课题`），按架构取舍、指标量化、故障复盘组织追问链卡片。

### 2. 入选的 4 项高实用增强功能
- **功能 1 · 面经一键转卡 + 高频自动叠加（`freq + 1`）**：粘贴整段牛客/个人面试复盘文本 → 调 CLI 拆成标准卡片；命中已有相似题时自动给原题 `freq + 1`，让「只看高频」基于真实面经增长。
- **功能 2 · 考前 30 分钟「临阵急救模式」**：一键切极速紧凑视图，仅展示「简历项目追问 + 近 7 天高危易忘得分点（标红）」，上下键速扫热脑，不污染正常复习间隔。
- **功能 3 · 判分顺带「深挖 1 刀」+ 一键入追问链**：每次 AI 判分顺带产出 1 个最致命的二层追问，点击「加入追问链」直接沉淀进对应 `.md` 文件成为下一张联动卡。
- **功能 4 · 轻量「结构化模拟面试模式」**：可选「30 分钟综合模拟（2 八股 + 1 项目 + 1 算法思路）」或专项模拟；配合 Windows 系统自带 `Win + H` 语音听写或打字作答，每题最多深挖 1 刀，结束后生成**模拟面试评分卡**，并将漏掉的得分点直接写回遗忘队列。

### 3. 刻意不做（守住极轻体验）
- 不做 Electron（150 MB+）、不做登录/云端后端、不内嵌重型 Monaco 编辑器与多语言本地 OJ 沙箱、不做高延迟实时语音流对话、不硬塞第三方版权全文进代码库。

---

## 二、核心算法：得分点加权遗忘曲线与调度算法（Rubric-Weighted FSRS-Lite）

传统闪卡只按“整题对/错”排期，无法区分“4 个点答出 3 个但总忘第 2 个”以及“LeetCode 磨 1 小时看提示才 AC”。本系统采用一套**透明、可确定性单测、仅 ~100 行纯 TypeScript** 的统一记忆调度算法，覆盖八股、算法与项目三类卡片。

### 1. 每张卡片的记忆状态向量
- `stability` $S$：记忆稳定性（天），定义为记忆保留率 $R(t)$ 从 `1.0` 衰减到 `0.9` 所需的天数（新卡 $S = 0$）。
- `difficulty` $D \in [1.0, 10.0]$：动态难度系数（新卡初值：八股/项目 `5.0`；LeetCode Easy `3.5` / Medium `5.5` / Hard `7.5`）。
- `rubric_miss_counts[i]`：第 $i$ 条原始得分点的历史累计漏答次数。
- `lapses`：历史彻底遗忘（判错重置）次数。
- `last_reviewed_at`、`due_at`：上次复习时间与下次应复习日期。

### 2. 加权得分率计算（融入易忘点加权 + 算法独立度/超时修正）
设当前卡片有 $N$ 条得分点，每条评定结果 $p_i \in \{1.0\text{ (答出)},\ 0.5\text{ (模糊)},\ 0.0\text{ (漏答)}\}$。
- **易忘点加权**：若第 $i$ 条得分点曾漏答 $\ge 2$ 次（`rubric_miss_counts[i] >= 2`），说明是顽固盲区，权重 $w_i = 1.5$，否则 $w_i = 1.0$：
  $$r_{\text{base}} = \frac{\sum_{i=1}^{N} w_i p_i}{\sum_{i=1}^{N} w_i}$$
- **算法题（LeetCode）修正系数**：
  $$r = r_{\text{base}} \cdot \alpha_{\text{ac}} \cdot \beta_{\text{time}}$$
  其中：
  - 独立度系数 $\alpha_{\text{ac}}$：`独立 AC / 思路完整` = `1.0`，`看提示后 AC` = `0.80`，`未做出 / 核心思路卡死` = `0.45`；
  - 耗时系数 $\beta_{\text{time}}$（仅代码实战计时开启时生效）：未超过目标时间（Easy 15m / Medium 20m / Hard 30m）为 `1.0`，超时则在 `[0.85, 1.0)` 线性轻度衰减，避免“硬磨一小时误判已熟练”。
  - 八股与项目卡直接取 $r = r_{\text{base}}$。

### 3. 记忆稳定性 $S$、难度 $D$ 与下次间隔更新
设距上次复习已过 $\Delta t$ 天，当前估算记忆保留率遵循幂律近似遗忘曲线：
$$R(\Delta t) = 0.9^{\Delta t / \max(S, 1)}$$

提交本次作答后按得分率 $r$ 判定状态并更新：

| 判定区间 | 卡片状态 | 难度 $D'$ 更新 | 稳定性 $S'$ 更新（天） | 错题本与漏点联动 |
| :--- | :---: | :--- | :--- | :--- |
| $r \ge 0.95$ 且无漏点 | **✓ 答对** | $\max(1.0,\ D - 0.35)$ | 新卡 $S'=2$；老卡 $S' = \text{clamp}\big(S \cdot (1.8 + 0.6(1-R)) \cdot (1.15 - 0.04 D'),\ \max(2, S+1),\ S_{\max}\big)$ | 连续答对 2 次自动移出错题本；全部答出的得分点漏答计数衰减 `-1`（下限 0） |
| $0.60 \le r < 0.95$ | **● 有小瑕疵** | $\min(10.0,\ D + 0.30)$ | $S' = \max(1.5,\ 0.65 \cdot S)$（新卡取 `1.5` 天） | 漏掉的得分点 `rubric_miss_counts[i] += 1`，下次高亮 `⚠ 易忘` |
| $r < 0.60$ | **✗ 答错** | $\min(10.0,\ D + 0.90)$ | `lapses += 1`，重置 $S' = 1.0$ 天（次日重刷） | 自动加入错题本；漏答得分点计数 `+1` |

> **间隔上限 $S_{\max}$ 区分**：八股/项目卡默认封顶 **90 天**；LeetCode 算法卡默认封顶 **30 天**（防长时间不写代码手生）。实际增长示例（普通中等卡）：`2 → 5 → 12 → 26 → 55 → 90` 天，越接近遗忘边缘回忆成功（$R$ 越低），巩固增幅越大。

### 4. 今日组卷与「遗忘清零」优先级公式
每次生成「今日复习队列」或「遗忘清零特训」时，计算每张卡的紧迫度得分并降序抽取：
$$\text{Urgency} = 40 \cdot (1 - R_{\text{now}}) + 25 \cdot \mathbb{I}(\text{today} \ge \text{due\_at}) + 15 \cdot \min\big(\max_i \text{rubric\_miss\_counts}[i],\ 3\big) + 10 \cdot \ln(1 + \text{freq}) + 10 \cdot \mathbb{I}(\text{lapses} > 0)$$

- **组卷预设模式**：
  - `日常均衡（10 题）`：5 八股 + 3 算法 + 2 项目（按 Urgency 排序）；
  - `遗忘清零特训`：仅捞取「已逾期 / 错题本 / 存在单条得分点漏答 ≥ 2 次」卡片；
  - `追问链专项`：按 Markdown 内同一 `chain` 的逻辑顺序连续出题；
  - `考前 30 分钟急救`：仅展示高危项目卡 + 近 7 天漏答得分点速览；
  - `模拟面试（1 场）`：按权重抽 2 八股 + 1 项目 + 1 算法，启用考官 Skill 逐题评判并出汇总报告。

---

## 三、模块化本地面试官 `skills/` 体系（对接 `gemini` CLI）

将 AI 角色能力彻底外置为题库目录下的**纯文本 Markdown Skills**（用户可随时微调话术、严格度或目标公司偏好，无需重新打包 `.exe`）：

```text
MyInterviewDeck/
├── skills/                          # 模块化面试官与制卡 Skills（用户可直接编辑）
│   ├── interviewer-bagu.md          # 八股严格考官：抠机制因果与关键词，不吃空话
│   ├── interviewer-algo.md          # 算法白板面试官：审不变量/边界/时空复杂度/卡壳归因
│   ├── interviewer-project.md       # 项目压力面考官：专追 Trade-off、量化数据与真实排障
│   ├── distill-xiaolin.md           # 小林 CS-Base 与乱序面经蒸馏制卡 + 相似题查重
│   └── diagnose-forgetting.md       # 遗忘清零与薄弱点诊断处方
├── cards/
│   ├── 1.八股基础/                   # 手写或由小林蒸馏出的八股卡片
│   ├── 2.算法-LeetCode/             # Hot 100 卡片 + 各类题型模板卡
│   └── 3.项目深挖/                   # CutSieve.md、毕业课题等
├── sources/
│   └── CS-Base/                     # 本地关联或一键克隆的小林 coding 仓库
└── .carddrill/
    └── progress.json                # 原子写入的进度、得分点漏答记录、统计与设置
```

### CLI 调用协议（防幻觉、防卡死、零绑定）
1. **拼装方式**：每次触发 AI 时，由桥接层将 `[对应 skill.md] + [当前题干 & 原始得分点 & 用户作答] + [严格 JSON 输出契约]` 通过标准输入喂给本机 CLI：
   - **默认首选**：`gemini -p "<prompt>" --output-format json`（需本机安装 `@google/gemini-cli`）；
   - **内置备选**：`codex exec --sandbox read-only ...`（本机已就绪，立即可验证全链路）。
2. **统一判分返回契约（JSON Schema）**：
   ```json
   {
     "rubric_results": [
       { "index": 0, "status": "hit", "reason": "准确说出了桶级锁与空桶 CAS" },
       { "index": 1, "status": "missed", "reason": "未提及 volatile 读无锁机制" }
     ],
     "feedback": "整体结构清晰，但漏了读路径无锁和计数分片机制。",
     "follow_up": {
       "question": "ConcurrentHashMap 的 size() 在并发写入时返回的是精确值吗？底层怎么算的？",
       "suggested_points": ["baseCount + CounterCell[] 求和", "无全局锁因此是弱一致性近似值", "扩容/高竞争下退避到 CounterCell"]
     },
     "lc_diagnosis": {
       "time_complexity": "O(n)",
       "space_complexity": "O(n)",
       "stuck_tags": ["边界错"]
     }
   }
   ```
3. **容错与可控性**：
   - CLI 返回后，前端**自动勾选对应得分点并预览新状态/下次复习日期**，但始终允许你手动微调任意一条后再按 `Enter` 确认入库；
   - 若超时（默认 30s）或 JSON 校验失败，即时提示并无缝回退到手动勾选，绝不阻塞刷题。

---

## 四、技术架构与「一键安装」发版方案

```mermaid
flowchart LR
    UI["Vue 3 + TypeScript 三栏工作台<br/>八股 · 算法 · 项目 · 模拟面试 · 考前急救 · 统计诊断"]
    Engine["纯 TS 领域内核（100% 可单测）<br/>MD卡片解析 · Rubric-Weighted FSRS-Lite · 组卷 · 全文检索"]
    Bridge["PlatformBridge 抽象层"]
    Tauri["Tauri 2 极薄 Rust 壳 (~120行)<br/>文件读写 · 调用 gemini/codex CLI · 同步小林 CS-Base"]
    Web["Web Dev Fallback<br/>浏览器调试用内存/IndexedDB 模拟"]

    UI --> Engine --> Bridge
    Bridge -->|"桌面 .exe 运行"| Tauri
    Bridge -->|"npm run dev 调试"| Web
```

- **本机环境实测**：已有 `Node.js`、`Edge WebView2`、`codex` CLI；暂无 `gemini` CLI 与 `Rust/MSVC`。
- **一键安装方案**：
  - 核心工程建在 `C:\Users\13286\.gemini\antigravity\scratch\CardDrill`；
  - 配置 Tauri 2 NSIS 中文一键安装器 + **GitHub Actions `windows-latest` 自动构建工作流**，推代码 3 分钟即产出 **~6–10 MB `CardDrill-Setup.exe`**，下载双击即可安装到桌面与开始菜单（零本机 Rust 安装负担）。

---

## 五、分阶段实施路线

1. **阶段 1 · 核心三栏桌面工作台 + 调度算法引擎（先能顺畅开刷）**
   - 搭建 `Vue 3 + TypeScript + Vite + Tauri 2` 骨架；
   - 落地：Markdown 卡片解析器（支持八股 / 算法 / 项目三类卡片 + `chain` 追问链 + `freq`）、**Rubric-Weighted FSRS-Lite 算法与完整单测**、三栏高密度 UI、6 套护眼主题、全键盘盲操、`考前 30 分钟急救模式`、LeetCode 白板计时器与模板卡；
   - 内置开箱示范库（后端高频八股 + `CutSieve` 项目追问链 + LeetCode Hot 100 精简题单索引与 20 道完整模板/高频题 + 5 份开箱 `skills/*.md`）。
2. **阶段 2 · `gemini / codex` CLI 桥接 + 小林蒸馏 + 面经转卡 + 轻量模拟面试**
   - 补齐 Tauri 2 Rust 壳 CLI 调用、严格 JSON 校验与超时回退；
   - 接入：**单题 AI 考官判分 + 深挖 1 刀一键入追问链**、**面经一键转卡 + 相似题 `freq+1`**、**小林 `CS-Base` 目录挂载与按章蒸馏**、**30 分钟结构化模拟面试模式**。
3. **阶段 3 · 统计与遗忘诊断页 + GitHub Actions 自动出 `Setup.exe`**
   - 落地「统计与诊断」页（热力图、三板块掌握度、易忘得分点 Top 榜、LeetCode 卡壳矩阵、一键 CLI 遗忘清零处方）；
   - 配置 NSIS 中文安装器与 GitHub Actions 自动产出 `CardDrill-Setup.exe`，同步本地全量单测与 E2E 界面验收。
