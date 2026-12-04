import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { randomBytes } from 'node:crypto'
import { delegNeedle, resultNeedle, turnAnswer, type ChatLine, type DelegResult } from '../core/delegate'

/**
 * 🔴 EC · 위임 표 — 원 편지 id → 넘긴 일(받은 봇·세션) (2026-12-04 Dave 승인 · 설계 의견은 할일이 답 편지 re 20261204-090111-halili-a521).
 *
 * 흐름 — ① 채널 세션이 `bot_send` 로 일을 넘기면 `add` ② 받은 세션의 그 턴이 끝나면 `ended` — 같은 원 편지의 일이 다 끝났으면 묶음을 돌려준다
 *   ③ 호스트가 묶음을 채널 세션에 넣고 `returned` ④ 채널이 원 편지에 `re` 를 단 편지를 쓰면 `sent` ⑤ 넣은 결과의 턴이 끝났는데 편지가 없으면
 *   `retEnded` 가 돌려주고 호스트가 그 턴의 마지막 답으로 `done` 편지를 쓴다.
 * 🔴 호스트가 다시 떠도 잃지 않는다 — 앱이 스스로 업데이트하며 재시작한다. `<dataDir>/delegations.json` 에 쓴다.
 * 오래된 것(`KEEP_MS`)은 버린다 — 넘긴 세션이 끝내 안 끝난 일까지 영원히 들고 있지 않는다.
 */
export interface Deleg { id: string; peerId: string; re: string; fromBot: string; fromSid: string; toBot: string; toBotName: string; toSid: string; at: number; done?: { at: number; ok: boolean; text: string } }
export interface Ret { gid: string; peerId: string; re: string; fromBot: string; sid: string; at: number; answered?: string; /** 채널이 말 없이 끝났을 때 쓸 원문(넘긴 봇들의 결과) */ fallback: string }
export interface Group { gid: string; peerId: string; re: string; fromBot: string; fromSid: string; results: DelegResult[] }

export const KEEP_MS = 3 * 24 * 3600_000

export class DelegationDesk {
  private ds: Deleg[] = []
  private rets: Ret[] = []
  constructor(private file?: string, private now: () => number = Date.now) {
    if (file && existsSync(file)) try { const j = JSON.parse(readFileSync(file, 'utf8')) as { ds?: Deleg[]; rets?: Ret[] }; this.ds = j.ds ?? []; this.rets = j.rets ?? [] } catch { /* 깨진 파일은 빈 표로 */ }
    this.prune()
  }
  static newId(): string { return `dg-${randomBytes(3).toString('hex')}` }

  add(d: Omit<Deleg, 'at' | 'done'>): void { this.ds.push({ ...d, at: this.now() }); this.save() }
  /** 아직 안 끝난 위임 수(검사·화면) */
  open(): Deleg[] { return this.ds.filter((d) => !d.done) }
  waiting(): Ret[] { return [...this.rets] }

  /**
   * 세션 하나의 턴이 끝났다 — 그 세션에 넘긴 일 중 표지가 든 턴이 끝난 것을 «끝남» 으로. 같은 원 편지(상대 · re)의 일이 **다** 끝났으면 묶음으로 돌려주고 표에서 뺀다.
   * `error` 면 실패로 적는다(결과 글은 그래도 싣는다).
   */
  ended(sid: string, items: readonly ChatLine[], error?: string): Group[] {
    let hit = false
    for (const d of this.ds) {
      if (d.done || d.toSid !== sid) continue
      const ans = turnAnswer(items, delegNeedle(d.id))
      if (ans === null) continue   // 아직 큐에 있다
      d.done = { at: this.now(), ok: !error, text: ans || (error ? `(턴이 오류로 끝났다 — ${error.split('\n').pop()?.slice(0, 300) ?? ''})` : '') }
      hit = true
    }
    if (!hit) return []
    const out: Group[] = []
    const keys = [...new Set(this.ds.filter((d) => d.done).map((d) => `${d.peerId}\n${d.re}`))]
    for (const k of keys) {
      const g = this.ds.filter((d) => `${d.peerId}\n${d.re}` === k)
      if (g.some((d) => !d.done)) continue
      const last = g[g.length - 1]
      out.push({ gid: DelegationDesk.newId(), peerId: last.peerId, re: last.re, fromBot: last.fromBot, fromSid: last.fromSid, results: g.map((d) => ({ bot: d.toBot, botName: d.toBotName, sid: d.toSid, ok: d.done!.ok, text: d.done!.text })) })
      this.ds = this.ds.filter((d) => !g.includes(d))
    }
    this.save()
    return out
  }
  /** 묶음을 채널 세션에 넣었다 — 그 턴이 답 편지 없이 끝나면 호스트가 대신 쓴다 */
  returned(g: Group, sid: string): void {
    const fallback = g.results.map((r) => `${r.botName}${r.ok ? '' : ' (실패)'}: ${r.text || '(답 없이 턴이 끝났다)'}`).join('\n\n').slice(0, 6000)
    this.rets.push({ gid: g.gid, peerId: g.peerId, re: g.re, fromBot: g.fromBot, sid, at: this.now(), fallback }); this.save()
  }
  /** 나가는 편지 — 넣은 뒤에 원 편지에 `re` 로 답했으면 그 결과는 돌려준 것이다 */
  sent(peerId: string, re: string | undefined, id: string): void {
    if (!re) return
    let hit = false
    for (const r of this.rets) if (r.peerId === peerId && r.re === re && !r.answered) { r.answered = id; hit = true }
    if (hit) this.save()
  }
  /**
   * 채널 세션의 턴이 끝났다 — 넣은 결과의 턴이 끝난 것을 표에서 빼고, 답 편지가 없던 것은 `{ ret, answer }` 로 돌려준다(호스트가 `done` 편지를 쓴다).
   * 채널은 갈아탈 수 있다(새 세션 id) — 세션 id 가 아니라 «이 세션 대화에 결과 표지가 있나» 로 찾는다.
   */
  retEnded(peerId: string, items: readonly ChatLine[]): { ret: Ret; answer: string }[] {
    const out: { ret: Ret; answer: string }[] = []
    const keep: Ret[] = []
    for (const r of this.rets) {
      const ans = r.peerId === peerId ? turnAnswer(items, resultNeedle(r.gid)) : null
      if (ans === null) { keep.push(r); continue }
      if (!r.answered) out.push({ ret: r, answer: ans })
    }
    if (keep.length !== this.rets.length) { this.rets = keep; this.save() }
    return out
  }

  private prune(): void {
    const t = this.now()
    this.ds = this.ds.filter((d) => t - d.at < KEEP_MS)
    this.rets = this.rets.filter((r) => t - r.at < KEEP_MS)
  }
  private save(): void {
    this.prune()
    if (!this.file) return
    try {
      mkdirSync(dirname(this.file), { recursive: true })
      const tmp = `${this.file}.${process.pid}.tmp`
      writeFileSync(tmp, JSON.stringify({ ds: this.ds, rets: this.rets }))
      renameSync(tmp, this.file)
    } catch { /* 표는 메모리에 남는다 — 다음 저장에 다시 */ }
  }
}
