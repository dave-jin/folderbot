// SO · 소리 묶음 (2026-12-27 Dave «모든 효과음을 고급스럽게») — `focusSound.ts` 만 브라우저에 올려 본다(호스트 없음 · 몇 초)
// ① 묶음이 있으면 열 가지 모두 받은 소리로 난다(만들어 내는 소리가 하나도 안 섞인다) ② 째깍은 간격이 고르고 한 줄을 돌려 쓴다 ③ 이어지는 소리는 되풀이할 자리로 돌고 끌 때 잦아든다
// ④ 묶음이 없거나 · 404 거나 · 깨졌으면 예전처럼 만들어 낸다 ⑤ 받는 사이에 끄면 울리지 않고, 다른 소리로 바꾸면 나중 것만 난다 ⑥ 늦으면 만들어 내는 소리로 시작하고, 묶음이 오면 갈아탄다(끈 뒤에 오면 조용하다)
// 고치기 전 판(62d61ad)은 묶음을 모른다 — ①②③ 이 빨갛다. 진짜 묶음(sounds/open)이 풀려 있으면 그것도 한 번 풀어 본다. 실패면 exit 1.
import { build } from 'esbuild'
import { existsSync, readFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { PACK, writePack } from '../scripts/sounds.mjs'
const wav = (sec, f) => { const n = Math.round(sec * 48000), b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(48000, 24); b.writeUInt32LE(96000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40); for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(9000 * Math.sin(i * f * 6.283 / 48000)), 44 + i * 2); return b }
const TICKS = ['timer', 'clock', 'wood', 'metro'], BEDS = ['rain', 'wave', 'bird'], ONCE = ['bell', 'gong', 'nudge']
const meta = Object.fromEntries([...TICKS.map((k) => [k, { file: 't', every: k === 'timer' ? .5 : 1, len: .1, n: 4 }]), ...BEDS.map((k) => [k, { file: 'b', loop: [.25, 1.75] }]), ...ONCE.map((k) => [k, { file: 'o' }])])
const FILES = { t: wav(.4, 900), b: wav(2, 300), o: wav(.7, 500) }, fake = writePack(meta, (f) => FILES[f])
const bundle = async (url) => (await build({ entryPoints: ['src/client/focusSound.ts'], bundle: true, write: false, format: 'iife', globalName: 'FS', define: url === undefined ? {} : { __FB_SOUNDS__: JSON.stringify(url) } })).outputFiles[0].text + ';window.FS=FS'
const br = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || (existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined), args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] })
const open = async (url, body, { status = 200, delay = 0 } = {}) => {
  const pg = await br.newPage(); pg.hits = 0
  await pg.route('http://fb.test/**', async (r) => { if (!r.request().url().endsWith('.pack')) return r.fulfill({ contentType: 'text/html', body: '<!doctype html>' }); pg.hits++; if (delay) await new Promise((x) => setTimeout(x, delay)); await r.fulfill({ status, body: body ?? 'x' }).catch(() => undefined) })
  await pg.addInitScript(() => { window.L = []; const o = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function (...a) { L.push({ k: 'buf', d: +this.buffer.duration.toFixed(3), a, loop: this.loop && [this.loopStart, this.loopEnd] }); return o.apply(this, a) }; const q = OscillatorNode.prototype.start; OscillatorNode.prototype.start = function (...a) { L.push({ k: 'osc', a }); return q.apply(this, a) } })
  await pg.goto('http://fb.test/'); await pg.addScriptTag({ content: await bundle(url) }); return pg
}
const run = (pg, how, k, ms = 500) => pg.evaluate(async ([how, k, ms]) => { L.length = 0; const p = FS.player; p.play(null); p[how](k); const now = p.now; await new Promise((r) => setTimeout(r, ms)); const l = L.slice(); p.play(null); return { now, l } }, [how, k, ms])
let ok = true; const check = (k, good, v) => { if (!good) ok = false; console.log(`${good ? 'OK  ' : 'FAIL'} ${k} ${JSON.stringify(v)}`) }
const step = (k, f) => f().catch((e) => check(k, false, String(e.message ?? e).split('\n')[0]))
const made = (l) => l.some((x) => x.k === 'osc') || l.some((x) => x.d === 3)
await Promise.all([
  step('묶음의 소리', async () => {
    const pg = await open('/s.pack', fake)
    for (const k of TICKS) { const { now, l } = await run(pg, 'play', k); const t = l.map((x) => x.a[0]), gap = t.slice(1).map((x, i) => x - t[i]), want = k === 'timer' ? .5 : 1, at = l.map((x) => +x.a[1].toFixed(2)); check(`째깍 ${k}`, now === k && l.length >= 3 && !made(l) && l.every((x) => x.d === .4 && Math.abs(x.a[2] - .1) < 1e-9) && gap.every((g) => Math.abs(g - want) < 1e-6) && at[0] === 0 && at[1] === .1 && at[2] === .2, { n: l.length, gap: gap[0], at }) }
    for (const k of BEDS) { const { l } = await run(pg, 'play', k); check(`이어지는 ${k}`, l.length === 1 && l[0].d === 2 && l[0].loop?.[0] === .25 && l[0].loop[1] === 1.75 && l[0].a[1] === .25, l) }
    for (const k of ONCE) { const { l } = await run(pg, 'once', k, 300); check(`한 번 ${k}`, l.length === 1 && l[0].d === .7, l) }
    check('묶음은 한 번만 받는다', pg.hits === 1, pg.hits)
    const race = await pg.evaluate(async () => { L.length = 0; const p = FS.player; p.play('rain'); p.play('clock'); p.play('metro'); p.play(null); await new Promise((r) => setTimeout(r, 300)); const off = L.length; p.play('rain'); p.play('timer'); await new Promise((r) => setTimeout(r, 300)); const kinds = [...new Set(L.map((x) => x.d))]; p.play(null); return { off, kinds, now: p.now } }); check('받는 사이에 끄거나 바꾸면 나중 것만', race.off === 0 && race.kinds.length === 1 && race.kinds[0] === .4 && race.now === null, race)
  }),
  ...[['묶음 없는 빌드', undefined], ['빈 주소', ''], ['404', '/s.pack', 'x', { status: 404 }], ['깨진 묶음', '/s.pack', '<!doctype html><p>아님'], ['늦은 묶음', '/s.pack', fake, { delay: 6000 }]].map(([name, url, body, o]) => step(name, async () => {
    const pg = await open(url, body, o), late = o?.delay ? 2900 : 400, r = []
    for (const [h, k] of [['play', 'timer'], ['play', 'wave'], ...(o?.delay ? [] : [['once', 'gong'], ['play', 'bird']])]) { const { l } = await run(pg, h, k, late); r.push([k, made(l), l.length]) }
    check(`${name} → 만들어 낸 소리`, r.every((x) => x[1]), r)
  })),
  step('늦게 온 묶음', async () => {
    const r = {}
    await Promise.all([['timer', false], ['rain', false], ['timer', true]].map(async ([k, off]) => {
      const pg = await open('/s.pack', fake, { delay: 3500 })
      r[k + (off ? ' 끔' : '')] = await pg.evaluate(async ([k, off]) => { const w = (n) => new Promise((x) => setTimeout(x, n)), p = FS.player; L.length = 0; p.play(k); await w(3000); const a = L.slice(); if (off) p.play(null); L.length = 0; await w(1800); const b = L.slice(), now = p.now; p.play(null); return { a, b, now } }, [k, off])
    }))
    check('늦게 오면 갈아탄다', ['timer', 'rain'].every((k) => made(r[k].a) && r[k].b.some((x) => x.d === (k === 'rain' ? 2 : .4)) && r[k].now === k) && !r['timer 끔'].b.length && r['timer 끔'].now === null, Object.fromEntries(Object.entries(r).map(([k, v]) => [k, [v.a.length, v.b.map((x) => x.d ?? x.k).slice(-3), v.now]])))
  }),
  step('진짜 묶음', async () => {
    if (!existsSync(PACK)) return console.log('--   진짜 묶음은 풀려 있지 않다 — 건너뛴다')
    const pg = await open('/s.pack', readFileSync(PACK)), r = {}
    for (const [h, k] of [...[...TICKS, ...BEDS].map((k) => ['play', k]), ...ONCE.map((k) => ['once', k])]) { const { l } = await run(pg, h, k, 900); r[k] = !made(l) && l.length ? l[0].d : 'X' }
    check('진짜 묶음 열 가지', Object.values(r).every((x) => x !== 'X'), r)
  })
])
await br.close(); console.log(ok ? 'sounds OK' : 'sounds FAIL'); process.exit(ok ? 0 : 1)
