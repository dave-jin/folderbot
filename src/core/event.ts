import { ymd } from './due'
import { formatRule, parseRule } from './repeat'

/**
 * 일정 상세 (EV · 2026-12-26 · 승인 시안 `03_디자인/2026-12-26_캘린더-반복-재배치-시안`) — 구글 일정 한 건을 화면이 고칠 모양으로 읽고, 고친 칸만 구글의 모양으로 되돌린다.
 *
 * - 고친 칸만 보낸다. 우리가 다 못 읽는 것(여러 알림 · 서식 있는 설명 · 못 읽는 반복)은 사람이 그 칸을 고칠 때만 바뀐다.
 * - 초대받은 사람의 주소는 상세를 연 화면에만 간다. 목록 · 파일 · 로그 · 봇 도구에는 싣지 않는다.
 */
/**
 * Akiflow 는 시각 있는 할 일을 구글 캘린더에도 넣는다. 그 할 일을 Folder Bot 이 이미 보여 주므로 일정에서는 뺀다 — 두 번 보이고, 다시 잡기가 그 시간을 찬 시간으로 센다.
 * 제목의 🤖 로 고르지 않는다. 사람이 만든 진짜 일정에도 붙는다.
 */
export const isAkiflowCopy = (desc: unknown): boolean => typeof desc === 'string' && /^\s*Created by\s+<a\s[^>]*href=["']?https?:\/\/(?:[\w-]+\.)*akiflow\.com\b[^>]*>\s*Akiflow\s*<\/a>/i.test(desc)
export type EvState = 'yes' | 'maybe' | 'no' | 'wait'
export interface EvPerson { mail: string; name?: string; state?: EvState; me?: boolean; /** 연 사람 */ org?: boolean }
/** 분 앞 알림. `cal` 은 그 캘린더의 기본, null 은 없음 */
export type EvAlarm = number | 'cal' | null
/** 고칠 수 있는 칸 — 종일이면 `at` 은 0, `min` 은 날수 × 1440 */
export interface EvForm { title: string; day: string; at: number; min: number; allDay: boolean; rule: string | null; place: string; alarm: EvAlarm; people: { mail: string; name?: string }[]; meet: boolean; desc: string }
export interface EvDetail extends Omit<EvForm, 'people'> {
  cal: string; id: string; etag: string; calName: string; color: string; url?: string
  /** 보기만 하는 까닭 */
  lock?: string
  /** 되풀이되는 것 중 하나다 · 우리가 못 읽는 규칙이다 */
  rep: boolean; odd?: boolean
  people: EvPerson[]
  /** 나를 초대한 사람 — 있으면 내 답만 바꾼다 */
  by?: string; mine?: EvState
  meetUrl?: string
}
/** 이 일정만 · 이 일정부터 뒤로 · 모든 일정 */
export type EvScope = 'one' | 'after' | 'all'
export const EV_STATE: Record<EvState, string> = { yes: '참석', maybe: '미정', no: '불참', wait: '답 없음' }
const FROM: Record<string, EvState> = { accepted: 'yes', tentative: 'maybe', declined: 'no', needsAction: 'wait' }
export const toGoogleState: Record<EvState, string> = { yes: 'accepted', maybe: 'tentative', no: 'declined', wait: 'needsAction' }

interface When { date?: string | null; dateTime?: string | null; timeZone?: string | null }
export interface RawPerson { email?: string; displayName?: string; responseStatus?: string; self?: boolean; organizer?: boolean; resource?: boolean; [k: string]: unknown }
export interface RawEvent {
  id: string; etag?: string; status?: string; summary?: string; description?: string; location?: string; htmlLink?: string; hangoutLink?: string; start?: When; end?: When; originalStartTime?: When; recurringEventId?: string; recurrence?: string[]
  attendees?: RawPerson[]; organizer?: { email?: string; displayName?: string; self?: boolean }; reminders?: { useDefault?: boolean; overrides?: { method?: string; minutes?: number }[] }; conferenceData?: { entryPoints?: { entryPointType?: string; uri?: string }[]; [k: string]: unknown }; [k: string]: unknown
}

const DAY = 1440, day0 = (d: string): Date => { const [y, m, x] = d.split('-').map(Number); return new Date(y, m - 1, x) }
export const daysBetween = (a: string, b: string): number => Math.round((day0(b).getTime() - day0(a).getTime()) / 86_400_000)
/** 구글의 때 → 날 · 분 · 길이 */
export function whenOf(e: RawEvent): { day: string; at: number; min: number; allDay: boolean } | null {
  if (e.start?.date) return { day: e.start.date, at: 0, min: Math.max(1, daysBetween(e.start.date, e.end?.date ?? e.start.date)) * DAY, allDay: true }
  const a = new Date(e.start?.dateTime ?? ''), b = new Date(e.end?.dateTime ?? ''); if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return null
  return { day: ymd(a), at: a.getHours() * 60 + a.getMinutes(), min: Math.max(0, Math.round((b.getTime() - a.getTime()) / 60_000)), allDay: false }
}
/** 설명은 구글이 서식(HTML)으로 줄 때가 있다 — 글만 남긴다. 줄바꿈과 링크 주소는 지킨다 */
export function plainText(html: string): string {
  if (!/<\/?[a-z][^>]*>|&(?:[a-z]+|#\d+);/i.test(html)) return html
  const dec: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }
  return html.replace(/\r?\n/g, '\n').replace(/<a\b[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (_, u: string, t: string) => { const x = t.replace(/<[^>]*>/g, '').trim(); return !x || x === u ? u : `${x} (${u})` })
    .replace(/<br\s*\/?>/gi, '\n').replace(/<li\b[^>]*>/gi, '\n- ').replace(/<\/(?:p|div|ul|ol|h\d)>/gi, '\n').replace(/<[^>]*>/g, '')
    .replace(/&(?:#(\d+)|([a-z]+));/gi, (all, n: string, w: string) => (n ? String.fromCodePoint(Math.min(Number(n), 0x10ffff)) : dec[w.toLowerCase()] ?? all)).replace(/\n{3,}/g, '\n\n').trim()
}
export const rruleOf = (rec?: string[]): string | null => { const r = rec?.filter((x) => /^RRULE:/i.test(x)) ?? []; return r.length === 1 ? r[0].slice(6) : null }
/** 끊는 자리 — 반복의 끝을 새로 적는다(못 읽는 규칙도 끝만은 바꿀 수 있다) */
export const endRule = (rrule: string, end: { until?: string; count?: number }): string => [...rrule.split(';').filter((p) => !/^(UNTIL|COUNT)=/i.test(p)), ...(end.until ? [`UNTIL=${end.until}`] : end.count ? [`COUNT=${end.count}`] : [])].join(';')

export function toDetail(raw: RawEvent, master: RawEvent | null, of: { cal: string; calName: string; color: string; lock?: string }): EvDetail | null {
  const w = whenOf(raw); if (!w) return null
  const rec = master?.recurrence ?? raw.recurrence, rr = rruleOf(rec), read = rr ? parseRule(rr) : null, rep = !!(raw.recurringEventId || rec?.length)
  const ov = raw.reminders?.overrides ?? [], pop = ov.find((o) => o.method === 'popup') ?? ov[0], people = (raw.attendees ?? []).filter((a) => a.email && !a.resource), me = people.find((a) => a.self)
  const meet = raw.conferenceData?.entryPoints?.find((p) => p.entryPointType === 'video')?.uri ?? raw.hangoutLink
  const asked = !!me && !raw.organizer?.self && !me.organizer
  return {
    cal: of.cal, id: raw.id, etag: raw.etag ?? '', calName: of.calName, color: of.color, ...(/^https:\/\//.test(raw.htmlLink ?? '') ? { url: raw.htmlLink } : {}), ...(of.lock ? { lock: of.lock } : {}),
    title: (raw.summary ?? '').trim(), ...w, rep, rule: read ? formatRule(read) : null, ...(rep && !read ? { odd: true } : {}),
    place: raw.location ?? '', alarm: raw.reminders?.useDefault || !raw.reminders ? 'cal' : typeof pop?.minutes === 'number' ? pop.minutes : null, desc: plainText(raw.description ?? ''),
    people: people.map((a) => ({ mail: a.email!, ...(a.displayName ? { name: a.displayName } : {}), state: FROM[a.responseStatus ?? ''] ?? 'wait', ...(a.self ? { me: true } : {}), ...(a.organizer ? { org: true } : {}) })),
    ...(asked ? { by: raw.organizer?.displayName || raw.organizer?.email || '다른 사람', mine: FROM[me.responseStatus ?? ''] ?? 'wait' } : {}),
    meet: !!meet, ...(meet && /^https:\/\//.test(meet) ? { meetUrl: meet } : {})
  }
}

export const MAIL_RE = /^[^\s@<>,;"]{1,64}@[^\s@<>,;"]+\.[^\s@<>,;".]{2,}$/
/** 화면에서 온 것 — 모르는 칸은 버리고, 이상한 값이면 까닭을 던진다 */
export function readForm(x: unknown): Partial<EvForm> {
  const o = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>, out: Partial<EvForm> = {}, no = (m: string): never => { throw new Error(m) }
  if (typeof o.title === 'string') out.title = o.title.replace(/\s+/g, ' ').trim().slice(0, 1000) || no('일정 이름을 적어 주세요')
  if (o.day !== undefined || o.at !== undefined || o.min !== undefined || o.allDay !== undefined) {
    const day = String(o.day ?? ''), at = Number(o.at), min = Number(o.min), allDay = o.allDay === true
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || ymd(day0(day)) !== day) no('날짜를 못 읽었어요')
    if (allDay ? min % DAY || min < DAY || min > 366 * DAY : !Number.isInteger(at) || at < 0 || at >= DAY || !Number.isInteger(min) || min < 1 || min > 31 * DAY) no('그 시각에는 둘 수 없어요')
    Object.assign(out, { day, at: allDay ? 0 : at, min, allDay })
  }
  if (o.rule === null) out.rule = null; else if (typeof o.rule === 'string') { const r = parseRule(o.rule); out.rule = r ? formatRule(r) : no('반복을 못 읽었어요') }
  if (typeof o.place === 'string') out.place = o.place.trim().slice(0, 1000)
  if (typeof o.desc === 'string') out.desc = o.desc.slice(0, 8000)
  if (o.alarm === 'cal' || o.alarm === null) out.alarm = o.alarm; else if (o.alarm !== undefined) out.alarm = Number.isInteger(o.alarm) && (o.alarm as number) >= 0 && (o.alarm as number) <= 40320 ? (o.alarm as number) : no('알림 시각을 못 읽었어요')
  if (typeof o.meet === 'boolean') out.meet = o.meet
  if (Array.isArray(o.people)) {
    const seen = new Set<string>(); out.people = []
    for (const p of o.people.slice(0, 200) as { mail?: unknown; name?: unknown }[]) { const mail = String(p?.mail ?? '').trim(); if (!MAIL_RE.test(mail)) no(`메일 주소를 확인해 주세요: ${mail.slice(0, 60)}`); if (seen.has(mail.toLowerCase())) continue; seen.add(mail.toLowerCase()); out.people.push({ mail, ...(typeof p.name === 'string' && p.name.trim() ? { name: p.name.trim().slice(0, 100) } : {}) }) }
  }
  return out
}
export const alarmText = (a: EvAlarm): string => (a === 'cal' ? '기본 알림' : a === null ? '알림 없음' : a === 0 ? '시작할 때' : a % DAY === 0 ? (a === DAY ? '하루 전' : `${a / DAY}일 전`) : a % 60 === 0 ? `${a / 60}시간 전` : `${a}분 전`)
/** 연락처에서 찾은 사람 */
export interface FoundPerson { mail: string; name: string; from: 'contact' | 'mail' }
export interface PeopleFound { people: FoundPerson[]; /** 연락처를 볼 권한이 아직 없다 */ need?: boolean; err?: string }
