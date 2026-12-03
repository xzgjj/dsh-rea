import { writeFileSync } from 'node:fs'
import { build } from 'esbuild'

const out = await build({
  entryPoints: ['src/client/locale.ts'],
  bundle: false,
  format: 'esm',
  platform: 'node',
  write: false,
})
const code = out.outputFiles[0].text
const mod = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`)
writeFileSync('locale/en.json', `${JSON.stringify(mod.EN, null, 2)}\n`)
writeFileSync('locale/zh.json', `${JSON.stringify(mod.ZH, null, 2)}\n`)
console.log('locale files regenerated')
