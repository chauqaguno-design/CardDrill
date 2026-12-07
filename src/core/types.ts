/**
 * Shared domain contracts for CardDrill (简卡).
 * Strictly shared between Core Engine, PlatformBridge (Tauri/Web), and Vue 3 UI.
 */

export type CardPillar = 'bagu' | 'leetcode' | 'project'
export type MasteryStatus = 'unseen' | 'wrong' | 'fuzzy' | 'mastered'
export type RubricMark = 'hit' | 'fuzzy' | 'missed'
export type ThemeId = 'auto' | 'light' | 'dark' | 'warm' | 'reader' | 'reader-dark'
export type CliProvider = 'agy' | 'gemini' | 'codex'
export type ThinkingEffort = 'auto' | 'off' | 'low' | 'medium' | 'high' | 'xhigh' | 'max'
export type LeetCodeDifficulty = 'Easy' | 'Medium' | 'Hard'
export type LeetCodeAcMode = 'independent' | 'with_hint' | 'failed'
export type StuckTag = '无思路' | '转移方程' | '边界错' | '超时TLE' | '复杂度不优' | '数据结构选错'

export type SkillId =
  | 'interviewer-bagu'
  | 'interviewer-algo'
  | 'interviewer-project'
  | 'distill-xiaolin'
  | 'diagnose-forgetting'
  | 'plan-daily'
  | 'tutor-bagu'
  | 'qa-assistant'

export interface TutorLesson {
  analogy: string
  coreSteps: string[]
  pitfalls: string[]
  mnemonic: string
  checkQuestion: string
  checkAnswer: string
}

export interface QaSuggestedCard {
  title: string
  category: string
  chain?: string
  rubric: string[]
  answer: string
}

export interface QaAnswerResult {
  answerMarkdown: string
  citedCardIds: string[]
  suggestedFlashcard?: QaSuggestedCard
}

export interface QaBankEntry {
  id: string
  askedAt: string
  question: string
  answerMarkdown: string
  citedCardIds: string[]
  contextCardId?: string
  category?: string
  modelUsed?: string
  convertedCardId?: string
  suggestedFlashcard?: QaSuggestedCard
}

export type LearningStage = 'learn' | 'review' | 'consolidate'

export interface RelatedLink {
  id: string
  reason?: string
}

export interface DailyPlanQuotas {
  baguLearn: number
  baguReviewCap: number
  leetcode: number
  project: number
  focusCategory?: string
}

export interface DailyPlanBlock {
  id: string
  title: string
  pillar: CardPillar
  stage: LearningStage | 'mixed'
  cardIds: string[]
  rationale?: string
}

export interface DailyPlan {
  date: string
  quotas: DailyPlanQuotas
  blocks: DailyPlanBlock[]
  summary: string
  aiRationale?: string
  adaptedBy: 'algorithm' | 'agy' | 'gemini' | 'codex'
  updatedAt: string
}

export interface DailyPlanAdaptation {
  summary: string
  rationale: string
  focusCategory?: string
  adjustedQuotas: DailyPlanQuotas
  priorityCardIds: string[]
}

export interface Card {
  /** Stable ID, e.g. 后端-Java-19, LC-146, CS-01 */
  id: string
  title: string
  pillar: CardPillar
  /** Top-level category folder, e.g. "1. 八股基础", "2. 算法-LeetCode", "3. 项目深挖" */
  section: string
  /** Sub-category / file title or project name, e.g. "1.1 Java基础与并发", "动态规划", "CutSieve" */
  category: string
  /** Optional subtitle for project decks */
  categorySubtitle?: string
  /** Follow-up question chain name (rendered as 链: xxx in sidebar) */
  chain?: string
  /** Frequency seen in interviews; >= 2 counts as 高频 */
  freq: number
  tags: string[]
  /** Atomic scoring points */
  rubric: string[]
  /** Collapsible full Markdown answer */
  answer: string
  /** Source file relative path inside deck */
  sourcePath: string
  /** Optional source attribution, e.g. "小林CS-Base/mysql/mvcc.md" */
  sourceRef?: string
  /** Ordered prerequisite card IDs to learn before this card */
  prereqs?: string[]
  /** Same-domain or cross-domain linked cards with brief rationale */
  related?: RelatedLink[]
  /** LeetCode-specific fields */
  difficulty?: LeetCodeDifficulty
  lcSlug?: string
  isTemplate?: boolean
  /** Original order index inside source file (preserves chain ordering) */
  orderInFile: number
}

export interface ReviewHistoryEntry {
  at: string // ISO timestamp
  score: number
  maxScore: number
  weightedRatio: number
  statusAfter: MasteryStatus
  mode: 'manual' | 'agy_cli' | 'gemini_cli' | 'codex_cli' | 'mock_interview'
  marks: RubricMark[]
  lcAc?: LeetCodeAcMode
  lcMinutes?: number
  stuckTags?: StuckTag[]
}

export interface LeetCodeProgressMeta {
  lastAc: LeetCodeAcMode
  lastMinutes?: number
  stuckTags: StuckTag[]
  lastCode?: string
}

export interface CardProgress {
  status: MasteryStatus
  /** Memory stability S (days until R drops to 0.9) */
  stability: number
  /** Dynamic difficulty D in [1.0, 10.0] */
  difficulty: number
  streak: number
  lapses: number
  inWrongBook: boolean
  intervalDays: number
  lastReviewedAt?: string
  dueAt?: string // YYYY-MM-DD
  lastScore: number
  maxScore: number
  /** Per-rubric historical miss counts */
  rubricMissCounts: number[]
  history: ReviewHistoryEntry[]
  lcMeta?: LeetCodeProgressMeta
  /** Personal focus star & custom mnemonic note */
  starred?: boolean
  note?: string
}

export interface AppSettings {
  theme: ThemeId
  fontScale: number // 85..130, default 100
  roundSize: number // default 10
  cliProvider: CliProvider
  cliModel?: string
  cliThinking?: ThinkingEffort
  customCliPath?: string
  deckDir?: string
  xiaolinDir?: string
  dailyQuotas?: DailyPlanQuotas
  onboardingDismissed?: boolean
}

export interface ProgressStore {
  version: 1
  updatedAt: string
  cards: Record<string, CardProgress>
  settings: AppSettings
  /** Daily review counts keyed by YYYY-MM-DD */
  dailyActivity: Record<string, number>
  /** Cached adaptive daily study plan */
  dailyPlan?: DailyPlan
  /** Persistent Q&A question bank from AI assistant */
  qaBank?: QaBankEntry[]
}

export interface MarkdownFileEntry {
  relativePath: string
  content: string
}

export interface DeckSnapshot {
  syncedAt: string
  deckDirLabel: string
  files: MarkdownFileEntry[]
  skills: Record<SkillId, string>
  xiaolinChapters: string[]
}

export type RoundPreset =
  | 'balanced'
  | 'due_and_wrong'
  | 'forgetting_clear'
  | 'wrong_book'
  | 'bagu_only'
  | 'leetcode_only'
  | 'project_only'
  | 'chapter_order'
  | 'chain'
  | 'custom'

export interface CliJudgeRubricItem {
  index: number
  status: RubricMark
  reason: string
}

export interface CliFollowUp {
  question: string
  suggestedPoints: string[]
}

export interface CliJudgeResult {
  rubricResults: CliJudgeRubricItem[]
  feedback: string
  /** Optional spoken transcript restored from audio answer */
  transcript?: string
  /** Optional speaking pace / clarity / pause feedback for voice answers */
  deliveryFeedback?: string
  followUp?: CliFollowUp
  lcDiagnosis?: {
    timeComplexity?: string
    spaceComplexity?: string
    stuckTags?: StuckTag[]
  }
}

export interface DistilledCardDraft {
  id?: string
  title: string
  pillar: CardPillar
  category: string
  chain?: string
  freq?: number
  tags: string[]
  rubric: string[]
  answer: string
  /** Optional source chapter / diagram anchor retained when distilling notes. */
  sourceRef?: string
  prereqs?: string[]
  related?: RelatedLink[]
  difficulty?: LeetCodeDifficulty
  lcSlug?: string
  matchedExistingCardId?: string
}

export interface ForgettingDiagnosis {
  summary: string
  weakAreas: Array<{ area: string; reason: string; action: string }>
  priorityCardIds: string[]
  todayPlan: string
}

export interface CliAvailability {
  agy: boolean
  gemini: boolean
  codex: boolean
  mode: 'tauri' | 'lan-bridge' | 'web-dev' | 'web-static'
}

export interface PlatformBridge {
  readonly isDesktop: boolean
  loadDeck(): Promise<DeckSnapshot>
  loadProgress(): Promise<ProgressStore>
  saveProgress(store: ProgressStore): Promise<void>
  pickDeckDirectory(): Promise<string | null>
  pickXiaolinDirectory(): Promise<string | null>
  syncXiaolinRepo(targetDir?: string): Promise<{ ok: boolean; path?: string; message: string }>
  readXiaolinFile(relativePath: string): Promise<string>
  saveMarkdownFile(relativePath: string, content: string): Promise<void>
  saveSkill(skillId: SkillId, content: string): Promise<void>
  checkCliStatus(): Promise<CliAvailability>
  runCliPrompt(
    provider: CliProvider,
    prompt: string,
    timeoutMs?: number,
    options?: { audioBase64?: string; model?: string; thinking?: ThinkingEffort }
  ): Promise<{ ok: boolean; raw: string; error?: string }>
  openExternalUrl(url: string): Promise<void>
}
