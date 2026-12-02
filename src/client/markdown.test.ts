import { describe, expect, it } from 'vitest'

import { parseInline, parseMarkdown } from './markdown.js'

describe('assistant Markdown parsing', () => {
  it('separates paragraphs, headings, lists and fenced code', () => {
    const blocks = parseMarkdown(
      '## 结论\n\n第一段。\n\n- 要点一\n- 要点二\n\n```ts\nconst a = 1\n```\n',
    )
    expect(blocks.map(block => block.kind)).toEqual(['heading', 'paragraph', 'list', 'code'])
    expect(blocks[0]).toMatchObject({ kind: 'heading', level: 2, text: '结论' })
    expect(blocks[2]).toMatchObject({ kind: 'list', ordered: false, items: ['要点一', '要点二'] })
    expect(blocks[3]).toMatchObject({ kind: 'code', language: 'ts', text: 'const a = 1' })
  })

  it('keeps numbered lists and quotes distinct', () => {
    const blocks = parseMarkdown('1. 先做\n2. 再做\n\n> 注意边界\n')
    expect(blocks.map(block => block.kind)).toEqual(['list', 'quote'])
    expect(blocks[0]).toMatchObject({ ordered: true, items: ['先做', '再做'] })
  })

  it('parses bold, inline code and links without mangling snake_case', () => {
    expect(parseInline('**结论** 用 `rea`，见 [来源](https://example.com)')).toEqual([
      { type: 'strong', text: '结论' },
      { type: 'text', text: ' 用 ' },
      { type: 'code', text: 'rea' },
      { type: 'text', text: '，见 ' },
      { type: 'link', text: '来源', href: 'https://example.com' },
    ])
    expect(parseInline('REA_KUNA_COMMAND 保持原样')).toEqual([
      { type: 'text', text: 'REA_KUNA_COMMAND 保持原样' },
    ])
  })
})
