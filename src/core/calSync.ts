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
/** 넣는 중 · 들어감 · 아직 안 들어감 · 연결 안 됨 · 구글과 다름(참석자나 반복이 있어 구글 쪽을 안 고친 일정) */
export type CalMark = 'busy' | 'ok' | 'late' | 'auth' | 'apart'
/** 장부 한 줄 — `Slot` 은 마지막으로 구글과 같았던 값(아직 못 넣었으면 넣으려던 값) */
export interface Link extends Slot {
  id: string; botId: string; gid?: string; url?: string; mark: CalMark; done: boolean
  /** 구글을 부르기 시작한 횟수 — 0 이면 구글에 있을 리가 없다 */
  tries: number
  /** 연달아 못 부른 횟수 — 다시 하는 사이가 벌어진다 */
  fails?: number
  next: number
  /** 사람이 마지막으로 시각을 다시 정한 것을 본 때(이름만 바꾼 것은 아니다) · `saw` 는 그때 본 시각 */
  changedAt: number
  saw?: string
  /** 고쳐 달라고 보냈는데 답을 못 받은 값 — 구글이 이 값일 수도, `Slot` 그대로일 수도 있다. 다시 읽어서 정한다 */
  sent?: Slot
  /** 아직 못 이은 줄에 적혀 있던 구글 번호 — 잇기 전에 줄이 지워져도 뺄 수 있게 */
  hint?: string
  /** 빼 달라고 보냈는데 답을 못 받았다 — 구글에서 지워졌어도 사람이 지운 것이 아니다 */
  cut?: boolean
  /** 구글이 말한 마지막으로 바뀐 때 — 이보다 낡은 읽기는 버린다 */
  updated?: number
  locked?: boolean
  /** 잠긴 일정이 할 일로 못 옮길 모양(종일 · 열 시간 넘음)이다 */
  odd?: boolean
  /** 잠긴 일정의 시각이 할 일과 다르다 — 화면은 구글 일정을 따로 보인다 */
  apart?: boolean
  /** 줄이 안 보이기 시작한 때 */
  goneAt?: number
  /** 한꺼번에 많이 지우게 돼 사람에게 묻는 중 · `sure` 는 빼라고 답한 것 */
  held?: boolean
  sure?: boolean
}
/** `gone` 은 지워진 것을 하나씩 확인한 뒤에만 참이다 · `locked` 는 참석자 · 반복 · 종일처럼 우리가 다루지 못하는 모양 */
export interface Remote extends Slot { gid: string; id?: string; updated: number; gone: boolean; locked: boolean; url?: string }
export type Op =
  | { k: 'create'; id: string; slot: Slot; /** 찾아만 보고 없으면 만들지 않는다 — 못 넣은 채 끝낸 일 */ only?: boolean }
  | { k: 'update'; id: string; gid: string; slot: Slot }
  | { k: 'remove'; id: string; gid?: string }
  | { k: 'adopt'; id: string; gid: string; slot: Slot }
  | { k: 'pull'; id: string; botId: string; day: string; at: number; min: number }
  | { k: 'unplace'; id: string; botId: string }
  | { k: 'forget'; id: string }

export const GONE_MS = 10_000, HOLD_N = 5
export const slotOf = (s: Slot): Slot => ({ title: s.title, day: s.day, at: s.at, min: s.min })
export const timeKey = (s: Slot): string => `${s.day} ${s.at} ${s.min}`
export const sameTime = (a: Slot, b: Slot): boolean => a.day === b.day && a.at === b.at && a.min === b.min
export const sameSlot = (a: Slot, b: Slot): boolean => sameTime(a, b) && a.title === b.title

export function planSync(a: { want: Want[]; seen: Set<string>; read: Set<string>; links: Link[]; remote: Remote[] | null; now: number }): { ops: Op[]; hold: string[]; gone: Record<string, number> } {
  const { now } = a; const ops: Op[] = [], gone: Record<string, number> = {}; const cut: { l: Link; op: Op }[] = []
  const wants = new Map(a.want.map((w) => [w.id, w])), links = new Map(a.links.map((l) => [l.id, l]))
  const byGid = new Map((a.remote ?? []).map((r) => [r.gid, r])), byId = new Map((a.remote ?? []).filter((r) => r.id && !r.gone).map((r) => [r.id!, r]))
  const today = ymd(new Date(now)), owner = new Map(a.links.flatMap((l) => (l.gid ? [[l.gid, l.id] as const] : [])))

  for (const w of a.want) {
    const l = links.get(w.id), slot = slotOf(w)
    if (!l?.gid) {
      if (l?.mark === 'auth' || (l ? l.next > now : w.done || w.day < today)) continue
      if (w.done && !l!.tries && !l!.hint) { ops.push({ k: 'forget', id: w.id }); continue }
      const f = byId.get(w.id), r = f && !owner.has(f.gid) ? f : w.gid ? byGid.get(w.gid) : undefined, gid = r?.gid ?? w.gid
      // 🔴 짝이 없던 줄이다 — 지워진 것이 사람 손인지, 줄이 사라진 사이 우리가 뺀 것인지 모른다. 시각은 사람이 정한 것이니 떼지 않고 다시 넣는다
      if (r?.gone && w.done) { ops.push({ k: 'forget', id: w.id }); continue }
      if (gid && !r?.gone) { ops.push({ k: 'adopt', id: w.id, gid, slot: r ? slotOf(r) : slot }); continue }
      ops.push({ k: 'create', id: w.id, slot, ...(w.done ? { only: true } : {}) }); continue
    }
    const r = byGid.get(l.gid), moved = !sameSlot(w, l) || !!l.sent
    if (r?.gone) {
      if (w.done) ops.push({ k: 'forget', id: w.id })
      else if (l.cut || l.changedAt > r.updated) ops.push({ k: 'create', id: w.id, slot })
      else ops.push({ k: 'unplace', id: w.id, botId: w.botId })
      continue
    }
    const locked = r ? r.locked : l.locked
    if (locked && (!r || l.odd)) continue
    const theirs = !!r && r.updated > (l.updated ?? 0) && !sameTime(r, l) && !(l.sent && sameSlot(r, l.sent))
    if (theirs && !w.done && l.changedAt <= r.updated) { ops.push({ k: 'pull', id: w.id, botId: w.botId, day: r.day, at: r.at, min: r.min }); continue }
    if (!locked && (moved || (theirs && l.changedAt > r.updated)) && l.mark !== 'auth' && l.next <= now) ops.push({ k: 'update', id: w.id, gid: l.gid, slot })
  }

  for (const l of a.links) {
    if (wants.has(l.id)) continue
    const here = a.seen.has(l.id), gid = l.gid ?? l.hint, r = gid ? byGid.get(gid) : undefined
    if (!here && !a.read.has(l.botId)) continue
    // 끝난 일과 어제까지의 칸은 기록이다 — 줄을 접거나 지워도 캘린더에 남긴다. 구글에 있을 리 없는 것과 남이 손댄 것은 짝만 끊는다
    if (r?.gone || (gid && owner.has(gid) && owner.get(gid) !== l.id) || l.locked || r?.locked || (!l.gid && !l.hint && !l.tries) || (!here && (l.done || l.day < today))) { ops.push({ k: 'forget', id: l.id }); continue }
    if (!here && !l.sure) {
      gone[l.id] = l.goneAt ?? now
      if (now - gone[l.id] < GONE_MS) continue
    }
    if (l.mark === 'auth' || l.next > now) continue
    cut.push({ l, op: { k: 'remove', id: l.id, ...(gid ? { gid } : {}) } })
  }
  const ask = cut.filter((c) => !c.l.sure), stop = ask.length > HOLD_N
  const hold = ask.filter((c) => stop || c.l.held).map((c) => c.l.id)
  for (const c of cut) if (!hold.includes(c.l.id)) ops.push(c.op)
  return { ops, hold, gone }
}
