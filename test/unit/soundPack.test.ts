import { describe, expect, it } from 'vitest'
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readPack } from '../../src/core/soundPack'
import { seal, unseal, writePack } from '../../scripts/sounds.mjs'

const ab = (b: Buffer) => b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer
const files: Record<string, Buffer> = { a: randomBytes(33), b: randomBytes(70) }
const made = () => writePack({ timer: { file: 'a', every: .5, len: .16, n: 8 }, 비: { file: 'b', loop: [.25, 55.05] } }, (f: string) => files[f]) as Buffer
describe('SO · 소리 묶음', () => {
  it('쓴 그대로 읽는다 — 소리와 차림표 모두', () => {
    const p = readPack(ab(made()))!
    expect(Object.keys(p)).toEqual(['timer', '비']); expect(Buffer.from(p.timer.bytes).equals(files.a)).toBe(true); expect(Buffer.from(p['비'].bytes).equals(files.b)).toBe(true)
    expect(p.timer).toMatchObject({ every: .5, len: .16, n: 8 }); expect(p['비'].loop).toEqual([.25, 55.05])
  })
  it('깨졌거나 잘린 묶음은 null — 화면이 만들어 내는 소리로 물러난다', () => {
    const b = made(); expect(readPack(new ArrayBuffer(0))).toBeNull(); expect(readPack(ab(Buffer.from('<!doctype html>')))).toBeNull(); expect(readPack(ab(b.subarray(0, b.length - 40)))).toBeNull(); expect(readPack(ab(Buffer.from([2, 0, 0, 0, 123, 125])))).toBeNull()
  })
  it('열쇠가 맞을 때만 풀리고, 잠근 것에는 원래 글자가 없다', () => {
    const k = randomBytes(32), e = seal(made(), k) as Buffer; expect((unseal(e, k) as Buffer).equals(made())).toBe(true); expect(() => unseal(e, randomBytes(32))).toThrow(); expect(e.includes('timer')).toBe(false)
    e[40] ^= 1; expect(() => unseal(e, k)).toThrow()
  })
  it('풀린 소리는 저장소에 안 올라간다 · 배포는 못 풀면 멈춘다 · 알림음은 앱 안에 들어간다', () => {
    expect(readFileSync('.gitignore', 'utf8')).toMatch(/^sounds\/open\/$/m)
    const y = readFileSync('.github/workflows/desktop.yml', 'utf8'); expect(y).toContain('sounds.mjs open --must'); expect(y.indexOf('sounds.mjs open')).toBeLessThan(y.indexOf('scripts/build.mjs'))
    expect(readFileSync('desktop/electron-builder.yml', 'utf8')).toContain('from: ../sounds/open/FolderBot.aiff')
  })
})
describe('SO · 맥 알림음', () => {
  const { alertSound, NAME } = createRequire(import.meta.url)('../../desktop/sound.js') as { alertSound: (d?: string) => { sound?: string }; NAME: string }
  it('파일이 앱 안에 있을 때만 이름을 준다', () => { const d = mkdtempSync(join(tmpdir(), 'fb-snd-')); expect(alertSound(d)).toEqual({}); expect(alertSound(undefined)).toEqual({}); writeFileSync(join(d, NAME), 'x'); expect(alertSound(d)).toEqual({ sound: NAME }) })
  it('맥 알림을 띄우는 자리는 모두 이 소리를 단다', () => { for (const f of ['main', 'perms']) { const l = readFileSync(`desktop/${f}.js`, 'utf8').match(/new Notification\(\{.*?\}\)/g)!; expect(l.length).toBeGreaterThan(0); for (const x of l) expect(x).toContain('...alertSound()') } })
})
