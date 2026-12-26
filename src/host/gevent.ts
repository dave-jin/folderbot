import { randomBytes } from 'node:crypto'
import { daysBetween, endRule, rruleOf, toDetail, toGoogleState, whenOf, type EvDetail, type EvForm, type EvScope, type EvState, type PeopleFound, type RawEvent, type RawPerson } from '../core/event'
import { addDays } from '../core/day'
import { firstDayOf, anchor, formatRule, parseRule, shiftRule } from '../core/repeat'
import type { GoogleApi, Mail, RawCal } from './gapi'
import { GcalError, PEOPLE_SCOPES } from './gauth'

/**
 * 일정 상세의 일꾼 (EV · 2026-12-26) — 읽기 · 만들기 · 고치기 · 지우기 · 초대에 답하기 · 사람 찾기 · 되돌리기.
 *
 * - 고치기 바로 앞에 다시 읽어서, 사람이 본 판(`etag`)과 다르면 멈춘다. 고칠 수 있는지도 화면을 믿지 않고 여기서 정한다.
 * - 반복 일정은 셋으로 가른다: 이 일정만(그 회차) · 이 일정부터 뒤로(앞의 것을 거기서 끊고 새 반복을 만든다 — 구글 안내의 방법) · 모든 일정(원본).
 * - 🔴 메일은 사람이 «메일 보내고» 를 누른 부름(`mail`)에서만 나간다. 메일이 나간 일은 되돌리기를 주지 않는다 — 받은 사람의 메일은 거둘 수 없다. 되돌리기는 초대한 사람에게 메일을 보내지 않는다.
 */
export interface EvDeps {
  api: GoogleApi; direct: () => boolean; me: () => string | undefined; now: () => number
  cals: () => Promise<RawCal[]>; info: (c: RawCal) => { name: string; color: string }
  lock: (raw: unknown, role?: string) => string
  /** 한 건만 바뀌었다 — 들고 있던 날들에 바로 옮긴다(없으면 뺀다) */
  swap: (id: string, raw: unknown | null) => void
  /** 여러 날이 바뀌었다 — 들고 있던 것을 다음에 새로 읽는다 */
  reload: () => void
  has: (scope: string) => Promise<boolean>
  rfc: (day: string, min: number) => string
}
interface Loaded { cal: RawCal; raw: RawEvent; master: RawEvent | null; view: EvDetail; lock: string }
type Body = Record<string, unknown>
const TZ = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone
const STALE = '그사이 구글에서 바뀐 일정이에요 — 새로 읽었어요', ODD = '구글에서 정한 반복이라 요일과 날은 구글 캘린더에서 바꿔 주세요'
const COPY = ['summary', 'description', 'location', 'attendees', 'reminders', 'colorId', 'visibility', 'transparency', 'guestsCanModify', 'guestsCanInviteOthers', 'guestsCanSeeOtherGuests', 'conferenceData']
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b)
const others = (e: RawEvent | null): boolean => !!e?.attendees?.some((a) => !a.self && !a.resource)

export class GEvents {
  private undos = new Map<string, () => Promise<void>>()
  private warm = 0
  constructor(private d: EvDeps) {}

  private async load(cal: string, id: string): Promise<Loaded> {
    if (!this.d.direct()) throw new GcalError('lock', '구글에 직접 이으면 여기서 고칠 수 있어요')
    const c = (await this.d.cals()).find((x) => x.id === cal); if (!c) throw new GcalError('gone', '그 캘린더를 찾지 못했어요')
    let raw: RawEvent; try { raw = await this.d.api.full(cal, id) } catch (e) { if (e instanceof GcalError && e.kind === 'gone') this.d.swap(id, null); throw e }
    if (raw.status === 'cancelled') { this.d.swap(id, null); throw new GcalError('gone', '구글에서 지운 일정이에요') }
    const master = raw.recurringEventId ? await this.d.api.full(cal, raw.recurringEventId) : null, lock = this.d.lock(raw, c.accessRole), i = this.d.info(c)
    const view = toDetail(raw, master, { cal, calName: i.name, color: i.color, lock }); if (!view) throw new GcalError('net', '일정의 때를 못 읽었어요')
    return { cal: c, raw, master, view, lock }
  }
  async detail(cal: string, id: string): Promise<EvDetail> { return (await this.load(cal, id)).view }

  /** 고쳐도 되는지 다시 본다 */
  private async open(cal: string, id: string, etag: string): Promise<Loaded> {
    const x = await this.load(cal, id); if (x.lock) throw new GcalError('lock', `${x.lock} — 구글 캘린더에서 고쳐 주세요`)
    if (etag && x.raw.etag !== etag) { this.d.swap(id, { ...x.raw, _cal: cal }); throw new GcalError('stale', STALE) }
    return x
  }
  private keep(f: () => Promise<void>): string { const k = randomBytes(9).toString('base64url'); this.undos.set(k, f); for (const o of this.undos.keys()) { if (this.undos.size <= 20) break; this.undos.delete(o) } return k }
  async undo(key: string): Promise<void> { const f = this.undos.get(key); if (!f) throw new GcalError('gone', '되돌릴 것이 없어요'); this.undos.delete(key); await f(); this.d.reload() }

  // ── 구글의 모양으로 ──
  private when(day: string, at: number, min: number, allDay: boolean, tz?: string | null): Body {
    return allDay ? { start: { date: day, dateTime: null, timeZone: null }, end: { date: addDays(day, Math.max(1, Math.round(min / 1440))), dateTime: null, timeZone: null } }
      : { start: { dateTime: this.d.rfc(day, at), date: null, timeZone: tz ?? TZ() }, end: { dateTime: this.d.rfc(day, at + min), date: null, timeZone: tz ?? TZ() } }
  }
  /** 때와 반복을 뺀 칸들 — 지금과 같은 것은 싣지 않는다 */
  private fields(to: Partial<EvForm>, cur: RawEvent | null, view: EvDetail | null, cal: RawCal): Body {
    const b: Body = {}, me = this.d.me()
    if (to.title !== undefined && to.title !== view?.title) b.summary = to.title
    if (to.place !== undefined && to.place !== (view?.place ?? '')) b.location = to.place
    if (to.desc !== undefined && to.desc !== (view?.desc ?? '')) b.description = to.desc
    if (to.alarm !== undefined && to.alarm !== (view?.alarm ?? 'cal')) b.reminders = to.alarm === 'cal' ? { useDefault: true, overrides: [] } : { useDefault: false, overrides: to.alarm === null ? [] : [{ method: 'popup', minutes: to.alarm }] }
    if (to.people) {
      const was = cur?.attendees ?? [], low = (s?: string) => (s ?? '').toLowerCase(), want = to.people.filter((p) => low(p.mail) !== low(me)), old = was.filter((a) => !a.self)
      if (!same(want.map((p) => low(p.mail)).sort(), old.filter((a) => !a.resource).map((a) => low(a.email)).sort())) {
        const rest: RawPerson[] = [...old.filter((a) => a.resource), ...want.map((p) => old.find((a) => low(a.email) === low(p.mail)) ?? { email: p.mail, ...(p.name ? { displayName: p.name } : {}) })]
        const self = was.find((a) => a.self) ?? (me && cal.primary ? { email: me, responseStatus: 'accepted' } : null)
        b.attendees = rest.length ? [...(self ? [self] : []), ...rest] : []
      }
    }
    if (to.meet === true && !view?.meet) b.conferenceData = { createRequest: { requestId: randomBytes(12).toString('hex'), conferenceSolutionKey: { type: 'hangoutsMeet' } } }
    if (to.meet === false && view?.meet) b.conferenceData = null
    return b
  }
  /** 보낸 칸의 앞 모습 — 되돌릴 때 그대로 다시 보낸다 */
  private past(cur: RawEvent, b: Body): Body {
    const w = (x: RawEvent['start']) => ({ date: x?.date ?? null, dateTime: x?.dateTime ?? null, timeZone: x?.timeZone ?? null })
    return Object.fromEntries(Object.keys(b).map((k) => [k, k === 'start' || k === 'end' ? w(cur[k]) : k === 'recurrence' ? cur.recurrence ?? [] : k === 'attendees' ? cur.attendees ?? [] : cur[k] ?? null]))
  }
  private undoWrite(cal: string, id: string, was: Body, etag?: string): () => Promise<void> { return async () => { try { await this.d.api.write(cal, id, was, 'none', etag) } catch (e) { throw e instanceof GcalError && e.kind === 'stale' ? new GcalError('stale', '그사이 구글에서 바뀌어서 되돌리지 못했어요') : e } } }
  private async patch(cal: string, cur: RawEvent, b: Body, mail: Mail): Promise<{ raw: RawEvent; undo: () => Promise<void> }> {
    let raw: RawEvent; try { raw = await this.d.api.write(cal, cur.id, b, mail, cur.etag) } catch (e) { if (e instanceof GcalError && e.kind === 'stale') { this.d.reload(); throw new GcalError('stale', STALE) } throw e }
    return { raw, undo: this.undoWrite(cal, cur.id, this.past(cur, b), raw.etag) }
  }

  // ── 만들기 · 고치기 · 지우기 ──
  async add(cal: string, to: Partial<EvForm>, mail: boolean): Promise<{ key?: string; id: string }> {
    if (!this.d.direct()) throw new GcalError('lock', '구글에 직접 이으면 여기서 만들 수 있어요')
    const all = await this.d.cals(), c = cal ? all.find((x) => x.id === cal) : all.find((x) => x.primary); if (!c || !/^(owner|writer)$/.test(c.accessRole ?? '')) throw new GcalError('lock', '이 캘린더에는 만들 수 없어요')
    if (!to.title || !to.day || to.min === undefined) throw new GcalError('lock', '일정 이름과 날짜를 적어 주세요')
    const r = to.rule ? anchor(parseRule(to.rule)!, to.day) : null, day = r ? firstDayOf(r, to.day) ?? to.day : to.day
    const raw = await this.d.api.write(c.id, null, { ...this.fields(to, null, null, c), ...this.fresh(this.when(day, to.at ?? 0, to.min, !!to.allDay)), ...(r ? { recurrence: [`RRULE:${formatRule(r, !to.allDay)}`] } : {}) }, mail && others({ id: '', attendees: to.people?.map((p) => ({ email: p.mail })) }) ? 'all' : 'none')
    this.d.reload(); return { id: raw.id, ...(mail && to.people?.length ? {} : { key: this.keep(async () => { await this.d.api.cut(c.id, raw.id, 'none') }) }) }
  }
  /** 새로 만들 때는 빈 칸(null)을 싣지 않는다 */
  private fresh(b: Body): Body { const f = (x: unknown) => Object.fromEntries(Object.entries(x as object).filter(([, v]) => v !== null)); return { ...b, start: f(b.start), end: f(b.end) } }

  async save(cal: string, id: string, etag: string, to: Partial<EvForm>, scope: EvScope, mail: boolean): Promise<{ key?: string }> {
    const x = await this.open(cal, id, etag), { raw, master, view } = x, moved = to.day !== undefined && !same([to.day, to.at, to.min, to.allDay], [view.day, view.at, view.min, view.allDay]), ruled = to.rule !== undefined && to.rule !== view.rule
    if (master && scope === 'one' && ruled) throw new GcalError('lock', '반복은 이 일정만 따로 바꿀 수 없어요')
    const send: Mail = mail && (others(raw) || !!to.people?.length) ? 'all' : 'none', done = (undo: () => Promise<void>) => (send === 'all' ? {} : { key: this.keep(undo) })
    if (!master || scope === 'one') {
      const b = this.fields(to, raw, view, x.cal)
      if (moved || (ruled && to.rule)) {
        const r = ruled && to.rule ? anchor(parseRule(to.rule)!, to.day ?? view.day) : null, day = to.day ?? view.day
        Object.assign(b, this.when(r ? firstDayOf(r, day) ?? day : day, to.at ?? view.at, to.min ?? view.min, to.allDay ?? view.allDay, raw.start?.timeZone), r ? { recurrence: [`RRULE:${formatRule(r, !(to.allDay ?? view.allDay))}`] } : {})
      }
      if (!Object.keys(b).length) return {}
      const r = await this.patch(cal, raw, b, send); if (b.recurrence) this.d.reload(); else this.d.swap(id, { ...r.raw, _cal: cal }); return done(r.undo)
    }
    if (scope === 'after' && !this.first(raw, master)) return done(await this.split(x, to, moved, ruled, send))
    // 모든 일정 — 본 것이 옮겨진 만큼 원본도 옮긴다
    const mv = whenOf(master)!, b = this.fields(to, master, toDetail(master, null, { cal, calName: '', color: '' }), x.cal), rec = master.recurrence ?? []
    if (moved || ruled) {
      const by = moved ? daysBetween(view.day, to.day!) : 0, allDay = to.allDay ?? mv.allDay, rule = this.ruleFor(to, ruled, by, view, rruleOf(rec)), at = moved ? to.at! : mv.at, min = moved ? to.min! : mv.min
      const from = rule === null ? to.day ?? view.day : addDays(mv.day, by), r = rule && parseRule(rule), day = r ? firstDayOf(anchor(r, from), from) ?? from : from
      Object.assign(b, this.when(day, at, min, allDay, master.start?.timeZone), { recurrence: rule === null ? [] : [`RRULE:${r ? formatRule(anchor(r, day), !allDay) : rule}`, ...rec.filter((l) => !/^RRULE:/i.test(l))] })
    }
    if (!Object.keys(b).length) return {}
    const r = await this.patch(cal, master, b, send); this.d.reload(); return done(r.undo)
  }
  /** 고친 뒤의 규칙 — 사람이 바꿨으면 그것, 날을 옮겼으면 요일을 같은 만큼 옮긴 것 */
  private ruleFor(to: Partial<EvForm>, ruled: boolean, by: number, view: EvDetail, rr: string | null): string | null {
    if (ruled) return to.rule ?? null
    if (!rr) throw new GcalError('lock', ODD); if (!by) return rr
    const r = parseRule(rr); if (!r) throw new GcalError('lock', ODD); return formatRule(shiftRule(r, view.day, addDays(view.day, by)))
  }
  private first(raw: RawEvent, master: RawEvent): boolean { const o = raw.originalStartTime ?? raw.start, s = master.start; return o?.date ? o.date === s?.date : Date.parse(o?.dateTime ?? '') === Date.parse(s?.dateTime ?? '') }
  /** 원본을 이 회차 앞에서 끊는 규칙 */
  private till(raw: RawEvent, master: RawEvent): string[] {
    const o = raw.originalStartTime ?? raw.start, rr = rruleOf(master.recurrence); if (!rr) throw new GcalError('lock', ODD)
    const until = o?.date ? addDays(o.date, -1).replace(/-/g, '') : new Date(Date.parse(o?.dateTime ?? '') - 1000).toISOString().replace(/[-:]|\.\d+/g, '')
    return [`RRULE:${endRule(rr, { until })}`, ...(master.recurrence ?? []).filter((l) => !/^RRULE:/i.test(l))]
  }
  private async split(x: Loaded, to: Partial<EvForm>, moved: boolean, ruled: boolean, send: Mail): Promise<() => Promise<void>> {
    const { raw, master, view } = x, cal = x.cal.id, m = master!, o = whenOf({ id: '', start: raw.originalStartTime ?? raw.start, end: raw.originalStartTime ?? raw.end })!, mv = whenOf(m)!, rr = rruleOf(m.recurrence), cut = this.till(raw, m)
    const by = moved ? daysBetween(view.day, to.day!) : 0, allDay = to.allDay ?? mv.allDay, at = moved ? to.at! : mv.at, min = moved ? to.min! : mv.min, from = addDays(o.day, by)
    let rule = this.ruleFor(to, ruled, by, view, rr); const n = !ruled && Number(/(?:^|;)COUNT=(\d+)/i.exec(rr ?? '')?.[1])
    if (rule && n) rule = endRule(rule, { count: Math.max(1, n - await this.d.api.before(cal, m.id, String(raw.originalStartTime?.dateTime ?? this.d.rfc(o.day, 0)))) })
    const r = rule && parseRule(rule), day = r ? firstDayOf(anchor(r, from), from) ?? from : from
    const keep = Object.fromEntries(COPY.filter((k) => m[k] !== undefined).map((k) => [k, m[k]])), b = { ...keep, ...this.fields(to, m, toDetail(m, null, { cal, calName: '', color: '' }), x.cal), ...this.fresh(this.when(day, at, min, allDay, m.start?.timeZone)), ...(rule ? { recurrence: [`RRULE:${r ? formatRule(anchor(r, day), !allDay) : rule}`] } : {}) }
    for (const [k, v] of Object.entries(b)) if (v === null) delete (b as Body)[k]
    // 새것부터 만든다 — 앞의 것을 끊다가 실패하면 새것을 거둔다(둘 다 없어지는 길을 없앤다)
    const made = await this.d.api.write(cal, null, b, send)
    try { const p = await this.patch(cal, m, { recurrence: cut }, send); this.d.reload(); return async () => { await p.undo(); await this.d.api.cut(cal, made.id, 'none') } } catch (e) { await this.d.api.cut(cal, made.id, 'none').catch(() => {}); this.d.reload(); throw e }
  }

  async drop(cal: string, id: string, etag: string, scope: EvScope, mail: boolean): Promise<{ key?: string }> {
    const { raw, master } = await this.open(cal, id, etag), send: Mail = mail && others(raw) ? 'all' : 'none', done = (undo: () => Promise<void>) => (send === 'all' ? {} : { key: this.keep(undo) })
    if (master && scope === 'after' && !this.first(raw, master)) { const p = await this.patch(cal, master, { recurrence: this.till(raw, master) }, send); this.d.reload(); return done(p.undo) }
    const at = master && scope !== 'one' ? master : raw
    try { await this.d.api.cut(cal, at.id, send, at.etag) } catch (e) { if (!(e instanceof GcalError) || e.kind !== 'gone') { if (e instanceof GcalError && e.kind === 'stale') { this.d.reload(); throw new GcalError('stale', STALE) } throw e } }
    if (at === raw && !raw.recurrence) this.d.swap(id, null); else this.d.reload()
    return done(this.undoWrite(cal, at.id, { status: 'confirmed' }))
  }

  /** 초대에 답하기 — 내 답만 바꾼다. 연 사람이 구글을 안 쓰면 답이 메일로 간다(그래야 닿는다) */
  async answer(cal: string, id: string, state: EvState, all: boolean): Promise<{ key: string }> {
    const x = await this.load(cal, id), on = all && x.master ? x.master : x.raw; if (!x.view.by) throw new GcalError('lock', '초대받은 일정이 아니에요')
    const was = x.view.mine ?? 'wait', put = (s: EvState): Body => ({ attendees: (on.attendees ?? []).map((a) => (a.self ? { ...a, responseStatus: toGoogleState[s] } : a)) })
    const raw = await this.d.api.write(cal, on.id, put(state), 'externalOnly', on.etag); if (on === x.raw) this.d.swap(id, { ...raw, _cal: cal }); else this.d.reload()
    return { key: this.keep(async () => { await this.d.api.write(cal, on.id, put(was), 'externalOnly') }) }
  }

  /** 사람 찾기 — 연락처가 먼저, 메일만 주고받은 사람이 다음. 권한이 없으면 `need` */
  async people(q: string): Promise<PeopleFound> {
    if (!this.d.direct()) return { people: [], err: '구글에 직접 이으면 연락처에서 찾아요' }
    const on = await Promise.all(PEOPLE_SCOPES.map((s) => this.d.has(s))); if (!on.some(Boolean)) return { people: [], need: true }
    const ask = (t: string) => Promise.allSettled(on.map((ok, i) => (ok ? this.d.api.people(t, i === 1) : Promise.resolve([]))))
    if (this.d.now() - this.warm > 5 * 60_000) { this.warm = this.d.now(); await ask('') }   // 구글이 찾을 준비를 하게 빈 글로 먼저 부른다
    if (!q.trim()) return { people: [] }
    const r = await ask(q.trim().slice(0, 100)), seen = new Set<string>(), out: PeopleFound['people'] = []
    r.forEach((x, i) => { if (x.status === 'fulfilled') for (const p of x.value) { const k = p.mail.toLowerCase(); if (!seen.has(k)) { seen.add(k); out.push({ ...p, from: i ? 'mail' : 'contact' }) } } })
    return { people: out.slice(0, 8), ...(!out.length && r.some((x) => x.status === 'rejected') ? { err: '연락처를 못 읽었어요' } : {}) }
  }
}
