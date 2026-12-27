import type { EndSound, RestSound, TickSound } from '../core/focusCfg'

/**
 * 포커스 모드의 소리 (FM · 2026-12-27 · Dave «째깍째깍하는 소리도 나와서 … 집중 상태가 계속 전달될 수 있도록»)
 * 모두 WebAudio 로 그 자리에서 만든다 — 가져온 소리 파일이 없다. 승인 시안 `03_디자인/2026-12-27_습관-포커스-시안/만들기/소리.js` 와 같은 소리다.
 * 어느 화면이 울릴지는 여기서 정하지 않는다(`useFocusSound`).
 */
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
class Player {
  private c: Ctx | null = null; private m: GainNode | null = null; private bus: GainNode | null = null
  private kind: Bed | null = null; private timer = 0; private src: AudioScheduledSourceNode[] = []
  private on(): Ctx | null {
    if (!this.c) { if (typeof AudioContext === 'undefined') return null; this.c = new AudioContext(); this.m = this.c.createGain(); this.m.connect(this.c.destination) }
    if (this.c.state === 'suspended') void this.c.resume().catch(() => undefined)
    return this.c
  }
  /** 사람이 누른 순간에 부른다 — 브라우저는 그때만 소리를 열어 준다 */
  wake(): void { this.on() }
  vol(v: number): void { if (this.c && this.m) this.m.gain.setTargetAtTime(gainOf(v), this.c.currentTime, .03) }
  /** 지금 나는 소리의 이름 — 검사와 화면이 읽는다 */
  get now(): Bed | null { return this.kind }
  stop(): void { window.clearInterval(this.timer); for (const s of this.src) { try { s.stop() } catch { /* 이미 멈췄다 */ } } this.src = []; this.bus?.disconnect(); this.bus = null; this.kind = null }
  play(kind: Bed | null): void {
    if (kind === this.kind) return
    this.stop(); if (!kind || kind === 'none') return
    const c = this.on(); if (!c || !this.m) return
    this.kind = kind; const b = this.bus = c.createGain(); b.connect(this.m)
    const k = TICK[kind as TickSound]
    if (k) {
      let next = c.currentTime + .05, n = 0
      // 화면이 가려져 타이머가 1초에 한 번만 돌아도 안 끊기게 앞을 넉넉히 건다. 잠들었다 깨면 밀린 것을 한꺼번에 치지 않는다
      const run = () => { if (next < c.currentTime) next = c.currentTime + .05; while (next < c.currentTime + 2.4) { k[1](c, b, next, n++); next += k[0] } }
      run(); this.timer = window.setInterval(run, 250); return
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
  once(f: keyof typeof ONCE): void { const c = this.on(); if (c && this.m) ONCE[f](c, this.m, c.currentTime + .03) }
  end(f: EndSound): void { if (f !== 'none') this.once(f) }
}
export const player = new Player()
