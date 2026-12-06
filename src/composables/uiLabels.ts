import type { CardPillar, MasteryStatus, RoundPreset, StuckTag, SkillId, ThemeId } from '../core'

export const pillarLabels: Record<CardPillar, string> = { bagu: '八股基础', leetcode: '算法 LeetCode', project: '项目深挖' }
export const statusLabels: Record<MasteryStatus, string> = { wrong: '答错', fuzzy: '有小瑕疵', mastered: '答对', unseen: '未掌握' }
export const statusSymbols: Record<MasteryStatus, string> = { wrong: '✗', fuzzy: '●', mastered: '✓', unseen: '○' }
export const presetLabels: Record<RoundPreset, string> = {
  balanced: '日常均衡 10题', due_and_wrong: '复习队列', forgetting_clear: '遗忘清零',
  wrong_book: '错题本', bagu_only: '只刷八股', leetcode_only: '只刷算法', project_only: '只刷项目', chain: '追问链专项', custom: '自选题目'
}
export const themes: { id: ThemeId; name: string }[] = [
  { id: 'auto', name: '自动' }, { id: 'light', name: '浅色' }, { id: 'dark', name: '深色' },
  { id: 'warm', name: '暖色' }, { id: 'reader', name: '阅读' }, { id: 'reader-dark', name: '夜读' }
]
export const stuckTags: StuckTag[] = ['无思路', '转移方程', '边界错', '超时TLE', '复杂度不优', '数据结构选错']
export const skillIds: SkillId[] = ['interviewer-bagu', 'interviewer-algo', 'interviewer-project', 'distill-xiaolin', 'diagnose-forgetting']
export function localDay(date = new Date()) {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-')
}
export const formatTime = (seconds: number) => `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${(seconds % 60).toString().padStart(2, '0')}`
