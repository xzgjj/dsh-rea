import { readFileSync } from 'node:fs'
const p = 'samples/micro/micro-2.0.15/micro.exe'
const b = readFileSync(p)
const pe = b.readUInt32LE(0x3c)
const optSize = b.readUInt16LE(pe + 20)
const opt = pe + 24
const sections = b.readUInt16LE(pe + 6)
const secTable = opt + optSize
const secs = []
for (let i = 0; i < sections; i++) {
  const o = secTable + i * 40
  secs.push({ name: b.subarray(o, o + 8).toString('ascii').replace(/\0/g,''), va: b.readUInt32LE(o + 12), vs: b.readUInt32LE(o + 8), raw: b.readUInt32LE(o + 20), rawSize: b.readUInt32LE(o + 16) })
}
const rvaToOff = rva => { for (const s of secs) if (rva >= s.va && rva < s.va + Math.max(s.vs, s.rawSize)) return s.raw + (rva - s.va); return -1 }
const go = b.indexOf(Buffer.from('Go buildinf:'))
const ptr = b[go + 14], flags = b[go + 15]
const p0 = (go + 16 + 7) & ~7
const versionRva = ptr === 8 ? Number(b.readBigUInt64LE(p0)) : b.readUInt32LE(p0)
const modRva = ptr === 8 ? Number(b.readBigUInt64LE(p0 + 8)) : b.readUInt32LE(p0 + 4)
const off = rvaToOff(versionRva - 4194304)
console.log(JSON.stringify({ ptrSize: ptr, flags, versionRva, versionOffset: off, version: off > 0 ? b.subarray(off, off + 40).toString('latin1').replace(/\0.*$/,'') : null, moduleRva: modRva }))
const impRva = b.readUInt32LE(opt + 120), impSize = b.readUInt32LE(opt + 124)
const ioff = rvaToOff(impRva)
const dlls = []
for (let i = 0; i < 40 && ioff > 0; i++) {
  const o = ioff + i * 20
  const nameRva = b.readUInt32LE(o + 12)
  if (nameRva === 0) break
  const no = rvaToOff(nameRva)
  if (no < 0) break
  dlls.push(b.subarray(no, no + 64).toString('ascii').split('\0')[0])
}
console.log(JSON.stringify({ importDir: { rva: impRva, size: impSize, dlls } }))
const strCount = (b.toString('latin1').match(/[ -~]{8,}/g) || []).length
console.log(JSON.stringify({ printableRuns8: strCount }))
