// Akiflow → Folder Bot 할 일 — 한 번 쓰는 옮기기의 «무엇이 무엇이 되나» (2026-12-26 Dave «완전 대체» · 기획 `01_기획/2026-12-26_기획_Akiflow-완전-전환.md` §3)
// 파일을 만지지 않는 순수 변환이다. 쓰는 일은 `run.ts` 가 제품의 저장 함수로 한다.
import { addDays, setMin, toHhmm, toMin } from '../../src/core/day'
import { nextDayOf, parseRule } from '../../src/core/repeat'
import { cleanTag } from '../../src/core/todo'

export interface AkTask { id: string; url: string; title: string; description?: string | null; date?: string | null; datetime?: string | null; plan_week?: string | null; plan_month?: string | null; deadline?: string | null; duration?: number | null; priority?: string | null; project_name?: string | null; parent_task_title?: string | null; tags?: { name: string }[]; links?: string[] }
/** 반복 묶음 — Akiflow 가 규칙을 주지 않아 사람이 정해 넘긴다. 열쇠는 묶음 id(회차 id 의 앞 36자) */
export type AkRules = Record<string, { rule: string; at?: string; folder?: string }>
export interface Row { ak: string; url: string; folder: string; title: string; by: 'me' | 'bot'; desc: string; min?: number; sched?: string; at?: string; due?: string; rep?: string; flag?: true; someday?: true; tags: string[]; body: string; links: string[] }

const seriesOf = (id: string): string | null => (/^[0-9a-f-]{36}_\d{4}-\d\d-\d\d/.test(id) ? id.slice(0, 36) : null)
const md = (k: string) => `${Number(k.slice(5, 7))}/${Number(k.slice(8, 10))}`
const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ', apos: "'" }
const unEnt = (s: string) => s.replace(/&(?:#(\d+)|#x([0-9a-f]+)|(\w+));/gi, (m, d, h, n) => (d ? String.fromCodePoint(+d) : h ? String.fromCodePoint(parseInt(h, 16)) : ENT[n.toLowerCase()] ?? m))
/** Akiflow 의 설명(HTML 조각)을 마크다운으로. 글은 한 글자도 버리지 않는다 */
export function htmlToMd(html: string): string {
  let s = html.replace(/\r/g, '').replace(/<ol>([\s\S]*?)<\/ol>/gi, (_m, b: string) => { let n = 0; return `\n${b.replace(/<li([^>]*)>([\s\S]*?)<\/li>/gi, (_x, a: string, t: string) => `${/unchecked/.test(a) ? '- [ ] ' : /checked/.test(a) ? '- [x] ' : /bullet/.test(a) ? '- ' : `${++n}. `}${t.replace(/<br\s*\/?>/gi, ' ').trim()}\n`)}\n` })
  s = s.replace(/<a\b[^>]*?href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (_m, h: string, t: string) => { const w = t.replace(/<[^>]+>/g, '').trim(); return !w || unEnt(w) === unEnt(h) ? h : `[${w.replace(/[[\]]/g, '')}](${h})` })
  s = s.replace(/<(strong|b)>([\s\S]*?)<\/\1>/gi, (_m, _t, b: string) => (b.trim() ? `**${b.trim()}**` : b)).replace(/<code>([\s\S]*?)<\/code>/gi, '`$1`')
  s = s.replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>/gi, '\n\n').replace(/<\/?[a-z][^>]*>/gi, '')
  return unEnt(s).replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
}
/** «첫 5분» 한 줄 — 줄 설명의 «첫 행동» 이 된다. 자르지 않은 글은 세부 내용에 그대로 있다 */
export function firstOf(body: string): string {
  const m = /첫\s*(?:5분|5초|행동)[^:\n]{0,40}:\s*([^\n]+)/.exec(body); if (!m) return ''
  const t = m[1].replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/https?:\/\/\S+/g, '링크').replace(/[*`]/g, '').replace(/링크\s+(?:을|를)(?=\s)/g, '링크를').replace(/링크\s+(의|에|에서|로)(?=\s)/g, '링크$1').replace(/\s+[·—→]\s+/g, ', ').trim().split(/(?<=[다요음])\.\s/)[0].replace(/\.$/, '')
  return t.length <= 70 ? t : `${t.slice(0, 68).replace(/\s+\S*$/, '')}…`
}
/** `2026-51` → 그 주(일요일부터)의 [첫날, 끝날]. Akiflow 가 «51주 = 12/20–12/26» 이라 준 값(12/26 실측)에서 센다. 이어지는 2027년 1주는 1/3 부터 */
export function weekOf(w: string): [string, string] {
  const [y, n] = w.split('-').map(Number), base = ({ 2026: '2026-01-04', 2027: '2027-01-03' } as Record<number, string>)[y]
  if (!base || !(n >= 1 && n <= 53)) throw new Error(`모르는 주: ${w}`)
  const a = addDays(base, 7 * (n - 1)); return [a, addDays(a, 6)]
}

/** «🤖 봇이 함» 은 태그가 아니라 봇 줄 표시가 된다. 나머지는 글자 태그로 — 빈칸은 `-`(기획 §3) */
const BOT_TAG = /^🤖\s*봇이 함$/u
export const tagsOf = (t: Pick<AkTask, 'tags'>): string[] => [...new Set((t.tags ?? []).filter((x) => !BOT_TAG.test(x.name)).map((x) => cleanTag(x.name)).filter(Boolean))]

export function mapTasks(all: AkTask[], rules: AkRules, o: { today: string; now: number; folderOf: (project: string) => string | null }): { rows: Row[]; miss: string[] } {
  const rows: Row[] = [], miss: string[] = [], series = new Map<string, AkTask[]>()
  for (const t of all) { const k = seriesOf(t.id); if (k) series.set(k, [...(series.get(k) ?? []), t]) }
  const one = (t: AkTask, rep?: AkRules[string]) => {
    const bot = /^🤖/u.test(t.title.trim()) || (t.tags ?? []).some((x) => BOT_TAG.test(x.name)), title = t.title.replace(/^\s*🤖\s*/u, '').replace(/\s*:\s+/g, ' — ').replace(/\s+/g, ' ').trim()
    const body0 = htmlToMd(t.description ?? ''), day = t.date ?? t.datetime?.slice(0, 10), time = t.datetime?.slice(11, 16), kept: string[] = []
    let sched = day ?? undefined, at = time, someday = !day && !t.plan_week
    if (rep) { const r = parseRule(rep.rule); if (!r) throw new Error(`반복 규칙을 못 읽는다: ${t.title}`); sched = sched! >= o.today ? sched : nextDayOf(r, sched!, addDays(o.today, -1)) ?? sched; at = rep.at }
    else if (t.plan_week) { const [a, b] = weekOf(t.plan_week); sched = b < o.today ? b : a > o.today ? a : o.today; kept.push(`${md(a)}–${md(b)} 주에 잡았던 일`) }
    if (!rep && day && at && (day < o.today || (day === o.today && (toMin(at) ?? 0) <= o.now))) { kept.push(`원래 ${md(day)} ${at}`); at = undefined }   // 지난 시각은 캘린더에 되살리지 않는다
    if (t.plan_month) kept.push(`${Number(t.plan_month.slice(5))}월 중`)
    if (t.parent_task_title) kept.push(`묶음 «${t.parent_task_title.replace(/^\s*🤖\s*/u, '').trim()}»`)
    if (t.priority === 'MEDIUM' || t.priority === 'LOW') kept.push(`중요도 ${t.priority === 'LOW' ? '낮음' : '보통'}`)
    const first = firstOf(body0), lead = [t.plan_month ? `${Number(t.plan_month.slice(5))}월 중` : '', t.parent_task_title ? `묶음 «${t.parent_task_title.replace(/^\s*🤖\s*/u, '').replace(/[:·]/g, ' ').trim().slice(0, 24)}»` : ''].filter(Boolean).join(', ')
    const base = t.duration ? setMin(lead, Math.min(600, t.duration)) : lead, desc = first ? (base ? `${base} · 첫 행동: ${first}` : `첫 행동: ${first}`) : base
    const f = o.folderOf(rep?.folder ?? t.project_name ?? ''); if (!f && t.project_name && !/^(inbox|인박스)$/i.test(t.project_name)) { kept.push(`Akiflow 프로젝트 «${t.project_name}»`); if (!miss.includes(t.project_name)) miss.push(t.project_name) }
    const tags = tagsOf(t)
    rows.push({ ak: seriesOf(t.id) ?? t.id, url: t.url, folder: f ?? '', title, by: bot ? 'bot' : 'me', desc, ...(t.duration ? { min: Math.min(600, t.duration) } : {}), ...(sched && !someday ? { sched } : {}), ...(at && !someday ? { at } : {}), ...(t.deadline ? { due: t.deadline.slice(0, 10) } : {}), ...(rep ? { rep: rep.rule } : {}), ...(t.priority === 'HIGH' ? { flag: true as const } : {}), ...(someday ? { someday: true as const } : {}), tags, body: [`> Akiflow 에서 옮긴 일${kept.length ? ` · ${kept.join(' · ')}` : ''}`, body0].filter(Boolean).join('\n\n'), links: [...new Set([...(t.links ?? []), t.url])] })
  }
  for (const t of all) if (!seriesOf(t.id)) one(t)
  for (const [k, l] of series) { const r = rules[k]; if (!r) { miss.push(`반복 «${l[0].title}»`); continue } const s = l.map((t) => ({ t, d: t.date ?? t.datetime?.slice(0, 10) ?? '' })).sort((a, b) => (a.d < b.d ? -1 : 1)); one((s.find((x) => x.d >= o.today) ?? s.at(-1)!).t, r) }
  // 같은 날 같은 시각에 겹쳐 잡은 일은 그 시각부터 차례로 세운다 (이사 날 14:00 의 여섯 건 — 기획 §3). 묶음 이름의 일이 먼저, 그다음 제목의 번호 차례
  const same = new Map<string, Row[]>(); for (const r of rows) if (r.sched && r.at && !r.rep) same.set(`${r.sched} ${r.at}`, [...(same.get(`${r.sched} ${r.at}`) ?? []), r])
  const num = (r: Row) => Number(/^(\d+)\)/.exec(r.title)?.[1] ?? (all.some((t) => t.parent_task_title && t.parent_task_title.includes(r.title)) ? 0 : 99))
  for (const l of same.values()) if (l.length > 1) { let m = toMin(l[0].at)!; for (const r of l.sort((a, b) => num(a) - num(b))) { r.at = toHhmm(Math.min(m, 1435)); m += r.min ?? 30 } }
  return { rows, miss }
}
