import type { JSONContent } from '@tiptap/react'

type Mark = NonNullable<JSONContent['marks']>[number]

// Markdown has no underline, so it stays as the HTML tag that DocShare imports back.
const MARK_ORDER = ['link', 'bold', 'italic', 'strike', 'underline', 'code']
const MARK_SYNTAX: Record<string, [open: string, close: string]> = {
  bold: ['**', '**'],
  italic: ['*', '*'],
  strike: ['~~', '~~'],
  underline: ['<u>', '</u>'],
  code: ['`', '`'],
}

function markSyntax(mark: Mark): [string, string] {
  if (mark.type === 'link') return ['[', `](${String(mark.attrs?.href ?? '')})`]
  return MARK_SYNTAX[mark.type] ?? ['', '']
}

function isSameMark(a: Mark, b: Mark | undefined): boolean {
  return a.type === b?.type && a.attrs?.href === b.attrs?.href
}

function escapeText(text: string): string {
  return text.replace(/[\\`*_[\]<>~]/g, '\\$&')
}

function escapeLineStart(line: string): string {
  return line.replace(/^(\s*)([#+-])(?=\s)/, '$1\\$2').replace(/^(\s*\d+)([.)])(?=\s)/, '$1\\$2')
}

/** Writes text runs, keeping marks open across runs and spaces outside of the marks. */
function renderInline(nodes: JSONContent[] = []): string {
  let output = ''
  let open: Mark[] = []

  const closeDownTo = (depth: number) => {
    const trailing = /\s*$/.exec(output)?.[0] ?? ''
    if (open.length > depth) output = output.slice(0, output.length - trailing.length)
    while (open.length > depth) output += markSyntax(open.pop() as Mark)[1]
    if (!output.endsWith(trailing)) output += trailing
  }

  for (const node of nodes) {
    if (node.type === 'hardBreak') {
      closeDownTo(0)
      output += '\\\n'
      continue
    }
    const text = node.text ?? ''
    if (!text.trim()) {
      output += text
      continue
    }
    const marks = [...(node.marks ?? [])].sort(
      (a, b) => MARK_ORDER.indexOf(a.type) - MARK_ORDER.indexOf(b.type),
    )
    let shared = 0
    while (shared < open.length && isSameMark(open[shared], marks[shared])) shared += 1
    closeDownTo(shared)

    const leading = /^\s*/.exec(text)?.[0] ?? ''
    output += leading
    for (const mark of marks.slice(shared)) output += markSyntax(mark)[0]
    open = marks
    const body = text.slice(leading.length)
    output += marks.some((mark) => mark.type === 'code') ? body : escapeText(body)
  }
  closeDownTo(0)
  return output.split('\n').map(escapeLineStart).join('\n').trim()
}

function prefixLines(text: string, first: string, rest: string): string {
  return text
    .split('\n')
    .map((line, index) => (index === 0 ? first + line : line ? rest + line : line))
    .join('\n')
}

function renderBlock(node: JSONContent): string {
  switch (node.type) {
    case 'heading':
      return `${'#'.repeat(Number(node.attrs?.level ?? 1))} ${renderInline(node.content)}`
    case 'bulletList':
      return (node.content ?? [])
        .map((item) => prefixLines(renderBlocks(item.content), '- ', '    '))
        .join('\n')
    case 'orderedList':
      return (node.content ?? [])
        .map((item, index) => prefixLines(renderBlocks(item.content), `${index + 1}. `, '    '))
        .join('\n')
    case 'blockquote':
      return renderBlocks(node.content)
        .split('\n')
        .map((line) => `> ${line}`.trimEnd())
        .join('\n')
    case 'codeBlock':
      return `\`\`\`\n${(node.content ?? []).map((child) => child.text ?? '').join('')}\n\`\`\``
    case 'horizontalRule':
      return '---'
    default:
      return renderInline(node.content)
  }
}

function renderBlocks(nodes: JSONContent[] = []): string {
  return nodes.map(renderBlock).filter(Boolean).join('\n\n')
}

export function toMarkdown(content: JSONContent): string {
  return `${renderBlocks(content.content)}\n`
}

export function downloadMarkdown(title: string, content: JSONContent): void {
  const safeName = title.replace(/[\\/:*?"<>|\s]+/g, ' ').trim() || 'document'
  const url = URL.createObjectURL(new Blob([toMarkdown(content)], { type: 'text/markdown' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `${safeName}.md`
  link.click()
  URL.revokeObjectURL(url)
}
