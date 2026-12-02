import { describe, expect, it } from 'vitest'

import { parseIntent } from './intent.js'

describe('parseIntent', () => {
  it('extracts a Windows path', () => {
    expect(parseIntent('分析 D:\\samples\\app.exe 的网络行为').target).toBe('D:\\samples\\app.exe')
    expect(parseIntent('看看 C:/tools/a.dll').target).toBe('C:/tools/a.dll')
  })

  it('maps intent words to operations', () => {
    expect(parseIntent('反编译 D:/a.exe 看看伪代码').kind).toBe('decompile')
    expect(parseIntent('查函数调用关系').kind).toBe('function')
    expect(parseIntent('搜索字符串').kind).toBe('search')
    expect(parseIntent('分析一下这个程序').kind).toBe('analyze')
  })

  it('returns an empty draft when nothing matches', () => {
    expect(parseIntent('你好')).toEqual({})
  })
})
