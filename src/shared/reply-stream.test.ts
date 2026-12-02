import { describe, expect, it } from 'vitest'

import { ReplyExtractor } from './reply-stream.js'

describe('ReplyExtractor', () => {
  it('emits the reply as chunks arrive, before the JSON closes', () => {
    const extractor = new ReplyExtractor()
    expect(extractor.push('{"reply"')).toBe('')
    expect(extractor.push(': "Hel')).toBe('Hel')
    expect(extractor.push('lo worl')).toBe('lo worl')
    expect(extractor.push('d"')).toBe('d')
    expect(extractor.push(', "ops": []}')).toBe('')
  })

  it('keeps the reply when the field is not first', () => {
    const extractor = new ReplyExtractor()
    extractor.push('{"ops": [], ')
    expect(extractor.push('"reply": "ok"')).toBe('ok')
  })

  it('decodes escaped characters and unicode escapes', () => {
    const extractor = new ReplyExtractor()
    const deltas = ['{"reply":"a\\', 'nb\\tc\\\\d\\"e\\u4f60\\u', '597d"}']
    const text = deltas.map(delta => extractor.push(delta)).join('')
    expect(text).toBe('a\nb\tc\\d"e你好')
  })

    it('waits for a partial escape sequence instead of splitting it', () => {
    const extractor = new ReplyExtractor()
    expect(extractor.push('{"reply":"ab\\')).toBe('ab')
    expect(extractor.push('ncd"}')).toBe('\ncd')
  })

  it('stops at the closing quote and ignores trailing JSON', () => {
    const extractor = new ReplyExtractor()
    expect(extractor.push('{"reply":"done","ops":[{"tool":"x"}]}')).toBe('done')
    expect(extractor.push('more')).toBe('')
  })

  it('tolerates whitespace around the key and colon', () => {
    const extractor = new ReplyExtractor()
    expect(extractor.push('{ "reply" :  "spaced" }')).toBe('spaced')
  })

  it('emits nothing when the field never appears', () => {
    const extractor = new ReplyExtractor()
    expect(extractor.push('{"error":"no reply"}')).toBe('')
    extractor.finish()
    expect(extractor.push('{"reply":"late"}')).toBe('')
  })
})
