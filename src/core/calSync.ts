import { ymd } from './due'

/**
 * 캘린더 맞추기의 셈 (CS · 2026-12-25 Dave «todo.md 기반으로 동작하고 동기화 되어야 해» · 기획 `01_기획/2026-12-25_기획_할일-타임박싱.md` §7)
 *
 * 왜 — 종전에는 단추를 누를 때마다 구글을 불렀다. 그래서 다른 화면에서 지우거나 봇이 파일을 고치면 캘린더가 안 따라왔고, 실패하면 그대로 끝났다.
 * 이제는 셋을 대조한다: 파일이 바라는 것(`want`) · 마지막으로 구글과 같았던 값(`links`) · 지금 구글에 있는 것(`remote`).
 * 누가 파일을 고쳤든 같은 길로 간다. 이 파일은 셈만 한다 — 파일도 구글도 부르지 않는다.
 *
 * 🔴 지우는 쪽은 늘 의심한다. Dropbox 가 파일을 잠깐 비우거나 폴더가 안 보이는 일이 있어서, 줄이 사라지면 10초 뒤 다시 보고,
 *    못 읽은 폴더의 것은 건드리지 않고, 한꺼번에 여섯 개부터는 사람에게 묻는다.
 */
export interface Slot { title: string; day: string; at: number; min: number }
/** 시각이 있는 줄 */
export interface Want extends Slot { id: string; botId: string; done: boolean; /** 줄에 적힌 `gcal:` */ gid?: string }
/** 넣는 중 · 들어감 · 아직 안 들어감 · 연결 안 됨 */
export type CalMark = 'busy' | 'ok' | 'late' | 'auth'
/** 장부 한 줄 — `Slot` 은 마지막으로 구글과 같았던 값(아직 못 넣었으면 넣으려던 값) */
export interface Link extends Slot {
  id: string; botId: string; gid?: string; url?: string; mark: CalMark; done: boolean
  /** 구글을 부르기 시작한 횟수 — 0 이면 구글에 있을 리가 없다 */
  tries: number
  /** 연달아 못 부른 횟수 — 다시 하는 사이가 벌어진다 */
  fails?: number
  next: number
  /** 파일이 `Slot` 과 달라진 것을 처음 본 때 */
  changedAt: number
  /** 구글이 말한 마지막으로 바뀐 때 — 이보다 낡은 읽기는 버린다 */
  updated?: number
  locked?: boolean
  /** 줄이 안 보이기 시작한 때 */
  goneAt?: number
  /** 한꺼번에 많이 지우게 돼 사람에게 묻는 중 · `sure` 는 빼라고 답한 것 */
  held?: boolean
  sure?: boolean
}
/** `gone` 은 지워진 것을 하나씩 확인한 뒤에만 참이다 · `locked` 는 참석자 · 반복 · 종일처럼 우리가 다루지 못하는 모양 */
export interface Remote extends Slot { gid: string; id?: string; updated: number; gone: boolean; locked: boolean; url?: string }
export type Op =
  | { k: 'create'; id: string; slot: Slot; look: boolean }
  | { k: 'update'; id: string; gid: string; slot: Slot }
  | { k: 'remove'; id: string; gid?: string }
  | { k: 'adopt'; id: string; gid: string; slot: Slot }
  | { k: 'pull'; id: string; botId: string; day: string; at: number; min: number }
  | { k: 'unplace'; id: string; botId: string }
  | { k: 'forget'; id: string }

export const GONE_MS = 10_000, HOLD_N = 5
export const slotOf = (s: Slot): Slot => ({ title: s.title, day: s.day, at: s.at, min: s.min })
const sameTime = (a: Slot, b: Slot): boolean => a.day === b.day && a.at === b.at && a.min === b.min
export const sameSlot = (a: Slot, b: Slot): boolean => sameTime(a, b) && a.title === b.title
const endMs = (s: Slot): number => { const [y, m, d] = s.day.split('-').map(Number); return new Date(y, m - 1, d, 0, s.at + s.min).getTime() }

export function planSync(a: { want: Want[]; seen: Set<string>; read: Set<string>; links: Link[]; remote: Remote[] | null; now: number }): { ops: Op[]; hold: string[]; gone: Record<string, number> } {
  const { now } = a; const ops: Op[] = [], gone: Record<string, number> = {}; const cut: { l: Link; op: Op }[] = []
  const wants = new Map(a.want.map((w) => [w.id, w])), links = new Map(a.links.map((l) => [l.id, l]))
  const byGid = new Map((a.remote ?? []).map((r) => [r.gid, r])), byId = new Map((a.remote ?? []).filter((r) => r.id && !r.gone).map((r) => [r.id!, r]))
  const today = ymd(new Date(now))

  for (const w of a.want) {
    const l = links.get(w.id), slot = slotOf(w)
    if (!l?.gid) {
      if (l?.mark === 'auth' || w.done || (l ? l.next > now : w.day < today)) continue
      const r = byId.get(w.id) ?? (w.gid ? byGid.get(w.gid) : undefined), gid = r?.gid ?? w.gid
      if (r?.gone) { ops.push({ k: 'unplace', id: w.id, botId: w.botId }); continue }
      if (gid) { ops.push({ k: 'adopt', id: w.id, gid, slot: r ? slotOf(r) : slot }); continue }
      ops.push({ k: 'create', id: w.id, slot, look: !!l && l.tries > 0 }); continue
    }
    const r = byGid.get(l.gid), moved = !sameSlot(w, l)
    if (r?.gone) {
      if (w.done) ops.push({ k: 'forget', id: w.id })
      else if (moved && l.changedAt > r.updated) ops.push({ k: 'create', id: w.id, slot, look: false })
      else ops.push({ k: 'unplace', id: w.id, botId: w.botId })
      continue
    }
    if (l.locked || r?.locked) continue
    const theirs = !!r && r.updated > (l.updated ?? 0) && !sameTime(r, l)
    if (theirs && !w.done && !(!sameTime(w, l) && l.changedAt > r.updated)) { ops.push({ k: 'pull', id: w.id, botId: w.botId, day: r.day, at: r.at, min: r.min }); continue }
    if (moved && l.mark !== 'auth' && l.next <= now) ops.push({ k: 'update', id: w.id, gid: l.gid, slot })
  }

  for (const l of a.links) {
    if (wants.has(l.id)) continue
    const here = a.seen.has(l.id), r = l.gid ? byGid.get(l.gid) : undefined
    if (!here && !a.read.has(l.botId)) continue
    // 끝난 일과 지난 칸은 기록이다 — 줄을 접거나 지워도 캘린더에 남긴다. 구글에 있을 리 없는 것과 남이 손댄 것은 짝만 끊는다
    if (r?.gone || l.locked || r?.locked || (!l.gid && !l.tries) || (!here && (l.done || endMs(l) < now))) { ops.push({ k: 'forget', id: l.id }); continue }
    if (!here && !l.sure) {
      gone[l.id] = l.goneAt ?? now
      if (now - gone[l.id] < GONE_MS) continue
    }
    if (l.mark === 'auth' || l.next > now) continue
    cut.push({ l, op: { k: 'remove', id: l.id, ...(l.gid ? { gid: l.gid } : {}) } })
  }
  const ask = cut.filter((c) => !c.l.sure), stop = ask.length > HOLD_N
  const hold = ask.filter((c) => stop || c.l.held).map((c) => c.l.id)
  for (const c of cut) if (!hold.includes(c.l.id)) ops.push(c.op)
  return { ops, hold, gone }
}
