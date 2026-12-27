/**
 * 습관 (DY 2026-12-21 → HB 2026-12-27 Dave «세부적으로 어떤 습관을 어떻게 관리할지, 주 단위로 할지 설정하고 달성률 같은 것들도») — Habitify 를 대신한다.
 * 기획 볼트 `01_기획/2026-12-27_기획초안_습관-관리와-포커스-모드.md` 5절. 달성률의 셈은 `habitStat.ts`.
 *
 * - 정의는 볼트의 `.folderbot/habits.md` 한 장. 습관마다 한 줄, 자세한 설정은 그 아래 들여쓴 줄이다. 사람과 다른 봇이 그대로 읽는다.
 *   `- 읽기: 25분 · 월수금 · 저녁 · 묶음 밤 · 폴더 모임_독서 <!-- h:k3f9 -->` / `  - 왜: 하루를 닫는다`
 *   🔴 고칠 때는 **바뀐 칸의 줄만** 다시 쓴다(`patchHabits`). 못 알아본 말 · 주석 · 빈 줄은 적힌 그대로 남는다.
 * - 한 것은 맥마다 다른 파일 `.folderbot/habits/<맥>.jsonl` 에 한 줄씩 덧붙인다(두 맥이 한 파일을 쓰면 Dropbox 충돌 사본이 난다).
 *   화면은 모든 파일을 더한다. 되돌리기도 지우지 않고 빼는 줄을 더한다. 줄에는 습관의 번호(`i`)가 함께 들어가 이름을 바꿔도 기록이 이어진다.
 * - `폴더 X` 를 적어 두면 그 폴더에서 집중한 시간이 저절로 더해진다.
 */
export type When = '아침' | '낮' | '저녁'
export const WHENS: When[] = ['아침', '낮', '저녁']
/** 얼마나 · 언제 하기로 했나 — 바꾸면 바꾼 날부터 이것으로 센다 */
export interface Sched { goal: number; unit: 'min' | 'rep'; /** 직접 적은 단위(쪽 · 잔) */ word?: string; per: 'day' | 'week' | 'month'; /** 0=일 … 6=토. 없으면 날마다 */ days?: number[]; /** N일마다 — `from` 부터 센다 */ every?: number; /** 매달 며칠 */ dates?: number[] }
export interface Habit extends Sched {
  id?: string; name: string; folder?: string
  when?: When; group?: string
  why?: string; /** 힘든 날은 이만큼만 */ tiny?: string
  alarms?: string[]; /** 이 습관을 마친 뒤에 알린다(이름) */ after?: string
  steps?: string[]
  from?: string; until?: string; /** 모두 이만큼 하면 끝 */ total?: number
  /** 쉬는 날들 — 끝이 비면 다시 켤 때까지. 셋째는 사람이 붙인 말(«여행») */ off?: Off[]
  /** 옛 이름 — 번호 없는 옛 기록을 잇는다 */ was?: string[]
  past?: (Sched & { to: string })[]
  /** 못 알아본 것들 — 본줄의 말 · 설정 줄 · 설정 줄 속의 말 */ extra?: string[]; lines?: string[]; odd?: Record<string, string[]>
  /** 본줄에 있던 네모(`[ ]`)와 주석 */ box?: string; note?: string
}
export type Off = [string, string, string?]
/** `s` 작게 한 표시(+1 · −1) · `t` 단계의 이름(+1 이면 했고 −1 이면 뺐다) */
export interface HabitLog { d: string; h: string; i?: string; n: number; s?: number; t?: string; src?: 'hand' | 'focus' | 'bot' | 'habitify'; at?: string }
export interface HabitView extends Habit { /** 이번 기간(하루 · 한 주 · 한 달)에 한 양 */ value: number; /** 그중 오늘 한 양 */ today: number; /** 오늘은 작게 했다 */ small: boolean; /** 오늘 마친 단계 */ ticked?: string[]; done: boolean }
/** 화면과 봇이 부르는 이름 — 번호가 있으면 번호 */
export const keyOfHabit = (h: Pick<Habit, 'id' | 'name'>): string => h.id ?? h.name

const DOW = '일월화수목금토', MON_FIRST = [1, 2, 3, 4, 5, 6, 0], DAY = /^\d{4}-\d{2}-\d{2}$/, TIME = /^([01]?\d|2[0-3]):([0-5]\d)$/
export const HABITS_REL = '.folderbot/habits.md'
export const HABITS_HEAD = `# 습관

> 한 줄에 하나씩 적는다. 예: «- 스트레칭» · «- 읽기: 25분 · 월수금 · 폴더 모임_독서» · «- 운동: 주 3번»
> 폴더를 적으면 그 폴더에서 집중한 시간이 저절로 더해진다. 자세한 설정은 그 아래 들여쓴 줄이다. 예: «  - 왜: 하루를 닫는다»

`
const nfc = (s: string): string => s.trim().normalize('NFC')
/** 줄을 깨는 글자를 걷는다 — 이름과 설정은 한 줄이다 */
export const oneLine = (s: string, max = 200): string => nfc(s.replace(/<!--|-->/g, '').replace(/\s+/g, ' ')).slice(0, max)
/** 설정 줄은 빈칸을 낀 « · » 로 나눈다 — 이름과 단계 속의 가운뎃점(«요가·명상»)은 빈칸 없이 붙여 둔다 */
export const tight = (s: string): string => s.replace(/\s*·\s*/g, '·')
const cut = (v: string): string[] => v.split(/\s+·\s+/).map(nfc).filter(Boolean)

function dayWord(w: string): number[] | null | undefined {
  if (w === '매일' || w === '날마다') return undefined
  if (w === '평일') return [1, 2, 3, 4, 5]
  if (w === '주말') return [0, 6]
  if (/^[일월화수목금토]{1,7}$/.test(w) && new Set(w).size === w.length) return w.length === 7 ? undefined : [...w].map((c) => DOW.indexOf(c)).sort()
  return null
}
function goalWord(w: string): Pick<Sched, 'goal' | 'unit' | 'word' | 'per'> | null {
  const m = /^(주\s*|매주\s*|한 주\s*|달\s*|한 달\s*)?(\d{1,5})\s*(분|시간|번|회|[가-힣A-Za-z]{1,6})$/.exec(w)
  if (!m || Number(m[2]) < 1 || m[3] === '일마다' || m[3] === '일') return null
  const min = m[3] === '분' || m[3] === '시간', per = !m[1] ? 'day' : m[1].includes('달') ? 'month' : 'week'
  return { goal: Number(m[2]) * (m[3] === '시간' ? 60 : 1), unit: min ? 'min' : 'rep', ...(min || m[3] === '번' || m[3] === '회' ? {} : { word: m[3] }), per }
}
/** 반복 — N일마다 · 매달 며칠 · 요일. 못 알아보면 null */
function repWord(w: string): Pick<Sched, 'days' | 'every' | 'dates'> | null {
  const e = /^(\d{1,3})일마다$/.exec(w); if (e && Number(e[1]) > 1) return { every: Number(e[1]) }
  const d = /^매달\s*([\d,\s]+)일$/.exec(w); if (d) { const l = [...new Set(d[1].split(',').map((x) => Number(x.trim())))].filter((x) => x >= 1 && x <= 31).sort((a, b) => a - b); return l.length ? { dates: l } : null }
  const x = dayWord(w); return x === null ? null : x ? { days: x } : {}
}
const BASE: Sched = { goal: 1, unit: 'rep', per: 'day' }
/** «25분 · 월수금 · 아침 …» 을 읽는다. 알아본 것만 담고 나머지는 돌려준다 */
function readParts(text: string): { s: Partial<Habit>; left: string[] } {
  const s: Partial<Habit> = {}, left: string[] = []; let rep = false
  // 같은 칸이 또 나오면 처음 것만 — «20분 · 7시» 의 «7시» 가 목표를 덮지 않게
  for (const part of text.split('·')) {
    const w = nfc(part); if (!w) continue
    const f = /^폴더\s+(.+)$/.exec(w); if (f && !s.folder) { s.folder = f[1].trim(); continue }
    const g = /^묶음\s+(.+)$/.exec(w); if (g && !s.group) { s.group = g[1].trim(); continue }
    if (!s.when && (WHENS as string[]).includes(w)) { s.when = w as When; continue }
    const r = rep ? null : repWord(w); if (r) { Object.assign(s, r); rep = true; continue }
    const q = s.goal ? null : goalWord(w); if (q) { Object.assign(s, q); continue }
    left.push(w)
  }
  return { s, left }
}
const spanIn = (w: string): Off | null => { const m = /^(\d{4}-\d{2}-\d{2})\s*(?:~\s*(\d{4}-\d{2}-\d{2})?)?(?:\s+(.+))?$/.exec(w); return m ? [m[1], m[2] ?? (/^\S+\s*~/.test(w) ? '' : m[1]), ...(m[3] ? [m[3]] as [string] : [] as [])] : null }

/** 설정 줄의 이름과, 같은 이름이 여럿일 수 있는 줄(옛 이름 · 지난 설정)을 가르는 값 */
type Mark = { k: string; id: string }
const SETS = ['왜', '아주 작게', '알림', '단계', '시작', '끝', '쉬기', '옛 이름', '지난 설정']
/** 설정 한 줄을 읽는다. 못 읽었거나 같은 설정이 이미 있으면 그 줄을 그대로 들고 있고 null */
function readDetail(h: Habit, raw: string): Mark | null {
  const m = /^\s*-\s+([^:]{1,12}):\s*(.*)$/.exec(raw), v = m ? nfc(m[2]) : '', k = m ? nfc(m[1]) : '', ok = (id = ''): Mark => ({ k, id })
  const keep = (): null => { if (raw.trim()) (h.lines ??= []).push(raw); return null }, odd = (l: string[]) => { if (l.length) (h.odd ??= {})[k] = l }
  if (!v) return keep()
  switch (k) {
    case '왜': if (h.why) return keep(); h.why = v; return ok()
    case '아주 작게': if (h.tiny) return keep(); h.tiny = v; return ok()
    case '알림': {
      if (h.alarms || h.after) return keep()
      const t: string[] = [], left: string[] = []; let after = ''
      for (const w of cut(v)) { const l = w.split('·').map((x) => x.trim()), a = /^(.+) 뒤$/.exec(w); if (l.every((x) => TIME.test(x))) t.push(...l.map((x) => x.padStart(5, '0'))); else if (a && !after) after = a[1]; else left.push(w) }
      if (!t.length && !after) return keep()
      if (t.length) h.alarms = [...new Set(t)].sort(); if (after) h.after = after; odd(left); return ok()
    }
    case '단계': if (h.steps) return keep(); h.steps = cut(v); return ok()
    case '시작': if (h.from || !DAY.test(v)) return keep(); h.from = v; return ok()
    case '끝': { const n = /^모두 (\d{1,5})/.exec(v); if (h.until || h.total) return keep(); if (DAY.test(v)) h.until = v; else if (n && Number(n[1])) h.total = Number(n[1]); else return keep(); return ok() }
    case '쉬기': { if (h.off) return keep(); const l = cut(v).map((w) => ({ w, s: spanIn(w) })), off = l.flatMap((x) => (x.s ? [x.s] : [])); if (!off.length) return keep(); h.off = off; odd(l.filter((x) => !x.s).map((x) => x.w)); return ok() }
    case '옛 이름': (h.was ??= []).push(v); return ok(v)
    case '지난 설정': { const p = /^(\d{4}-\d{2}-\d{2})까지\s+(.+)$/.exec(v); if (!p || h.past?.some((x) => x.to === p[1])) return keep(); (h.past ??= []).push({ to: p[1], ...schedOf({ ...BASE, ...readParts(p[2]).s }) }); h.past.sort((a, b) => a.to.localeCompare(b.to)); return ok(p[1]) }
    default: return keep()
  }
}
const TOP = /^( ?)-\s+(\[[ xX]\]\s+)?(.+)$/, ANY = /^(\s*)-\s+(\[[ xX]\]\s+)?(.+)$/, IN = /^(?:\s{2,}|\t)\s*\S/
function readTop(text: string, box = ''): Habit | null {
  const id = /<!--\s*h:([A-Za-z0-9_-]{2,16})\s*-->/.exec(text)?.[1], note = (text.match(/<!--.*?-->/g) ?? []).filter((x) => !/^<!--\s*h:[A-Za-z0-9_-]{2,16}\s*-->$/.test(x)).join(' ')
  const body = text.replace(/<!--.*?-->/g, '').trim(), c = body.indexOf(':'), name = nfc(c > 0 ? body.slice(0, c) : body)
  if (!name) return null
  const { s, left } = readParts(c > 0 ? body.slice(c + 1) : '')
  return { ...(id ? { id } : {}), name, ...BASE, ...s, ...(left.length ? { extra: left } : {}), ...(box.trim() ? { box: box.trim() } : {}), ...(note ? { note } : {}) }
}
/** `marks` — 줄마다 무엇이었나. 본줄과 못 읽은 줄 · 빈 줄은 null */
interface Block { h: Habit; from: number; to: number; pad: string; marks: (Mark | null)[] }
/**
 * 습관마다 몇째 줄부터 몇째 줄까지인가. 같은 이름이 또 나오면 앞의 것만 습관이고, 뒤의 것과 그 설정은 건너뛴다.
 * 들여쓴 줄은 습관이 아니다 — 목록을 통째로 들여쓴 파일만 가장 얕은 줄을 습관으로 읽는다.
 */
function blocks(lines: string[]): Block[] {
  const flat = lines.some((l) => TOP.test(l)), base = flat ? 0 : Math.min(...lines.map((l) => ANY.exec(l)?.[1].length ?? Infinity))
  const top = (raw: string) => { const m = (flat ? TOP : ANY).exec(raw); return m && (flat || (m[1].length === base && !SETS.some((k) => m[3].startsWith(`${k}:`)))) ? m : null }
  const out: Block[] = [], names = new Set<string>(); let cur: Block | null = null
  lines.forEach((raw, i) => {
    const m = top(raw)
    if (m) { const h = readTop(m[3], m[2]); cur = null; if (h && !names.has(h.name)) { names.add(h.name); cur = { h, from: i, to: i + 1, pad: m[1], marks: [null] }; out.push(cur) } }
    else if (cur && IN.test(raw)) { while (cur.marks.length < i - cur.from) cur.marks.push(null); cur.marks.push(readDetail(cur.h, raw)); cur.to = i + 1 }
    else if (raw.trim()) cur = null
  })
  return out
}
export function parseHabits(md: string): Habit[] { return blocks(md.split(/\r?\n/)).map((b) => b.h) }

const unitWord = (h: Pick<Sched, 'unit' | 'word'>): string => (h.unit === 'min' ? '분' : h.word ?? '번')
export const amount = (h: Pick<Sched, 'unit' | 'word'>, n: number): string => `${n}${unitWord(h)}`
export function goalText(h: Sched): string { return `${h.per === 'week' ? '주 ' : h.per === 'month' ? '달 ' : ''}${amount(h, h.goal)}` }
/** 언제 — «매일» · «월수금» · «3일마다» · «매달 1,15일». 주 · 달 목표는 언제 해도 되니 빈 글 */
export function repText(h: Sched): string { return h.dates ? `매달 ${h.dates.join(',')}일` : h.every ? `${h.every}일마다` : h.days ? (h.days.length === 5 && !h.days.includes(0) && !h.days.includes(6) ? '평일' : h.days.length === 2 && h.days.includes(0) && h.days.includes(6) ? '주말' : MON_FIRST.filter((d) => h.days!.includes(d)).map((d) => DOW[d]).join('')) : h.per === 'day' ? '매일' : '' }
const plain = (h: Sched): boolean => h.goal === 1 && h.unit === 'rep' && !h.word && h.per === 'day'
const repIn = (h: Sched): string[] => (h.dates || h.every ? [repText(h)] : h.days ? [h.days.map((d) => DOW[d]).join('')] : [])
export function formatHabit(h: Habit): string {
  const parts = [...(plain(h) ? [] : [goalText(h)]), ...repIn(h), ...(h.when ? [h.when] : []), ...(h.group ? [`묶음 ${h.group}`] : []), ...(h.folder ? [`폴더 ${h.folder}`] : []), ...(h.extra ?? [])]
  return `- ${h.box ? `${h.box} ` : ''}${h.name}${parts.length ? `: ${parts.join(' · ')}` : ''}${h.note ? ` ${h.note}` : ''}${h.id ? ` <!-- h:${h.id} -->` : ''}`
}
/** 설정 줄들 — 쓰는 차례대로 */
function details(h: Habit): (Mark & { line: string })[] {
  const d = (k: string, l: (string | undefined)[] | string | undefined, id = '') => { const v = Array.isArray(l) ? [...l, ...(h.odd?.[k] ?? [])].filter(Boolean).join(' · ') : l; return v ? [{ k, id, line: `  - ${k}: ${v}` }] : [] }
  return [...d('왜', h.why), ...d('아주 작게', h.tiny), ...d('알림', [...(h.alarms ?? []), h.after ? `${tight(h.after)} 뒤` : '']), ...d('단계', h.steps?.map(tight) ?? []), ...d('시작', h.from), ...d('끝', h.until ?? (h.total ? `모두 ${amount(h, h.total)}` : '')),
    ...d('쉬기', (h.off ?? []).map(([a, b, w]) => `${a === b ? a : `${a}~${b}`}${w ? ` ${w}` : ''}`)), ...(h.was ?? []).flatMap((w) => d('옛 이름', w, w)),
    ...(h.past ?? []).flatMap((p) => d('지난 설정', `${p.to}까지 ${[goalText(p), ...(repIn(p).length ? repIn(p) : p.per === 'day' ? ['매일'] : [])].join(' · ')}`, p.to))]
}
/** 습관 하나의 줄들 — 본줄과 그 아래 설정 */
export function habitLines(h: Habit): string[] { return [formatHabit(h), ...details(h).map((x) => x.line), ...(h.lines ?? [])] }
const findBlock = (lines: string[], key: string): Block | undefined => { const l = blocks(lines); return l.find((x) => keyOfHabit(x.h) === key) ?? l.find((x) => x.h.name === key) }
/** 그 습관이 적힌 그대로의 글 — 지웠다 되돌릴 때 */
export function rawHabit(md: string, key: string): string | null { const lines = md.split(/\r?\n/), b = findBlock(lines, key); return b ? lines.slice(b.from, b.to).join('\n') : null }
/**
 * 그 습관의 줄만 바꾼다 — `next` 가 null 이면 뺀다. 못 찾으면 null.
 * 🔴 달라진 칸의 줄만 새로 쓴다. 안 바뀐 칸 · 못 읽은 줄 · 빈 줄 · 다른 습관 · 사람이 적은 글은 한 글자도 안 바뀐다.
 */
export function patchHabits(md: string, key: string, next: Habit | null): string | null {
  const lines = md.split(/\r?\n/), b = findBlock(lines, key); if (!b) return null
  if (!next) { lines.splice(b.from, b.to - b.from); return lines.join('\n') }
  const same = (x: Mark) => (y: Mark) => x.k === y.k && x.id === y.id, had = details(b.h), want = details(next), rows = lines.slice(b.from, b.to), out: { k?: string; line: string }[] = []
  rows.forEach((raw, i) => {
    if (!i) { const l = formatHabit(next); out.push({ k: '', line: l === formatHabit(b.h) ? raw : b.pad + l }); return }
    const m = b.marks[i]; if (!m) { out.push({ line: raw }); return }
    const at = want.findIndex(same(m)); if (at < 0) return
    const [w] = want.splice(at, 1); out.push({ k: m.k, line: w.line === had.find(same(m))?.line ? raw : b.pad + w.line })
  })
  for (const w of want) { let at = 0; out.forEach((x, i) => { if (x.k !== undefined && SETS.indexOf(x.k) <= SETS.indexOf(w.k)) at = i }); out.splice(at + 1, 0, { k: w.k, line: b.pad + w.line }) }
  lines.splice(b.from, b.to - b.from, ...out.map((x) => x.line)); return lines.join('\n')
}
/** 맨 끝에 하나 더한다 */
export function appendHabit(md: string, h: Habit, raw = habitLines(h).join('\n')): string {
  const body = md.trimEnd(), last = body.split('\n').pop() ?? ''
  return `${body}${/^\s*- /.test(last) ? '\n' : '\n\n'}${raw}\n`
}

const schedOf = (h: Sched): Sched => ({ goal: h.goal, unit: h.unit, ...(h.word ? { word: h.word } : {}), per: h.per, ...(h.days ? { days: h.days } : {}), ...(h.every ? { every: h.every } : {}), ...(h.dates ? { dates: h.dates } : {}) })
/**
 * 고친 습관 — 🔴 목표나 반복을 바꾸면 옛 것을 «지난 설정» 으로 남겨 **지난 달성률이 안 바뀌게** 한다. 이름을 바꾸면 옛 이름을 남겨 번호 없는 기록을 잇는다.
 * 오늘 만들었거나 오늘 이미 한 번 바꿨으면 새로 남기지 않는다(오늘은 아직 안 센 날이다). `first` 는 첫 기록한 날 — «며칠마다» 를 셀 첫날이 된다.
 */
export function changeHabit(old: Habit, to: Partial<Habit>, today: string, first = today): Habit {
  const h: Habit = { ...old, ...to }; for (const k of Object.keys(h) as (keyof Habit)[]) if (h[k] === undefined || h[k] === '' || (Array.isArray(h[k]) && !(h[k] as unknown[]).length)) delete h[k]
  const yest = addYmd(today, -1)
  if (JSON.stringify(schedOf(old)) !== JSON.stringify(schedOf(h)) && !(old.from && old.from >= today) && !old.past?.some((p) => p.to >= yest)) h.past = [...(old.past ?? []), { to: yest, ...schedOf(old) }]
  if (h.every && !h.from) h.from = first
  if (h.name !== old.name) h.was = [...new Set([...(old.was ?? []), old.name])].filter((x) => x !== h.name)
  if (h.was && !h.was.length) delete h.was
  return h
}

/** 한 줄로 더하기 — «읽기 25분» · «운동 주 3번» · «영어 15분 월수금 아침». 못 읽은 말은 이름으로 남긴다 */
export function parseHabitInput(text: string): Habit | null {
  let t = oneLine(text).replace(/:|\s·|·\s/g, ' ').replace(/\s+/g, ' ').trim()
  const h: Habit = { name: '', ...BASE }; let goal = false, rep = false
  for (let i = 0; i < 4; i++) {
    const g = !goal ? /^(.+?)\s((?:주|매주|한 주|달|한 달)?\s?\d{1,4}\s?(?:분|시간|번|회|쪽|잔|장|개|세트|바퀴|걸음|km))$/.exec(t) : null, gw = g ? goalWord(g[2].trim()) : null
    if (g && gw) { Object.assign(h, gw); t = g[1].trim(); goal = true; continue }
    // 한 글자(«일»·«금»)는 이름의 끝일 수 있다 — 두 글자부터 요일로 읽는다
    const d = !rep ? /^(.+)\s(매일|날마다|평일|주말|[일월화수목금토]{2,7}|\d{1,3}일마다|매달\s?[\d,]+일)$/.exec(t) : null, dw = d ? repWord(d[2]) : null
    if (d && dw) { Object.assign(h, dw); t = d[1].trim(); rep = true; continue }
    const w = !h.when ? /^(.+)\s(아침|낮|저녁)$/.exec(t) : null; if (w) { h.when = w[2] as When; t = w[1].trim(); continue }
    break
  }
  h.name = t
  return t ? h : null
}

export const dateOf = (day: string): Date => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d) }
export const ymdOf = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
export function addYmd(day: string, n: number): string { const d = dateOf(day); d.setDate(d.getDate() + n); return ymdOf(d) }
const gapDays = (a: string, b: string): number => Math.round((dateOf(b).getTime() - dateOf(a).getTime()) / 86_400_000)
/** 그 주 월요일 */
export function weekStart(day: string): string { const d = dateOf(day); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return ymdOf(d) }
/** 한 양을 더하는 기간의 첫날 */
export const periodStart = (per: Sched['per'], day: string): string => (per === 'week' ? weekStart(day) : per === 'month' ? `${day.slice(0, 7)}-01` : day)

/** 그날 적용되던 목표와 반복 */
export function schedOn(h: Habit, day: string): Sched { return h.past?.find((p) => day <= p.to) ?? h }
export const isOff = (h: Habit, day: string): boolean => !!h.off?.some(([a, b]) => day >= a && (!b || day <= b))
/** 하기로 한 날인가 — 쉬는 날 · 시작 전 · 끝난 뒤는 아니다 */
export function isDue(h: Habit, day: string): boolean {
  if (isOff(h, day) || (h.from && day < h.from) || (h.until && day > h.until)) return false
  const s = schedOn(h, day)
  if (s.dates) { const d = dateOf(day), end = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); return s.dates.some((x) => Math.min(x, end) === d.getDate()) }
  if (s.every) return h.from ? gapDays(h.from, day) % s.every === 0 : true
  return !s.days || s.days.includes(dateOf(day).getDay())
}

/** 한 것을 적은 줄들 — 0.3.2 까지의 앱은 번호 주석이 붙은 습관의 이름을 «물 <!-- h» 로 적었다. 그 꼬리를 떼고 읽는다 */
export function readHabitLog(text: string): HabitLog[] {
  const out: HabitLog[] = []
  for (const l of text.split('\n')) {
    if (!l.trim()) continue
    try { const r = JSON.parse(l) as Partial<HabitLog>; if (typeof r.d === 'string' && DAY.test(r.d) && typeof r.h === 'string' && typeof r.n === 'number' && Number.isFinite(r.n)) out.push({ ...r, d: r.d, h: nfc(r.h.replace(/<!--.*$/, '')), n: r.n }) } catch { /* 쓰다 만 줄 */ }
  }
  return out
}
/** 이 습관의 기록 — 번호가 적힌 줄은 번호로, 옛 줄은 이름(옛 이름까지)으로 */
export function logsOf(h: Habit, logs: HabitLog[]): HabitLog[] { return logs.filter((l) => (l.i && h.id ? l.i === h.id : l.h === h.name || !!h.was?.includes(l.h))) }
export interface DayLog { n: number; small: boolean; steps: string[] }
/** 날마다 한 것 — 한 양은 0 아래로 내려가지 않는다 */
export function byDay(mine: HabitLog[]): Map<string, DayLog> {
  const raw = new Map<string, { n: number; s: number; t: Map<string, number> }>()
  for (const l of mine) { const x = raw.get(l.d) ?? { n: 0, s: 0, t: new Map() }; raw.set(l.d, x); x.n += l.n; if (l.s) { if (l.t) x.t.set(l.t, (x.t.get(l.t) ?? 0) + l.s); else x.s += l.s } }
  return new Map([...raw].map(([d, x]) => [d, { n: Math.max(0, x.n), small: x.s > 0, steps: [...x.t].filter(([, v]) => v > 0).map(([k]) => k) }]))
}
/** 그날 적힌 것의 합 그대로 — 두 맥에서 같은 것을 빼면 0 아래로도 간다. 적을 때는 이것과의 차이를 적는다 */
export function sumOn(mine: HabitLog[], day: string): { n: number; s: number; t: (name: string) => number } {
  const l = mine.filter((x) => x.d === day), add = (f: (x: HabitLog) => number) => l.reduce((a, x) => a + f(x), 0)
  return { n: add((x) => x.n), s: add((x) => (x.t ? 0 : x.s ?? 0)), t: (name) => add((x) => (x.t === name ? x.s ?? 0 : 0)) }
}

/** 오늘 보일 습관과 한 양 — 하기로 한 날에만 */
export function habitsOn(defs: Habit[], logs: HabitLog[], day: string): HabitView[] {
  return defs.filter((h) => isDue(h, day)).map((h) => viewOn(h, byDay(logsOf(h, logs)), day)).filter((h): h is HabitView => !!h)
}
/** 하루의 모습. 모두 채워서 끝난 습관은 null */
export function viewOn(h: Habit, days: Map<string, DayLog>, day: string): HabitView | null {
  const from = periodStart(h.per, day), now = days.get(day); let value = 0, all = 0
  for (const [d, x] of days) { if (d <= day && d >= from) value += x.n; if (d < day) all += x.n }
  if (h.total && all >= h.total) return null
  return { ...h, value, today: now?.n ?? 0, small: !!now?.small, ...(now?.steps.length ? { ticked: now.steps } : {}), done: value >= h.goal || (h.per === 'day' && !!now?.small) }
}

/** 누르면 더할 양 — 다 한 것이면 오늘 한 양을 도로 뺀다. 주 · 달 목표의 «분» 은 한 번에 25분씩(240분을 한 번에 채우지 않는다) */
export function tickAmount(h: HabitView): number {
  if (h.value >= h.goal) return -h.today
  if (h.unit === 'rep') return h.word && h.per === 'day' ? h.goal - h.value : 1
  return h.per === 'day' ? h.goal - h.value : Math.min(25, h.goal - h.value)
}
/** 이 폴더에서 집중하면 더해지는 습관 — 폴더 이름(경로 끝) · 표시 이름 · 전체 경로 중 하나와 같으면 */
export function habitsForFolder<T extends Habit>(defs: T[], names: (string | undefined)[]): T[] {
  const set = new Set(names.filter((x): x is string => !!x).map((x) => x.normalize('NFC')))
  return defs.filter((h) => h.folder && set.has(h.folder))
}
