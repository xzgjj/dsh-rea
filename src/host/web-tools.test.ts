import { describe, expect, it, vi } from 'vitest'
import {
  checkPublicDestination,
  checkPublicUrl,
  extractSearchResults,
  isTextual,
  readBoundedText,
  registerWebTools,
  stripHtml,
} from './web-tools.js'

describe('extractSearchResults', () => {
  it('parses title, mdurl and summary from a 360 result list', () => {
    const html = `
      <li class="res-list" data-result-type="normal"><h3 class="res-title">
        <a href="/link" data-mdurl="https://example.com/a?x=1&amp;y=2">示例<em>标题</em></a>
      </h3><p class="res-desc"><span>2026年</span> 摘要 <em>内容</em></p></li>
      <li class="res-list"><h3><a data-mdurl="https://example.com/b">第二条</a></h3>
        <p class="res-desc">摘要二</p></li>`
    const hits = extractSearchResults(html)
    expect(hits).toHaveLength(2)
    expect(hits[0]).toEqual({
      title: '示例标题',
      url: 'https://example.com/a?x=1&y=2',
      snippet: '2026年 摘要 内容',
    })
    expect(hits[1]?.url).toBe('https://example.com/b')
  })

  it('skips blocks without a direct url', () => {
    const html = `<li class="res-list"><h3><a href="/link">只有跳转链接</a></h3></li>`
    expect(extractSearchResults(html)).toEqual([])
  })

  it('caps the result list', () => {
    const block = (index: number) =>
      `<li class="res-list"><h3><a data-mdurl="https://example.com/${index}">t${index}</a></h3></li>`
    const html = Array.from({ length: 12 }, (_, index) => block(index)).join('')
    expect(extractSearchResults(html)).toHaveLength(8)
  })
})

describe('stripHtml', () => {
  it('removes scripts, styles and tags and decodes entities', () => {
    const text = stripHtml(
      '<style>a{}</style><script>alert(1)</script><p>你好 &amp; <b>世界</b></p>',
    )
    expect(text).toBe('你好 & 世界')
  })
})

describe('checkPublicUrl', () => {
  it('accepts public HTTP(S)', () => {
    expect(checkPublicUrl('https://example.com/a')).toBeNull()
    expect(checkPublicUrl('http://example.com')).toBeNull()
  })

  it('refuses non-HTTP and private targets', () => {
    expect(checkPublicUrl('file:///C:/secret')).toBe('only http and https URLs are allowed')
    expect(checkPublicUrl('not a url')).toBe('url must be an absolute HTTP(S) URL')
    for (const host of [
      'localhost',
      '127.0.0.1',
      '10.1.2.3',
      '172.20.0.1',
      '192.168.1.1',
      '169.254.169.254',
      '[::1]',
      '[::ffff:127.0.0.1]',
      '[::ffff:7f00:1]',
      '[::]',
      '[fc00::1]',
      '[fe80::1]',
      '[ff02::1]',
      '100.64.0.1',
      '0.0.0.0',
      '192.0.2.1',
      '198.18.0.1',
      '[2001:0000::1]',
    ]) {
      expect(checkPublicUrl(`http://${host}/`)).toBe(
        'loopback and private-network URLs are not allowed',
      )
    }
  })

  it('refuses an IPv4-mapped loopback even when the literal is hex-normalized', async () => {
    expect(await checkPublicDestination('http://[::ffff:7f00:1]:3000/')).toBe(
      'loopback and private-network URLs are not allowed',
    )
  })
})

describe('isTextual', () => {
  it('accepts text and structured text types', () => {
    expect(isTextual('text/html; charset=utf-8')).toBe(true)
    expect(isTextual('application/json')).toBe(true)
    expect(isTextual('application/xml')).toBe(true)
    expect(isTextual('')).toBe(true)
  })

  it('refuses binary payloads', () => {
    expect(isTextual('application/octet-stream')).toBe(false)
    expect(isTextual('image/png')).toBe(false)
  })
})

describe('readBoundedText', () => {
  it('stops reading once the byte budget is reached', async () => {
    let pulled = 0
    const stream = new ReadableStream({
      pull(controller) {
        pulled += 1
        if (pulled > 3) {
          controller.close()
          return
        }
        controller.enqueue(new TextEncoder().encode('abcd'))
      },
    })
    const text = await readBoundedText(new Response(stream), 8)
    expect(text).toBe('abcdabcd')
    expect(pulled).toBeLessThanOrEqual(3)
  })
})

describe('registerWebTools', () => {  it('registers both tools when the scope exposes tools', () => {
    const register = vi.fn()
    registerWebTools({ tools: { register } })
    expect(register).toHaveBeenCalledTimes(2)
    expect(register.mock.calls.map(([definition]) => definition.name)).toEqual([
      'rea_web_search',
      'rea_web_fetch',
    ])
  })

  it('does nothing when tools are unavailable or registration fails', () => {
    expect(() => registerWebTools({})).not.toThrow()
    const register = vi.fn(() => {
      throw new Error('read-only scope')
    })
    expect(() => registerWebTools({ tools: { register } })).not.toThrow()
  })

  it('search tool reports missing query as JSON error', async () => {
    const definitions: unknown[] = []
    registerWebTools({
      tools: {
        register: (definition) => {
          definitions.push(definition)
        },
      },
    })
    const search = definitions[0] as { execute(args: unknown, exec: unknown): Promise<string> }
    const output = await search.execute({}, {})
    expect(JSON.parse(output)).toEqual({ error: 'query is required' })
  })

  it('fetch tool rejects an IPv4-mapped loopback before any request', async () => {
    const definitions: unknown[] = []
    registerWebTools({
      tools: {
        register: (definition) => {
          definitions.push(definition)
        },
      },
    })
    const fetchTool = definitions[1] as { execute(args: unknown, exec: unknown): Promise<string> }
    const output = await fetchTool.execute(
      { url: 'http://[::ffff:127.0.0.1]:3000/secret' },
      {},
    )
    expect(JSON.parse(output)).toEqual({
      error: 'loopback and private-network URLs are not allowed',
    })
  })
})
