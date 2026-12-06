import type { CardPillar, MasteryStatus, RoundPreset, StuckTag, SkillId, ThemeId } from '../core'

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
export const skillIds: SkillId[] = ['interviewer-bagu', 'interviewer-algo', 'interviewer-project', 'distill-xiaolin', 'diagnose-forgetting', 'plan-daily']
export const stageLabels = { learn: '新学', review: '复习', consolidate: '巩固', mixed: '混合' } as const
export function localDay(date = new Date()) {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-')
}
export const formatTime = (seconds: number) => `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${(seconds % 60).toString().padStart(2, '0')}`
