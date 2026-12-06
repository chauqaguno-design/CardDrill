import type { Card, CardPillar, DistilledCardDraft, MarkdownFileEntry, LeetCodeDifficulty, RelatedLink } from './types'

const normalize = (value: string) => value.replace(/\\/g, '/')
const slug = (s: string) => s.trim().replace(/\s+/g, '-')
function hashOf(text: string) {
  let hash = 2166136261
  for (const c of text.trim()) hash = Math.imul(hash ^ c.charCodeAt(0), 16777619)
  return (hash >>> 0).toString(36)
}
function stableId(path: string, title: string) {
  return 'card-' + hashOf(title) + '-' + hashOf(path)
}
function splitTitle(heading: string) {
  const text = heading.trim()
  const bracket = text.match(/^\[([^\]]+)\]\s+(.+)$/)
  const explicit = bracket ?? text.match(/^((?:LC-\d+|[\w\p{Script=Han}]+(?:-[\w\p{Script=Han}]+)*-\d+))\s*[.、:：\-]?\s+(.+)$/u)
  return { id: explicit?.[1], title: explicit?.[2] ?? text }
}
function metadata(text: string) {
  const result: Record<string, string> = {}
  for (const line of text.split('\n')) {
    const m = line.match(/^\s*(?:-\s+)?([\w-]+|链|频次|来源|前置|关联)\s*[:：]\s*(.*?)\s*$/)
    if (m) result[m[1].toLowerCase()] = m[2].replace(/^(['"])(.*)\1$/, '$2')
  }
  return result
}
const list = (s = '') => s.replace(/^\[|\]$/g, '').split(/[,，、]/).map(x => x.trim().replace(/^['"]|['"]$/g, '')).filter(Boolean)
function relatedList(s = ''): RelatedLink[] {
  return s.replace(/^\[|\]$/g, '').split(/[,，;；]/).map(item => item.trim()).filter(Boolean).map(item => {
    const [rawId, ...rest] = item.split('|')
    const id = rawId.trim().replace(/^['"]|['"]$/g, '')
    const reason = rest.join('|').trim() || undefined
    return { id, ...(reason ? { reason } : {}) }
  }).filter(x => !!x.id)
}
const freqValue = (value: unknown) => Number.isFinite(Number(value)) ? Math.max(1, Math.round(Number(value))) : 1
// Keep character offsets intact so card/section slicing does not treat headings
// inside code fences as structural Markdown headings.
function outsideFences(content: string) {
  let fence: string | undefined
  return content.split('\n').map(line => {
    const marker = line.match(/^\s*(`{3,}|~{3,})/)?.[1]
    if (!fence && marker) { fence = marker; return ' '.repeat(line.length) }
    if (fence) {
      if (marker && marker[0] === fence[0] && marker.length >= fence.length) fence = undefined
      return ' '.repeat(line.length)
    }
    return line
  }).join('\n')
}

export function parseDeckFiles(files: MarkdownFileEntry[]): Card[] {
  const cards: Card[] = []
  for (const file of files) {
    const sourcePath = normalize(file.relativePath)
    if (!/(^|\/)cards\//.test(sourcePath) && !/^[123]\./.test(sourcePath)) continue
    const parts = sourcePath.replace(/^.*?cards\//, '').split('/')
    const section = parts[0]
    const categoryDefault = parts.at(-1)!.replace(/\.md$/i, '')
    const pillar: CardPillar = /^2\.|算法|leetcode/i.test(section) ? 'leetcode' : /^3\.|项目/.test(section) ? 'project' : 'bagu'
    const content = file.content.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n')
    const front = metadata(content.match(/^---\n([\s\S]*?)\n---/)?.[1] ?? '')
    const headings = [...outsideFences(content).matchAll(/^##[ \t]+(.+?)[ \t]*$/gm)]
    for (let i = 0; i < headings.length; i++) {
      const h = headings[i]
      const block = content.slice(h.index! + h[0].length, headings[i + 1]?.index ?? content.length)
      const sections = [...outsideFences(block).matchAll(/^###[ \t]+(.+)$/gm)]
      const meta = metadata(block.slice(0, sections[0]?.index ?? block.length))
      const { id, title } = splitTitle(h[1])
      const chunks = sections.map((s, idx) => ({ name: s[1].trim(), body: block.slice(s.index! + s[0].length, sections[idx + 1]?.index ?? block.length).trim() }))
      const rubric = (chunks.find(s => /得分点|评分|rubric/i.test(s.name))?.body ?? '').split('\n').map(l => l.match(/^\s*(?:[-*+]\s+|\d+[.、)]\s*)(?:\[[ xX]\]\s*)?(.+)$/)?.[1]?.trim()).filter((x): x is string => !!x)
      if (!rubric.length) continue
      const type = meta.type ?? front.type
      const difficulty = meta.difficulty as LeetCodeDifficulty
      cards.push({
        id: meta.id || id || stableId(sourcePath, title), title,
        pillar: type === 'leetcode' || type === 'bagu' || type === 'project' ? type : pillar,
        section, category: meta.category || front.project || front.category || categoryDefault,
        categorySubtitle: front.subtitle, chain: meta.chain || meta['链'],
        freq: freqValue(meta.freq || meta['频次'] || 1), tags: list(meta.tags),
        rubric, answer: (()=>{const s=sections.find(s=>/完整答案|参考答案|answer/i.test(s[1]));return s ? block.slice(s.index!+s[0].length).trim() : ''})(),
        sourcePath, sourceRef: meta.source_ref || meta.source || meta['来源'],
        ...(list(meta.prereq || meta.prereqs || meta['前置']).length ? { prereqs: list(meta.prereq || meta.prereqs || meta['前置']) } : {}),
        ...(relatedList(meta.related || meta['关联']).length ? { related: relatedList(meta.related || meta['关联']) } : {}),
        difficulty: ['Easy', 'Medium', 'Hard'].includes(difficulty) ? difficulty : undefined,
        lcSlug: meta.lc_slug, isTemplate: meta.is_template === 'true', orderInFile: i,
      })
    }
  }
  return cards
}

export function serializeCardToMarkdown(draft: DistilledCardDraft): string {
  const oneLine = (s: string) => s.replace(/[\r\n]+/g, ' ').trim()
  const lines = [
    '## ' + oneLine(draft.title),
    ...(draft.id ? ['- id: ' + oneLine(draft.id)] : []),
    '- type: ' + draft.pillar, '- category: ' + oneLine(draft.category),
    ...(draft.chain ? ['- chain: ' + oneLine(draft.chain)] : []),
    '- freq: ' + freqValue(draft.freq ?? 1),
    ...(draft.tags.length ? ['- tags: ' + draft.tags.map(oneLine).join(', ')] : []),
    ...(draft.difficulty ? ['- difficulty: ' + draft.difficulty] : []),
    ...(draft.lcSlug ? ['- lc_slug: ' + oneLine(draft.lcSlug)] : []),
    ...(draft.sourceRef ? ['- source_ref: ' + oneLine(draft.sourceRef)] : []),
    ...(draft.prereqs?.length ? ['- prereq: ' + draft.prereqs.map(oneLine).join(', ')] : []),
    ...(draft.related?.length ? ['- related: ' + draft.related.map(r => oneLine(r.id) + (r.reason ? '|' + oneLine(r.reason) : '')).join(', ')] : []),
    '', '### 得分点', ...draft.rubric.map(p => '- ' + oneLine(p)), '', '### 完整答案', draft.answer.trim(), '',
  ]
  return lines.join('\n')
}
export function appendCardToMarkdown(existingContent: string, draft: DistilledCardDraft): string {
  return [existingContent.trimEnd(), serializeCardToMarkdown(draft)].filter(Boolean).join('\n\n')
}
export function bumpCardFreqInMarkdown(existingContent: string, cardId: string, delta = 1): { content: string; bumped: boolean } {
  const newline = existingContent.includes('\r\n') ? '\r\n' : '\n'
  const content = existingContent.replace(/\r\n/g, '\n')
  const headings = [...outsideFences(content).matchAll(/^##[ \t]+(.+?)[ \t]*$/gm)]
  for (let i = 0; i < headings.length; i++) {
    const start = headings[i].index!, end = headings[i + 1]?.index ?? content.length
    const block = content.slice(start, end)
    const headerEnd = block.indexOf('\n### ')
    let header = headerEnd < 0 ? block : block.slice(0, headerEnd)
    const meta = metadata(header)
    const {id,title} = splitTitle(headings[i][1])
    if (meta.id !== cardId && id !== cardId && !(!meta.id && !id && cardId.startsWith('card-' + hashOf(title) + '-'))) continue
    const freq = freqValue(freqValue(meta.freq || meta['频次'] || 1) + (Number.isFinite(delta) ? delta : 0))
    if (/^\s*-\s*(?:freq|频次)\s*[:：]/m.test(header)) header = header.replace(/^([ \t]*-\s*(?:freq|频次)\s*[:：][ \t]*)[^\n]+/m, (_, prefix) => prefix + freq)
    else header = header.trimEnd() + '\n- freq: ' + freq + '\n'
    return { content: (content.slice(0, start) + header + (headerEnd < 0 ? '' : block.slice(headerEnd)) + content.slice(end)).replace(/\n/g, newline), bumped: true }
  }
  return { content: existingContent, bumped: false }
}
