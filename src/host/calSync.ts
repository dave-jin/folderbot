import { readFileSync } from 'node:fs'
import { planSync, sameSlot, sameTime, slotOf, timeKey, type CalMark, type Link, type Op, type Remote, type Slot, type Want } from '../core/calSync'
import { ymd } from '../core/due'
import { GCAL_FRESH_MS, GcalError, type Gcal } from './gcal'
import { atomicWrite } from './paths'

/**
 * 캘린더 맞추기의 실행 (CS · 2026-12-25) — 셈은 `core/calSync`, 구글을 부르는 것은 `gcal`, 파일을 고치는 것은 `day` 가 한다. 여기는 장부와 차례를 맡는다.
 *
 * - 장부(`<dataDir>/gcal-links.json`)는 구글을 부르기 **전에** 쓴다. 부른 뒤 앱이 죽거나 답을 못 받아도, 다음에 켜졌을 때 «만들었을지도 모른다» 를 알고 찾아본 뒤에만 다시 만든다.
 * - 한 번에 하나만 부르고, 하나 끝날 때마다 파일을 다시 읽는다. 그래서 넣는 사이 사람이 시각을 바꾸거나 떼도 마지막 것이 이긴다.
 * - 고치거나 빼기 바로 앞에 그 일정을 한 번 더 읽는다 — 그사이 구글에서 옮겼거나, 참석자를 더했거나, 애초에 우리 것이 아니면 손대지 않는다.
 * - 못 부르면 5초 · 30초 · 2분 · 10분 뒤, 그 뒤로는 10분마다 다시 한다. 로그인이 풀리면 멈추고, 다시 읽히거나 사람이 [다시 잇기] 를 누르면 이어 간다.
 */
const RETRY = [5_000, 30_000, 120_000, 600_000]
const WAIT_MS = 400, NEWS_MS = 24 * 3600_000, PAST_DAYS = 1, AHEAD_DAYS = 60
export interface News { id: string; title: string; was: Slot; /** 없으면 구글에서 지운 것 */ now?: Slot; ts: number }
export interface Scan { want: Want[]; seen: Set<string>; read: Set<string> }
export interface CalSyncDeps {
  file: string
  gcal: Gcal
  now?: () => number
  /** 이 볼트의 캘린더를 맞추는 맥이 여기인가 — 두 맥이 같은 줄을 저마다 넣지 않게 하나만 맞춘다 */
  owner?: () => boolean
  scan: () => Scan
  apply: (op: Extract<Op, { k: 'pull' | 'unplace' }>) => void
  stamp: (id: string, gid: string | undefined) => void
  changed: () => void
  log?: (m: string) => void
}

export class CalSync {
  private links = new Map<string, Link>()
  private fresh: News[] = []
  private remote: Remote[] | null = null
  private readAt = -Infinity
  /** 로그인이 풀려 멈춘 상태 */
  private out = false
  private chain: Promise<void> = Promise.resolve()
  private timer: ReturnType<typeof setTimeout> | null = null
  private wake: ReturnType<typeof setTimeout> | null = null
  private closed = false
  private saved = ''
  private shown = ''

  constructor(private d: CalSyncDeps) {
    try {
      const r = JSON.parse(readFileSync(d.file, 'utf8')) as { links?: Link[]; news?: News[] }
      for (const l of r.links ?? []) if (l?.id && l.day) this.links.set(l.id, l)
      this.fresh = r.news ?? []
    } catch { /* 처음이거나 깨졌다 — 줄의 `gcal:` 과 구글의 번호로 다시 잇는다 */ }
  }
  private now(): number { return this.d.now?.() ?? Date.now() }

  // ── 화면이 묻는 것 ──
  link(id: string): Link | undefined { return this.links.get(id) }
  /** `slot` 을 주면 «방금 옮겨서 아직 안 보낸 것» 도 넣는 중으로 친다 */
  mark(id: string, slot?: Slot): CalMark | undefined {
    const l = this.links.get(id), same = !l || !slot || l.locked || sameSlot(l, slot)
    if (l?.gid && l.locked) return l.apart || (slot && !sameTime(l, slot)) ? 'apart' : 'ok'
    if (this.out && (l?.mark !== 'ok' || !same)) return 'auth'
    return l?.mark === 'ok' && !same ? 'busy' : l?.mark
  }
  get paused(): boolean { return this.out }
  /** 할 일로 이미 보이는 칸의 구글 번호 — 줄에서는 뗐지만 아직 빼는 중인 것도 들어 있다. 시각이 다른 잠긴 일정은 빼서 따로 보이게 한다 */
  gids(): string[] { return [...this.links.values()].flatMap((l) => (l.gid && !l.apart ? [l.gid] : [])) }
  held(): string[] { return [...this.links.values()].filter((l) => l.held).map((l) => l.id) }
  late(): number { return [...this.links.values()].filter((l) => l.mark === 'late').length }
  news(): News[] { return this.fresh.filter((n) => this.now() - n.ts < NEWS_MS) }
  seen(id: string): void { this.fresh = this.fresh.filter((n) => n.id !== id); this.save() }

  // ── 사람이 시키는 것 ──
  /** 한꺼번에 많이 사라진 것 — 빼거나, 구글에 두고 짝만 끊는다 */
  release(remove: boolean): void {
    for (const l of this.links.values()) if (l.held) { if (remove) { l.held = false; l.sure = true; l.next = 0 } else this.links.delete(l.id) }
    this.save(); this.kick()
  }
  /** 다시 잇기 · 다시 넣기 · 계정을 새로 이었을 때 */
  retry(): void {
    this.out = false; this.readAt = -Infinity
    for (const l of this.links.values()) { l.next = 0; if (l.mark === 'auth') l.mark = 'late' }
    this.save(); this.kick()
  }
  /** 구글을 새로 읽는다 — 화면을 열거나 창으로 돌아왔을 때 */
  look(): void { this.readAt = -Infinity; this.kick() }

  // ── 차례 ──
  kick(): void { if (!this.timer && !this.closed) { this.timer = setTimeout(() => this.fire(), WAIT_MS); this.timer.unref?.() } }
  private fire(): void {
    if (this.timer) clearTimeout(this.timer); this.timer = null
    this.chain = this.chain.then(() => this.run()).catch((e) => this.d.log?.(`캘린더 맞추기 실패: ${(e as Error).message}`))
  }
  async idle(): Promise<void> { for (;;) { if (this.timer) this.fire(); const c = this.chain; await c; if (c === this.chain && !this.timer) return } }
  close(): void { this.closed = true; for (const t of [this.timer, this.wake]) if (t) clearTimeout(t); this.timer = this.wake = null }

  private async run(): Promise<void> {
    const g = this.d.gcal; if (this.d.owner?.() === false) return
    try {
      if (g.on) { await this.read(); if (this.out) this.absorb(this.d.scan()) }
      const checked = new Set<string>()
      for (let i = 0; i < 1000 && g.on && !this.out && !this.closed; i++) {
        const op = this.settle(); if (!op) break
        this.show()
        await this.call(op, checked)
      }
    } finally { this.remote = null; this.save(); this.show(); this.alarm() }
  }

  /** 파일이 지금 바라는 것을 장부에 옮긴다 — 로그인이 풀려 있어도 한다. 그사이 끝냄을 취소한 줄이 «기록» 으로 남지 않게 */
  private absorb(s: Scan): void {
    const now = this.now(), today = ymd(new Date(now)), timed = new Set(s.want.map((w) => w.id))
    // 줄은 있는데 시각을 뗐다 — 끝낸 일이라도 이제 기록이 아니다
    for (const l of this.links.values()) if (!timed.has(l.id) && s.seen.has(l.id)) l.done = false
    for (const w of s.want) {
      // 한 일정은 한 줄만 갖는다. 갖고 있던 줄이 없어졌으면 이 줄이 이어받고(번호 표식을 잃은 옛 사본), 살아 있으면 이 줄은 제 일정을 새로 만든다(복사한 줄)
      if (w.gid && this.links.get(w.id)?.gid !== w.gid) {
        const o = [...this.links.values()].find((x) => x.id !== w.id && (x.gid ?? x.hint) === w.gid)
        if (o && !s.seen.has(o.id) && s.read.has(o.botId)) this.links.delete(o.id)
        else if (o) { delete w.gid; this.d.stamp(w.id, undefined) }
      }
      // 짝을 잊은 줄이 번호를 달고 돌아왔다(오려 뒀다 붙이기 · 장부를 잃음) — 번호부터 적어 둔다. 다시 잇기 전에 시각을 떼도 뺄 수 있게
      if (!this.links.has(w.id) && w.gid && w.day >= today) this.links.set(w.id, { id: w.id, botId: w.botId, ...slotOf(w), hint: w.gid, mark: 'busy', done: w.done, tries: 0, next: 0, changedAt: 0 })
      const l = this.links.get(w.id); if (!l) continue
      l.botId = w.botId; l.done = w.done; l.held = l.sure = false; delete l.goneAt
      if (!l.gid) continue
      l.apart = l.locked && (l.odd || !sameTime(w, l))
      const saw = timeKey(w), same = sameSlot(w, l) && !l.sent
      // 원래 시각으로 되돌린 것도 다시 정한 것이다 — 그사이 구글에서 고쳤으면 견줄 때 쓴다
      if (l.saw !== saw) { if (l.saw !== undefined || !sameTime(w, l)) l.changedAt = now; l.saw = saw }
      if (same || l.locked) { l.mark = 'ok'; l.next = 0; delete l.fails }   // 못 보내는 사이 도로 같아졌으면 할 일이 없다
      if (w.gid !== l.gid) this.d.stamp(w.id, l.gid)
    }
  }
  /** 파일을 읽어 셈하고, 구글을 안 불러도 되는 것은 그 자리에서 끝낸다. 구글을 불러야 할 첫 일을 돌려준다 */
  private settle(): Op | null {
    for (let i = 0; i < 1000; i++) {
      const s = this.d.scan(), now = this.now()
      this.absorb(s)
      const p = planSync({ ...s, links: [...this.links.values()], remote: this.remote, now })
      for (const l of this.links.values()) { if (p.gone[l.id]) l.goneAt = p.gone[l.id]; l.held = p.hold.includes(l.id) }
      const here = p.ops.filter((o) => o.k === 'pull' || o.k === 'unplace' || o.k === 'forget' || (o.k === 'adopt' && this.find(o.gid)))
      if (!here.length) { this.save(); return p.ops[0] ?? null }
      for (const o of here) this.local(o, s)
      this.save()
    }
    return null
  }
  private find(gid: string): Remote | undefined { return this.remote?.find((r) => r.gid === gid) }
  private put(r: Remote): void { this.remote = [...(this.remote ?? []).filter((x) => x.gid !== r.gid), r] }

  private local(o: Op, s: Scan): void {
    const w = s.want.find((x) => x.id === o.id)
    if (o.k === 'forget') { this.links.delete(o.id); if (w?.gid) this.d.stamp(o.id, undefined); return }
    if (o.k === 'adopt') {
      const r = this.find(o.gid)!
      this.links.set(o.id, { id: o.id, botId: w!.botId, ...slotOf(r), gid: r.gid, url: r.url, updated: r.updated, locked: r.locked, mark: 'ok', done: false, tries: 0, next: 0, changedAt: 0 })
      if (w!.gid !== r.gid) this.d.stamp(o.id, r.gid)
      return
    }
    if (o.k !== 'pull' && o.k !== 'unplace') return
    const l = this.links.get(o.id), r = l?.gid ? this.find(l.gid) : undefined
    this.d.apply(o)
    this.tell({ id: o.id, title: w!.title, was: slotOf(w!), ts: this.now(), ...(o.k === 'pull' ? { now: { ...slotOf(w!), day: o.day, at: o.at, min: o.min } } : {}) })
    if (o.k === 'unplace') { this.links.delete(o.id); return }
    if (l) { l.day = o.day; l.at = o.at; l.min = o.min; l.changedAt = 0; l.saw = timeKey(l); l.updated = r?.updated; l.mark = 'ok'; l.next = 0; delete l.fails; delete l.sent }
  }
  /** 같은 일이 연달아 바뀌면 맨 처음 값을 남긴다 — 되돌리면 사람이 정했던 시각으로 간다 */
  private tell(n: News): void { const old = this.news().find((x) => x.id === n.id); this.fresh = [...this.news().filter((x) => x.id !== n.id), old ? { ...n, was: old.was } : n] }

  private async read(): Promise<void> {
    const now = this.now(); if (now - this.readAt < GCAL_FRESH_MS) return
    if (!this.links.size && !this.d.scan().want.length) return
    this.readAt = now
    const shift = (n: number) => { const t = new Date(now); return ymd(new Date(t.getFullYear(), t.getMonth(), t.getDate() + n)) }
    const from = shift(-PAST_DAYS), to = shift(AHEAD_DAYS)
    try {
      const got = await this.d.gcal.mine(from, to), have = new Set(got.map((r) => r.gid))
      // 목록에 안 보인다고 지워진 것은 아니다(범위 밖으로 옮겼을 수 있다) — 하나씩 물어보고 정한다
      for (const l of [...this.links.values()]) {
        if (!l.gid || have.has(l.gid) || l.day < from || l.day >= to) continue
        const r = await this.d.gcal.check(l.gid); if (r) got.push(r); else this.lose(l.id)
      }
      this.remote = got
      const back = this.out; this.out = false   // 풀린 채 앱이 다시 켜졌으면 `out` 은 잊었어도 장부의 auth 가 남아 있다
      for (const l of this.links.values()) if (back || l.mark === 'auth') { l.next = 0; if (l.mark === 'auth') l.mark = 'late' }
      for (const r of got) this.note(r)
    } catch (e) {
      this.remote = null
      if (e instanceof GcalError && e.kind === 'auth') this.out = true
      this.d.log?.(`캘린더에서 내 칸을 못 읽었어요: ${(e as Error).message}`)
    }
  }
  /** 읽은 것 중 우리가 고칠 필요가 없는 사실만 장부에 옮긴다 */
  private note(r: Remote): void {
    const l = [...this.links.values()].find((x) => x.gid === r.gid); if (!l || r.gone) return
    l.locked = r.locked; l.odd = r.locked && !(r.min >= 1 && r.min <= 600); l.url = r.url ?? l.url; delete l.cut
    if (l.sent) { if (sameSlot(r, l.sent)) Object.assign(l, l.sent, { updated: r.updated }); delete l.sent }
    if (r.updated > (l.updated ?? 0) && r.day === l.day && r.at === l.at && r.min === l.min) l.updated = r.updated
  }
  /** 구글에 아예 없는 번호(다른 계정의 짝 · 오래전에 지운 것) — 지웠다는 증거가 아니므로 시각은 두고 번호만 버린다 */
  private lose(id: string): void { this.links.delete(id); this.d.stamp(id, undefined) }

  private async call(op: Op, checked: Set<string>): Promise<void> {
    const g = this.d.gcal, w = op.k === 'create' || op.k === 'adopt' ? this.d.scan().want.find((x) => x.id === op.id) : undefined
    let l = this.links.get(op.id)
    if (op.k === 'create' && l?.gid) { this.d.stamp(op.id, undefined); delete l.gid; delete l.updated; delete l.sent; delete l.cut; l.tries = 0 }
    if (!l) { if ((op.k !== 'create' && op.k !== 'adopt') || !w) return; l = { id: op.id, botId: w.botId, ...op.slot, mark: 'busy', done: false, tries: 0, next: 0, changedAt: 0 }; this.links.set(op.id, l) }
    if (op.k === 'adopt') l.hint = op.gid
    const link = l
    try {
      if (op.k === 'update' || op.k === 'remove' || op.k === 'adopt') {
        const gid = op.gid
        if (!gid) { const r = await g.find(op.id); if (r) { this.put(r); Object.assign(link, slotOf(r), { gid: r.gid, locked: r.locked, updated: r.updated, url: r.url }) } else this.links.delete(op.id); return }
        if (!checked.has(gid)) {
          if (op.k !== 'adopt') link.mark = 'busy'
          const r = await g.check(gid); checked.add(gid)
          if (r) { this.put(r); this.note(r) } else if (op.k === 'remove') this.links.delete(op.id); else this.lose(op.id)
          return
        }
      }
      if (op.k === 'create') {
        Object.assign(link, op.slot, { mark: 'busy' }); delete link.hint
        if (w?.gid) this.d.stamp(op.id, undefined)   // 지워진 옛 번호를 줄에 남기면, 새로 만들다 답을 잃었을 때 엉뚱한 것을 좇는다
        // 늘 먼저 찾아본다 — 지난번 답을 못 받았거나, 다른 맥이 방금 넣었을 수 있다
        const had = await g.find(op.id); if (had && ![...this.links.values()].some((x) => x.gid === had.gid)) { this.put(had); link.next = 0; return }
        if (op.only) { this.links.delete(op.id); return }
        link.tries++; this.save()
        const r = await g.create(op.id, op.slot); this.put(r); checked.add(r.gid)
        Object.assign(link, { gid: r.gid, url: r.url, updated: r.updated, mark: 'ok', tries: 0, next: 0, changedAt: 0 }); this.save()
        this.d.stamp(op.id, r.gid); return
      }
      link.tries++; link.mark = 'busy'; this.save()
      if (op.k === 'update') {
        link.sent = op.slot; this.save()
        const r = await g.update(op.id, op.gid, op.slot); this.put(r)
        Object.assign(link, op.slot, { url: r.url ?? link.url, updated: r.updated, mark: 'ok', tries: 0, next: 0, changedAt: 0 }); delete link.sent
      } else if (op.k === 'remove') { link.cut = true; this.save(); await g.remove(op.gid!); this.remote = (this.remote ?? []).filter((x) => x.gid !== op.gid); this.links.delete(op.id); this.d.stamp(op.id, undefined) }
    } catch (e) {
      const kind = e instanceof GcalError ? e.kind : 'net'
      this.d.log?.(`캘린더 ${op.k} 실패(${kind}): ${(e as Error).message}`)
      if (kind === 'gone') { if (op.k === 'remove') this.links.delete(op.id); else this.lose(op.id); return }
      if (kind === 'auth') { this.out = true; link.mark = 'auth'; return }
      link.fails = (link.fails ?? 0) + 1; link.mark = 'late'; link.next = this.now() + RETRY[Math.min(link.fails, RETRY.length) - 1]
      return
    } finally { if (link.mark === 'ok') delete link.fails; this.save() }
  }

  // ── 장부 · 알림 ──
  private save(): void {
    const s = JSON.stringify({ links: [...this.links.values()], news: this.news() }); if (s === this.saved) return
    try { atomicWrite(this.d.file, s); this.saved = s } catch (e) { this.d.log?.(`캘린더 장부를 못 썼어요: ${(e as Error).message}`) }
  }
  private show(): void {
    const s = JSON.stringify([this.out, [...this.links.values()].map((l) => [l.id, l.mark, !!l.held, !!l.gid, !!l.locked, !!l.apart, l.url]), this.news()])
    if (s !== this.shown) { this.shown = s; this.d.changed() }
  }
  /** 다시 할 때나 사라진 줄을 다시 볼 때까지 기다렸다 깬다. 이미 때가 지난 것은 1분마다 도는 것이 잡는다 */
  private alarm(): void {
    if (this.wake) clearTimeout(this.wake); this.wake = null
    if (this.closed || this.out || !this.d.gcal.on) return
    const now = this.now(), at = Math.min(...[...this.links.values()].flatMap((l) => [l.next, l.goneAt ? l.goneAt + 10_000 : 0]).filter((t) => t > now))
    if (Number.isFinite(at)) { this.wake = setTimeout(() => this.kick(), at - now + 50); this.wake.unref?.() }
  }
}
