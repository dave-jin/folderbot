import type { EndSound, RestSound, TickSound } from '../core/focusCfg'
import { readPack, type Cut, type SoundPack } from '../core/soundPack'

/**
 * 포커스 모드의 소리 (FM · 2026-12-27 · Dave «째깍째깍하는 소리도 나와서 … 집중 상태가 계속 전달될 수 있도록»)
 * 🔔 SO · 같은 날 Dave «모든 효과음을 ElevenLabs 로 고급스럽게» — 녹음 같은 소리를 묶음 하나(`sounds-<해시>.pack`)로 받아 튼다.
 *    묶음이 없는 빌드(열쇠 없이 소스만 받아 지은 것)이거나 못 받으면 아래의 만들어 내는 소리로 물러난다 — 소리가 안 나는 일은 없게.
 *    묶음을 왜 잠가 두는지는 `scripts/sounds.mjs` 머리말.
 * 어느 화면이 울릴지는 여기서 정하지 않는다(`useFocusSound`).
 */
declare const __FB_SOUNDS__: string
type Ctx = AudioContext
let noiseBuf: AudioBuffer | null = null
function noise(c: Ctx): AudioBuffer {
  if (noiseBuf && noiseBuf.sampleRate === c.sampleRate) return noiseBuf
  const b = c.createBuffer(1, c.sampleRate * 3, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  return (noiseBuf = b)
}
function hit(c: Ctx, o: AudioNode, t: number, f: number, q: number, len: number, g: number): void {
  const s = c.createBufferSource(), b = c.createBiquadFilter(), e = c.createGain(); s.buffer = noise(c); b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q
  e.gain.setValueAtTime(g, t); e.gain.exponentialRampToValueAtTime(.0001, t + len); s.connect(b).connect(e).connect(o); s.start(t, Math.random() * 2); s.stop(t + len + .02)
}
function tone(c: Ctx, o: AudioNode, t: number, f: number, len: number, g: number, type: OscillatorType = 'sine', at = .002): void {
  const s = c.createOscillator(), e = c.createGain(); s.type = type; s.frequency.value = f
  e.gain.setValueAtTime(.0001, t); e.gain.exponentialRampToValueAtTime(g, t + at); e.gain.exponentialRampToValueAtTime(.0001, t + at + len); s.connect(e).connect(o); s.start(t); s.stop(t + at + len + .05)
}
/** 째깍 — 사이(초)와 한 번 칠 때의 소리 */
const TICK: Partial<Record<TickSound, [number, (c: Ctx, o: AudioNode, t: number, n: number) => void]>> = {
  timer: [.5, (c, o, t, n) => { hit(c, o, t, n % 2 ? 3900 : 3200, 5, .03, 2.6); tone(c, o, t, n % 2 ? 1250 : 1050, .022, .16, 'triangle') }],
  clock: [1, (c, o, t, n) => { hit(c, o, t, n % 2 ? 1700 : 2300, 4, .045, 2.4); tone(c, o, t, n % 2 ? 520 : 640, .05, .14) }],
  wood: [1, (c, o, t, n) => { tone(c, o, t, n % 2 ? 660 : 830, .07, .5); hit(c, o, t, 1400, 3, .012, .8) }],
  metro: [1, (c, o, t) => { tone(c, o, t, 1500, .045, .4, 'triangle'); hit(c, o, t, 2600, 6, .015, 1) }]
}
const ONCE = {
  bell: (c: Ctx, o: AudioNode, t: number) => { for (const [k, g, l] of [[1, .4, 1.8], [2.01, .18, 1.2], [2.99, .1, .8], [4.2, .05, .5]]) tone(c, o, t, 880 * k, l, g) },
  gong: (c: Ctx, o: AudioNode, t: number) => { [[1, .42, 5], [1.012, .26, 5], [1.49, .24, 4], [1.94, .2, 3.2], [2.55, .16, 2.6], [2.64, .12, 2.4], [3.42, .08, 1.6]].forEach(([k, g, l], i) => tone(c, o, t, 112 * k, l, g, 'sine', .006 + i * .012)); hit(c, o, t, 420, 1.2, .12, .6) },
  nudge: (c: Ctx, o: AudioNode, t: number) => { tone(c, o, t, 620, .25, .25); tone(c, o, t + .16, 830, .4, .22) }
}
function bed(c: Ctx, o: AudioNode, wave: boolean): AudioScheduledSourceNode[] {
  const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), out: AudioScheduledSourceNode[] = [s]; s.buffer = noise(c); s.loop = true
  if (wave) {
    f.type = 'lowpass'; f.frequency.value = 620; g.gain.value = .55
    const l = c.createOscillator(), d = c.createGain(), l2 = c.createOscillator(), d2 = c.createGain(); l.frequency.value = .11; d.gain.value = .42; l2.frequency.value = .11; d2.gain.value = 300
    l.connect(d).connect(g.gain); l2.connect(d2).connect(f.frequency); l.start(); l2.start(); out.push(l, l2)
  } else { f.type = 'highpass'; f.frequency.value = 1400; g.gain.value = .2 }
  s.connect(f).connect(g).connect(o); s.start(); return out
}
function bird(c: Ctx, o: AudioNode, t: number): void {
  let x = t
  for (let i = 0; i < 2 + Math.random() * 4; i++) {
    const s = c.createOscillator(), e = c.createGain(), f = 2600 + Math.random() * 1400
    s.frequency.setValueAtTime(f, x); s.frequency.exponentialRampToValueAtTime(f * 1.35, x + .06); s.frequency.exponentialRampToValueAtTime(f * .9, x + .12)
    e.gain.setValueAtTime(.0001, x); e.gain.exponentialRampToValueAtTime(.22, x + .03); e.gain.exponentialRampToValueAtTime(.0001, x + .13); s.connect(e).connect(o); s.start(x); s.stop(x + .15); x += .16 + Math.random() * .1
  }
}
/** 음량(0~100) → 크기. 작은 쪽을 넓게 편다 — 10% 도 들린다 */
export const gainOf = (v: number): number => (v > 0 ? .9 * Math.pow(Math.min(100, v) / 100, .6) : 0)

export type Bed = TickSound | RestSound
/** 받아서 푼 소리 하나 */
type Got = Cut & { buf: AudioBuffer }
/** 묶음을 이만큼 기다린다 — 넘으면 만들어 내는 소리로 시작하고, 묶음이 오는 대로 갈아탄다 */
const PATIENCE = 2500, BEDS = new Set(['rain', 'wave', 'bird'])
/** 이어지는 소리를 켜고 끌 때 뚝 끊기지 않게 (초) */
const FADE = .5
class Player {
  private c: Ctx | null = null; private m: GainNode | null = null; private bus: GainNode | null = null
  private kind: Bed | null = null; private timer = 0; private src: AudioScheduledSourceNode[] = []; private soft = false
  private pack: Promise<SoundPack | null> | null = null; private got = new Map<string, Promise<Got | null>>(); private turn = 0
  private load(): Promise<SoundPack | null> {
    const url = typeof __FB_SOUNDS__ === 'string' ? __FB_SOUNDS__ : ''; if (!url) return Promise.resolve(null)
    // 못 받았으면 잊는다 — 다음에 소리를 낼 때 다시 받아 본다(맥이 잠깐 안 닿았을 수 있다)
    return this.pack ??= fetch(url).then((r) => (r.ok ? r.arrayBuffer() : null)).then((b) => b && readPack(b)).catch(() => null).then((p) => { if (!p) this.pack = null; return p })
  }
  private find(k: string): Promise<Got | null> {
    const had = this.got.get(k); if (had) return had
    // 이어지는 소리는 펴 놓으면 20MB 라 하나만 쥔다
    if (BEDS.has(k)) for (const x of BEDS) this.got.delete(x)
    const p = this.load().then(async (l) => { const m = l?.[k], c = this.c; return m && c ? { ...m, buf: await c.decodeAudioData(m.bytes.slice().buffer) } : null }).catch(() => null).then((g) => { if (!g) this.got.delete(k); return g })
    this.got.set(k, p); return p
  }
  /** 묶음의 소리로, 없거나 늦으면 만들어 내는 소리로 — `go` 는 꼭 한 번 불린다. 늦어서 물러난 뒤에 묶음이 오면 `came` 을 부른다 */
  private with(k: string, go: (g: Got | null) => void, came?: () => void): void {
    if (typeof __FB_SOUNDS__ !== 'string' || !__FB_SOUNDS__) return go(null)
    let did = false; const once = (g: Got | null) => { if (!did) { did = true; window.clearTimeout(late); go(g) } }, late = window.setTimeout(() => once(null), PATIENCE); void this.find(k).then((g) => (did ? g && came?.() : once(g)))
  }
  private on(): Ctx | null {
    if (!this.c) { if (typeof AudioContext === 'undefined') return null; this.c = new AudioContext(); this.m = this.c.createGain(); this.m.connect(this.c.destination) }
    if (this.c.state === 'suspended') void this.c.resume().catch(() => undefined)
    return this.c
  }
  /** 사람이 누른 순간에 부른다 — 브라우저는 그때만 소리를 열어 준다 */
  wake(): void { if (this.on()) for (const k of Object.keys(ONCE)) void this.find(k) }
  vol(v: number): void { if (this.c && this.m) this.m.gain.setTargetAtTime(gainOf(v), this.c.currentTime, .03) }
  /** 지금 나는 소리의 이름 — 검사와 화면이 읽는다 */
  get now(): Bed | null { return this.kind }
  stop(): void {
    this.turn++; window.clearInterval(this.timer); const b = this.bus, c = this.c, l = this.src
    if (this.soft && b && c) { b.gain.setTargetAtTime(0, c.currentTime, FADE / 5); for (const s of l) { try { s.stop(c.currentTime + FADE) } catch { /* 이미 멈췄다 */ } } window.setTimeout(() => b.disconnect(), FADE * 1000 + 100) }
    else { for (const s of l) { try { s.stop() } catch { /* 이미 멈췄다 */ } } b?.disconnect() }
    this.src = []; this.bus = null; this.kind = null; this.soft = false
  }
  play(kind: Bed | null): void {
    if (kind === this.kind) return
    this.stop(); if (!kind || kind === 'none') return
    const c = this.on(); if (!c || !this.m) return
    this.kind = kind; const b = this.bus = c.createGain(), turn = this.turn; b.connect(this.m)
    this.with(kind, (g) => { if (turn === this.turn) this.begin(c, b, kind, g) }, () => { if (turn === this.turn) { this.play(null); this.play(kind) } })
  }
  private begin(c: Ctx, b: GainNode, kind: Bed, g: Got | null): void {
    const k = TICK[kind as TickSound]
    if (k) {
      const [every, made] = k, cut = (t: number, n: number) => { const s = c.createBufferSource(); s.buffer = g!.buf; s.connect(b); s.start(t, (n % g!.n!) * g!.len!, g!.len!) }
      let next = c.currentTime + .05, n = 0
      // 화면이 가려져 타이머가 1초에 한 번만 돌아도 안 끊기게 앞을 넉넉히 건다. 잠들었다 깨면 밀린 것을 한꺼번에 치지 않는다
      const run = () => { if (next < c.currentTime) next = c.currentTime + .05; while (next < c.currentTime + 2.4) { if (g?.n && g.len) cut(next, n++); else made(c, b, next, n++); next += every } }
      run(); this.timer = window.setInterval(run, 250); return
    }
    if (g?.loop) {
      const s = c.createBufferSource(); s.buffer = g.buf; s.loop = true; [s.loopStart, s.loopEnd] = g.loop
      b.gain.setValueAtTime(0, c.currentTime); b.gain.linearRampToValueAtTime(1, c.currentTime + FADE); s.connect(b); s.start(c.currentTime, g.loop[0]); this.src = [s]; this.soft = true; return
    }
    if (kind === 'bird') { const run = () => bird(c, b, c.currentTime + .1); run(); this.timer = window.setInterval(run, 2600); return }
    this.src = bed(c, b, kind === 'wave')
  }
  /** 화면의 상태가 정한 소리 — 들어 보는 동안이면 끝난 뒤에 시작한다 */
  private base: Bed | null = null; private trying = 0
  set(kind: Bed | null): void { this.base = kind; if (!this.trying) this.play(kind) }
  /** 들어 보기 — 이어지는 소리는 4초만 */
  hear(kind: Bed): void { window.clearTimeout(this.trying); this.play(null); this.play(kind); this.trying = window.setTimeout(() => this.unhear(), 4000) }
  unhear(): void { if (!this.trying) return; window.clearTimeout(this.trying); this.trying = 0; this.play(this.base) }
  once(f: keyof typeof ONCE): void {
    const c = this.on(), m = this.m; if (!c || !m) return
    this.with(f, (g) => { if (!g) return ONCE[f](c, m, c.currentTime + .03); const s = c.createBufferSource(); s.buffer = g.buf; s.connect(m); s.start(c.currentTime + .02) })
  }
  end(f: EndSound): void { if (f !== 'none') this.once(f) }
}
export const player = new Player()
