import type { CardPillar, CliProvider, MasteryStatus, RoundPreset, StuckTag, SkillId, ThemeId, ThinkingEffort } from '../core'

export const providerLabels: Record<CliProvider, string> = {
  agy: 'Antigravity (agy)',
  codex: 'Codex CLI',
  gemini: 'Gemini CLI (旧)'
}

export const pillarLabels: Record<CardPillar, string> = { bagu: '八股基础', leetcode: '算法 LeetCode', project: '项目深挖' }
export const statusLabels: Record<MasteryStatus, string> = { wrong: '答错', fuzzy: '有小瑕疵', mastered: '答对', unseen: '未掌握' }
export const statusSymbols: Record<MasteryStatus, string> = { wrong: '✗', fuzzy: '●', mastered: '✓', unseen: '○' }
export const presetLabels: Record<RoundPreset, string> = {
  due_and_wrong: '智能抽 10 题（遗忘优先）',
  chapter_order: '按章节顺序全刷',
  forgetting_clear: '遗忘清零特训',
  wrong_book: '仅刷错题本',
  bagu_only: '八股智能 10 题',
  leetcode_only: '算法智能 10 题',
  project_only: '项目智能 10 题',
  chain: '追问链顺序专项',
  balanced: '三板块综合 10 题',
  custom: '自选题目'
}
export const themes: { id: ThemeId; name: string }[] = [
  { id: 'auto', name: '自动' }, { id: 'light', name: '浅色' }, { id: 'dark', name: '深色' },
  { id: 'warm', name: '暖色' }, { id: 'reader', name: '阅读' }, { id: 'reader-dark', name: '夜读' }
]
export const stuckTags: StuckTag[] = ['无思路', '转移方程', '边界错', '超时TLE', '复杂度不优', '数据结构选错']
export const skillIds: SkillId[] = ['interviewer-bagu', 'interviewer-algo', 'interviewer-project', 'distill-xiaolin', 'diagnose-forgetting', 'plan-daily', 'tutor-bagu', 'qa-assistant']
export const stageLabels = { learn: '新学', review: '复习', consolidate: '巩固', mixed: '混合' } as const
export const modelPresets: Record<CliProvider, ReadonlyArray<{ id: string; label: string }>> = {
  agy: [
    { id: '', label: '自动（跟随 agy 默认模型）' },
    { id: 'Gemini 4 Hydrogen', label: 'Gemini 4 Hydrogen · 极速轻量（日常判分/快问）' },
    { id: 'Gemini 4 Neon', label: 'Gemini 4 Neon · 均衡主力（AI 精讲/深度问答）' },
    { id: 'Gemini 4 Carbon', label: 'Gemini 4 Carbon · 最高深度推理' },
    { id: 'Orchestrator (Neon)', label: 'Orchestrator (Neon) · 规划+执行协同' },
    { id: 'Orchestrator (Carbon)', label: 'Orchestrator (Carbon) · 深度协同' },
    { id: 'Claude Sonnet 5.5', label: 'Claude Sonnet 5.5 (thinking)' },
    { id: 'Claude Opus 5.5', label: 'Claude Opus 5.5 (thinking)' }
  ],
  codex: [
    { id: '', label: '自动（跟随 CLI 默认）' },
    { id: 'gpt-5.4', label: 'gpt-5.4' },
    { id: 'gpt-5.3-codex', label: 'gpt-5.3-codex' },
    { id: 'o4-mini', label: 'o4-mini · 快速' }
  ],
  gemini: [
    { id: '', label: '自动（跟随 CLI 默认 / auto）' },
    { id: 'gemini-3.8-flash', label: 'gemini-3.8-flash · 最新 Flash' },
    { id: 'gemini-3.5-flash', label: 'gemini-3.5-flash · 默认高速' },
    { id: 'gemini-3.1-pro-preview', label: 'gemini-3.1-pro-preview · 深度推理' },
    { id: 'gemini-3.1-flash-lite', label: 'gemini-3.1-flash-lite · 超轻省流' },
    { id: 'gemini-2.5-pro', label: 'gemini-2.5-pro · 经典 Pro' }
  ]
}
export const thinkingLevels: { id: ThinkingEffort; label: string; short: string }[] = [
  { id: 'auto', label: '自动（跟随模型默认）', short: '默认思考' },
  { id: 'low', label: '低 low（日常判分 / 快问快答）', short: '低思考' },
  { id: 'medium', label: '中 medium（均衡速度与深度）', short: '中思考' },
  { id: 'high', label: '高 high（AI 精讲 / 架构深挖）', short: '高思考' },
  { id: 'xhigh', label: '极高 xhigh（复杂系统设计 / 深度推理）', short: '极高' },
  { id: 'max', label: '极限 max（仅 agy 支持模型）', short: '极限 max' },
  { id: 'off', label: '极速关闭（旧 Gemini 2.5 专用）', short: '极速' }
]
export function localDay(date = new Date()) {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-')
}
export const formatTime = (seconds: number) => `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${(seconds % 60).toString().padStart(2, '0')}`
