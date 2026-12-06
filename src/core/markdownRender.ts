const escape = (s: string) => s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;')
function inline(s: string): string {
  const tokens: string[] = []
  const placeholder = (html: string) => { tokens.push(html); return '\u0000'+(tokens.length-1)+'\u0000' }
  s = s.replace(/\u0000/g,'').replace(/`([^`]+)`/g,(_,c)=>placeholder('<code>'+escape(c)+'</code>'))
  s = s.replace(/\[([^\]\n]+)\]\((https:\/\/[^\s()<>"]+)\)/g,(_,label,url)=> {
    try { if (new URL(url).protocol === 'https:') return placeholder('<a href="'+escape(url)+'" target="_blank" rel="noopener noreferrer">'+escape(label)+'</a>') } catch {}
    return label
  })
  return escape(s).replace(/\*\*([^*]+)\*\*/g,'<strong>$1</strong>').replace(/\u0000(\d+)\u0000/g,(_,i)=>tokens[Number(i)])
}
export function renderSafeMarkdown(md: string): string {
  const lines = md.replace(/\r\n/g,'\n').split('\n'), out: string[] = []
  let list: 'ul'|'ol'|undefined, code: string[]|undefined
  const closeList = () => { if(list) out.push('</'+list+'>'); list=undefined }
  for (const line of lines) {
    if (/^\s*```/.test(line)) { closeList(); if(code) {out.push('<pre><code>'+escape(code.join('\n'))+'</code></pre>');code=undefined} else code=[]; continue }
    if(code) {code.push(line);continue}
    const item = line.match(/^\s*(?:([-*+])|\d+\.)\s+(.+)$/)
    if(item) { const kind=item[1]?'ul':'ol'; if(list!==kind){closeList();list=kind;out.push('<'+kind+'>')}out.push('<li>'+inline(item[2])+'</li>');continue }
    closeList()
    const heading = line.match(/^(#{2,3})\s+(.+)$/)
    if(heading) out.push('<h'+heading[1].length+'>'+inline(heading[2])+'</h'+heading[1].length+'>')
    else if(/^>\s?/.test(line)) out.push('<blockquote>'+inline(line.replace(/^>\s?/,''))+'</blockquote>')
    else if(line.trim()) out.push('<p>'+inline(line)+'</p>')
  }
  closeList()
  if(code) out.push('<pre><code>'+escape(code.join('\n'))+'</code></pre>')
  return out.join('\n')
}
