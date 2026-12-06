const escape = (s: string) => s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;')

function formatMath(expr: string): string {
  let t = escape(expr.trim())
  t = t.replace(/\\approx/g, '≈').replace(/\\times/g, '×').replace(/\\cdot/g, '·')
    .replace(/\\leq?/g, '≤').replace(/\\geq?/g, '≥').replace(/\\neq?/g, '≠')
    .replace(/\\infty/g, '∞').replace(/\\log/g, 'log').replace(/\\ln/g, 'ln')
    .replace(/\\sqrt\{([^}]+)\}/g, '√($1)')
    .replace(/\^\{([^}]+)\}/g, '<sup>$1</sup>')
    .replace(/\^([A-Za-z0-9]+)/g, '<sup>$1</sup>')
    .replace(/_\{([^}]+)\}/g, '<sub>$1</sub>')
  return '<span class="md-math">' + t + '</span>'
}

function inline(s: string): string {
  const tokens: string[] = []
  const placeholder = (html: string) => { tokens.push(html); return '\u0000' + (tokens.length - 1) + '\u0000' }
  s = s.replace(/\u0000/g, '').replace(/`([^`]+)`/g, (_, c) => placeholder('<code>' + escape(c) + '</code>'))
  s = s.replace(/\[([^\]\n]+)\]\((https:\/\/[^\s()<>"]+)\)/g, (_, label, url) => {
    try { if (new URL(url).protocol === 'https:') return placeholder('<a href="' + escape(url) + '" target="_blank" rel="noopener noreferrer">' + escape(label) + '</a>') } catch {}
    return label
  })
  s = s.replace(/\$([^\s$][^$\n]*?[^\s$]|\S)\$/g, (m, expr) => {
    if (/^\d+(?:[.,]\d+)?$/.test(expr)) return m
    return placeholder(formatMath(expr))
  })
  return escape(s)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\u0000(\d+)\u0000/g, (_, i) => tokens[Number(i)])
}

export function renderSafeInline(s: string): string {
  return inline(s)
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '')
  const cells: string[] = []
  let cur = ''
  for (let i = 0; i < trimmed.length; i++) {
    if (trimmed[i] === '\\' && trimmed[i + 1] === '|') { cur += '|'; i++ }
    else if (trimmed[i] === '|') { cells.push(cur.trim()); cur = '' }
    else cur += trimmed[i]
  }
  cells.push(cur.trim())
  return cells
}

const isTableRow = (line: string) => /^\s*\|.+\|\s*$/.test(line)
const isTableSeparator = (line: string) => /^\s*\|(?:\s*:?-{3,}:?\s*\|)+\s*$/.test(line)

function parseAlignments(line: string): ('left' | 'center' | 'right' | '')[] {
  return splitTableRow(line).map(cell => {
    const left = cell.startsWith(':'), right = cell.endsWith(':')
    return left && right ? 'center' : right ? 'right' : left ? 'left' : ''
  })
}

export function renderSafeMarkdown(md: string): string {
  const lines = md.replace(/\r\n/g, '\n').split('\n'), out: string[] = []
  let list: 'ul' | 'ol' | undefined
  let code: { lang: string; lines: string[] } | undefined
  const closeList = () => { if (list) out.push('</' + list + '>'); list = undefined }
  const flushCode = () => {
    if (!code) return
    const attr = code.lang ? ` data-lang="${escape(code.lang)}"` : ''
    out.push(`<pre${attr}><code>${escape(code.lines.join('\n'))}</code></pre>`)
    code = undefined
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const fence = line.match(/^\s*```([A-Za-z0-9_+-]*)\s*$/)
    if (fence) {
      closeList()
      if (code) flushCode()
      else code = { lang: fence[1] || '', lines: [] }
      continue
    }
    if (code) { code.lines.push(line); continue }

    if (isTableRow(line) && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      closeList()
      const headers = splitTableRow(line)
      const aligns = parseAlignments(lines[i + 1])
      const rows: string[][] = []
      i += 2
      while (i < lines.length && isTableRow(lines[i])) {
        rows.push(splitTableRow(lines[i]))
        i++
      }
      i--
      const styleFor = (idx: number) => aligns[idx] ? ` style="text-align:${aligns[idx]}"` : ''
      const thead = '<thead><tr>' + headers.map((h, idx) => `<th${styleFor(idx)}>${inline(h)}</th>`).join('') + '</tr></thead>'
      const tbody = '<tbody>' + rows.map(r => '<tr>' + headers.map((_, idx) => `<td${styleFor(idx)}>${inline(r[idx] ?? '')}</td>`).join('') + '</tr>').join('') + '</tbody>'
      out.push(`<div class="md-table-wrap"><table class="md-table">${thead}${tbody}</table></div>`)
      continue
    }

    const item = line.match(/^\s*(?:([-*+])|\d+\.)\s+(.+)$/)
    if (item) {
      const kind = item[1] ? 'ul' : 'ol'
      if (list !== kind) { closeList(); list = kind; out.push('<' + kind + '>') }
      out.push('<li>' + inline(item[2]) + '</li>')
      continue
    }
    closeList()

    const heading = line.match(/^(#{2,4})\s+(.+)$/)
    if (heading) out.push(`<h${heading[1].length}>${inline(heading[2])}</h${heading[1].length}>`)
    else if (/^>\s?/.test(line)) {
      const body = line.replace(/^>\s?/, '')
      if (/^💡/.test(body)) out.push(`<blockquote class="callout tip">${inline(body)}</blockquote>`)
      else if (/^⚠️?/.test(body)) out.push(`<blockquote class="callout warn">${inline(body)}</blockquote>`)
      else out.push(`<blockquote>${inline(body)}</blockquote>`)
    } else if (line.trim()) out.push('<p>' + inline(line) + '</p>')
  }

  closeList()
  flushCode()
  return out.join('\n')
}
