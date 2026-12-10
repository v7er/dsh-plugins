function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function inline(value: string): string {
  const tokens: string[] = []
  const keep = (html: string): string => {
    const index = tokens.push(html) - 1
    return `\u0000${index}\u0000`
  }

  let text = value.replace(/`([^`\n]+)`/g, (_match, code: string) => keep(`<span class="md-code">\`${code}\`</span>`))
  text = text.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_match, alt: string, src: string) => keep(`<span class="md-link">![${alt}](${src})</span>`))
  text = text.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_match, label: string, href: string) => keep(`<span class="md-link">[${label}](${href})</span>`))
  text = text.replace(/\[\[([^\]]+)\]\]/g, (_match, target: string) => keep(`<span class="md-wikilink">[[${target}]]</span>`))
  text = text.replace(/\*\*([^*\n]+)\*\*/g, '<span class="md-strong">**$1**</span>')
  text = text.replace(/__([^_\n]+)__/g, '<span class="md-strong">__$1__</span>')
  text = text.replace(/~~([^~\n]+)~~/g, '<span class="md-strike">~~$1~~</span>')
  text = text.replace(/(^|[\s(])\*([^*\n]+)\*(?=$|[\s).,;:!?])/g, '$1<span class="md-em">*$2*</span>')
  text = text.replace(/(^|[\s(])_([^_\n]+)_(?=$|[\s).,;:!?])/g, '$1<span class="md-em">_$2_</span>')
  text = text.replace(/(^|[\s(])#([\p{L}\p{N}_/-]{1,64})/gu, '$1<span class="md-tag">#$2</span>')
  return text.replace(/\u0000(\d+)\u0000/g, (_match, index: string) => tokens[Number(index)] ?? '')
}

export function highlightMarkdown(source: string): string {
  let fence = ''
  return source.split('\n').map(line => {
    const fenceMatch = /^\s*(```+|~~~+)\s*([\w-]*)\s*$/.exec(line)
    if (fenceMatch !== null) {
      if (fence === '') fence = fenceMatch[1][0]
      else fence = ''
      return `<span class="md-fence">${escapeHtml(line)}</span>`
    }
    if (fence !== '') return `<span class="md-fence-line">${escapeHtml(line) || ' '}</span>`

    const escaped = escapeHtml(line)
    const heading = /^(\s*)(#{1,6})(\s+)(.*)$/.exec(escaped)
    if (heading !== null) {
      return `${heading[1]}<span class="md-heading-marker">${heading[2]}</span>${heading[3]}<span class="md-heading">${inline(heading[4])}</span>`
    }
    if (/^\s*(---+|\*\*\*+|___+)\s*$/.test(escaped)) return `<span class="md-rule">${escaped}</span>`
    const quote = /^(\s*)(&gt;+\s?)(.*)$/.exec(escaped)
    if (quote !== null) return `${quote[1]}<span class="md-quote-marker">${quote[2]}</span><span class="md-quote">${inline(quote[3])}</span>`
    const list = /^(\s*)([-*+]|\d+[.)])(\s+)(.*)$/.exec(escaped)
    if (list !== null) {
      const task = /^(\[[ xX]\])(\s+)(.*)$/.exec(list[4])
      if (task !== null) {
        return `${list[1]}<span class="md-list-marker">${list[2]}</span>${list[3]}<span class="md-task">${task[1]}</span>${task[2]}${inline(task[3])}`
      }
      return `${list[1]}<span class="md-list-marker">${list[2]}</span>${list[3]}${inline(list[4])}`
    }
    return inline(escaped)
  }).join('\n')
}
