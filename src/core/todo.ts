import { ymd } from './due'
import { codeLines } from './fence'
import { okRule, rollOf } from './repeat'
import { peelDocRef } from './docRef'
import type { ChatItem, TodoItem } from './types'

const LINE = /^(\s*)- \[( |x|X)\] (.*)$/
const HEAD = /^#{1,6}\s+(.*)$/
/** «완료» 절인가 — 한국어·영어 둘 다 */
export const isDoneSection = (s: string): boolean => /^(완료|done|completed)/i.test(s.trim())
const BOT_MARK = /\s*<!--\s*bot\s*-->\s*$/
/**
 * 줄 끝 표식 — 보이는 마감(`📅 날짜` · CK-1)과 보이지 않는 주석들(`<!-- ak:ID -->` 짝 · `<!-- bot -->`/`<!-- bot:proposed -->` 주인).
 * 쓰는 차례는 늘 `본문 #태그 <!-- rep:… --> ⏫ 📅 마감 ⏳ 할 날 ✅ 끝낸 날 <!-- someday --> <!-- at --> <!-- gcal --> <!-- t:ID --> <!-- ak:ID --> <!-- bot -->` 이고, 읽을 때는 주석 차례를 따지지 않는다(사람이 옵시디언에서 옮겨 적어도 읽힌다).
 */
export interface LineMeta {
  by: TodoItem['by']; due?: string; ak?: string; proposed?: boolean; /** 제안한 날(`<!-- bot:proposed YYYY-MM-DD -->`) — 7일 지난 제안을 접는다 */ proposedAt?: string
  /** TP-3 · 세부 파일 id — `<!-- note:ID -->` → `todo.assets/notes/ID.md`(사진·프롬프트·지난 경위) */
  note?: string
  /** TP-7 · 끝낸 날 — `✅ YYYY-MM-DD`(옵시디언 Tasks 표기). 끝난 지 30일 넘은 줄을 todo-past.md 로 접는 근거 */
  doneAt?: string
  /** DY · 할 날 `⏳ YYYY-MM-DD` · 그날의 시각 `<!-- at:HH:MM -->` · 구글 캘린더 시간 칸 `<!-- gcal:ID -->` */
  sched?: string
  at?: string
  gcal?: string
  /** CS · 바뀌지 않는 번호 `<!-- t:ID -->` — 시각을 정한 줄에 단다. 제목이 바뀌거나 폴더를 옮겨도 캘린더 짝을 잃지 않는다 */
  id?: string
  /** TS · 나중으로 미룬 일 `<!-- someday -->` — 할 날이 생기면 뗀다 */
  someday?: boolean
  /** TD · 중요 `⏫`(옵시디언 Tasks 표기) */
  flag?: boolean
  /** TD · 태그 — 본문 끝의 `#태그`. 표식이 아니라 글의 일부라 `splitMeta` 는 건드리지 않고(문서에서 늘 보인다) `splitTags` 가 읽는다 */
  tags?: string[]
  /** RP · 반복 `<!-- rep:FREQ=WEEKLY;BYDAY=SA -->`(`core/repeat`). 본문 바로 뒤에 적는다 — 이 표식을 모르는 옛 판도 뒤의 표식들은 그대로 읽게 */
  rep?: string
}
/** TD · 본문 끝에 이어진 `#태그` 들. 숫자뿐인 것(`#123`)과 본문이 통째로 태그인 것은 태그가 아니다 */
export function splitTags(text: string): { text: string; tags: string[] } {
  const tags: string[] = []; let t = text.trimEnd()
  for (let m = TAIL_TAG.exec(t); m; m = TAIL_TAG.exec(t)) { tags.unshift(m[1]); t = t.slice(0, m.index).trimEnd() }
  return { text: t, tags: [...new Set(tags)] }
}
const TAIL_TAG = /(?<=\S)\s+#(?![0-9]+$)([^\s#:·,()[\]]+)$/u
/** 사람이 친 글 → 태그 하나. 빈칸은 `-` 로 */
export const cleanTag = (s: string): string => { const t = s.trim().replace(/^#+/, '').replace(/[#:·,()[\]]/g, '').replace(/\s+/g, '-').slice(0, 30); return /^[0-9]*$/.test(t) ? '' : t }
const tagTail = (tags?: readonly string[]): string => (tags?.length ? ` ${tags.map((t) => `#${t}`).join(' ')}` : '')
/** CS · 새 줄 번호 — 소문자와 숫자 여덟 자 */
export const newTodoId = (): string => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join('')
const TAIL_NOTE = /\s*<!--\s*([^>]*?)\s*-->\s*$/
const TAIL_DUE = /\s*📅\s*(\d{4}-\d{2}-\d{2})\s*$/
const TAIL_FLAG = /\s*⏫\uFE0F?\s*$/u
const TAIL_DONE = /\s*✅\s*(\d{4}-\d{2}-\d{2})\s*$/
/** ⏳(U+23F3) 뒤에 글꼴 표시자(U+FE0F)가 붙어 오기도 한다 — 폰 자판이 그렇게 넣는다 */
const TAIL_SCHED = /\s*⏳\uFE0F?\s*(\d{4}-\d{2}-\d{2})\s*$/u
export const AT_RE = /^([01]\d|2[0-3]):[0-5]\d$/
export function splitMeta(body: string): { text: string; meta: LineMeta } {
  const meta: LineMeta = { by: 'me' }
  let t = body
  // ⚠ 📅 가 표식 뒤에 와도 읽는다 — 옵시디언 Tasks 는 줄 맨 끝에 📅 를 붙인다(리뷰 10/16: 그때 짝 표식을 잃어 두 벌이 생겼다)
  for (let i = 0; i < 16; i++) {
    const d = !meta.due ? TAIL_DUE.exec(t) : null
    if (d) { meta.due = d[1]; t = t.slice(0, d.index); continue }
    const dn = !meta.doneAt ? TAIL_DONE.exec(t) : null
    if (dn) { meta.doneAt = dn[1]; t = t.slice(0, dn.index); continue }
    const sc = !meta.sched ? TAIL_SCHED.exec(t) : null
    if (sc) { meta.sched = sc[1]; t = t.slice(0, sc.index); continue }
    const fl = !meta.flag ? TAIL_FLAG.exec(t) : null
    if (fl) { meta.flag = true; t = t.slice(0, fl.index); continue }
    const m = TAIL_NOTE.exec(t); if (!m) break
    const v = m[1].trim()
    if (v === 'bot') meta.by = 'bot'
    else if (/^bot:proposed(\s+\d{4}-\d{2}-\d{2})?$/.test(v)) { meta.by = 'bot'; meta.proposed = true; const d = v.slice(12).trim(); if (d) meta.proposedAt = d }
    else if (/^ak:\S+$/.test(v)) meta.ak = v.slice(3)
    else if (/^note:[a-z0-9-]+$/i.test(v)) meta.note = v.slice(5)
    else if (v.startsWith('at:') && AT_RE.test(v.slice(3))) meta.at = v.slice(3)
    else if (/^gcal:[A-Za-z0-9_-]+$/.test(v)) meta.gcal = v.slice(5)
    else if (/^t:[a-z0-9]{8}$/.test(v)) meta.id = v.slice(2)
    else if (v === 'someday') meta.someday = true
    else if (v.startsWith('rep:') && okRule(v.slice(4))) meta.rep = v.slice(4)
    else break                                   // 모르는 주석은 본문으로 둔다
    t = t.slice(0, m.index)
  }
  return { text: t.trim(), meta }
}
/**
 * CK-3 규칙 2의 예외 — 사람이 대화에서 «할 일로 적어 줘» 라고 한 턴인가. 그 대화가 곧 상의라 봇이 정식 줄을 바로 쓴다.
 * ⚠ 사람이 시킨 턴이라도 할 일 이야기가 없으면(개발·문서 일 중에 봇이 스스로 남기는 줄) 제안으로 돌린다 — 봇 줄 65% 가 그렇게 쌓였다(기획안 §1).
 */
export const asksTodo = (text: string): boolean => /(할\s?일|todo(?:\.md)?|투두|체크\s?리스트|태스크|task)[^\n.?!]{0,14}?(적|넣|추가|등록|남기|남겨|써|쓰|만들|올려|옮겨|정리|고쳐|바꿔|지워|빼|완료|체크)/i.test(text)
/** 그 세션에서 사람이 마지막으로 한 말 — 다른 봇·루틴이 넣은 말(`from` 없는 사람 줄도 사람 말이다)은 턴 주인(`turnFrom`)으로 거른다 */
export const lastHumanText = (items: readonly ChatItem[]): string => { for (let i = items.length - 1; i >= 0; i--) { const it = items[i]; if (it.kind === 'user') return peelDocRef(it.text).text } return '' }   // VD · 고른 문서 글은 사람 말이 아니다
/** CK-3 · 7일 지난 제안 — 제안 칸이 또 하나의 받은편지함이 되지 않게 접는다(기획안 §12). 날짜 없는 옛 제안은 접지 않는다 */
export const PROPOSAL_STALE_DAYS = 7
export function staleProposal(t: { proposed?: boolean; proposedAt?: string }, today = new Date()): boolean {
  if (!t.proposed || !t.proposedAt || !/^\d{4}-\d{2}-\d{2}$/.test(t.proposedAt)) return false
  const [y, m, d] = t.proposedAt.split('-').map(Number)
  const base = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()
  return Math.round((base - new Date(y, m - 1, d).getTime()) / 86_400_000) >= PROPOSAL_STALE_DAYS
}
/** 제안이 되는 순간 날짜를 찍고, 정식이 되면 지운다 — 7일 지난 제안을 접는 근거다 */
function stampProposed<T extends Partial<LineMeta>>(m: T, was?: boolean): T {
  if (!m.proposed) { const { proposedAt: _x, ...rest } = m; return rest as T }
  return m.proposedAt || was ? m : { ...m, proposedAt: ymd(new Date()) }
}
export function metaTail(meta: Partial<LineMeta>): string {
  return `${meta.rep ? ` <!-- rep:${meta.rep} -->` : ''}${meta.flag ? ' ⏫' : ''}${meta.due ? ` 📅 ${meta.due}` : ''}${meta.sched ? ` ⏳ ${meta.sched}` : ''}${meta.doneAt ? ` ✅ ${meta.doneAt}` : ''}${meta.someday ? ' <!-- someday -->' : ''}${meta.at ? ` <!-- at:${meta.at} -->` : ''}${meta.gcal ? ` <!-- gcal:${meta.gcal} -->` : ''}${meta.id ? ` <!-- t:${meta.id} -->` : ''}${meta.ak ? ` <!-- ak:${meta.ak} -->` : ''}${meta.note ? ` <!-- note:${meta.note} -->` : ''}${meta.by === 'bot' ? (meta.proposed ? ` <!-- bot:proposed${meta.proposedAt ? ` ${meta.proposedAt}` : ''} -->` : ' <!-- bot -->') : ''}`
}

/** `- [ ] 제목: 설명 <!-- bot -->` 줄들을 읽는다. 중첩은 평평하게. 각 줄에 위쪽 `## 제목`(절)을 붙인다. */
export function parseTodo(md: string): TodoItem[] {
  const out: TodoItem[] = []
  const lines = md.split(/\r?\n/)
  let section = ''; const code = codeLines(lines), seen = new Map<string, number>()
  lines.forEach((raw, i) => {
    const hm = code[i] ? null : HEAD.exec(raw)
    if (hm) { const t = hm[1].trim(); if (!/^todo$/i.test(t)) section = t; return } // 맨 위 «# todo» 는 문서 제목이지 절이 아니다
    const m = LINE.exec(raw)
    if (!m) return
    const { text: raw0, meta } = splitMeta(m[3]), { text: body, tags } = splitTags(raw0)
    const c = body.search(/(?<!\d):|:(?!\d)/)   // «17:26» · «1:1» 의 쌍점은 제목과 설명을 가르지 않는다
    const title = c > 0 ? body.slice(0, c).trim() : body
    const desc = c > 0 ? body.slice(c + 1).trim() : ''
    const nth = seen.get(title) ?? 0; seen.set(title, nth + 1)
    out.push({ line: i, done: m[2] !== ' ', title, desc, by: meta.by, section, ...(nth ? { nth } : {}), ...(meta.due ? { due: meta.due } : {}), ...(meta.ak ? { ak: meta.ak } : {}), ...(meta.proposed ? { proposed: true, ...(meta.proposedAt ? { proposedAt: meta.proposedAt } : {}) } : {}), ...(meta.note ? { note: meta.note } : {}), ...(meta.doneAt ? { doneAt: meta.doneAt } : {}), ...(meta.sched ? { sched: meta.sched } : {}), ...(meta.at ? { at: meta.at } : {}), ...(meta.gcal ? { gcal: meta.gcal } : {}), ...(meta.id ? { id: meta.id } : {}), ...(meta.someday ? { someday: true } : {}), ...(meta.flag ? { flag: true } : {}), ...(tags.length ? { tags } : {}), ...(meta.rep ? { rep: meta.rep } : {}) })
  })
  return out
}

export function formatLine(title: string, desc: string, by: TodoItem['by'], done = false, meta: Omit<Partial<LineMeta>, 'by'> = {}): string {
  const t = title.trim().replace(/\s*:\s*$/, '')
  const body = desc.trim() ? `${t}: ${desc.trim()}` : t
  return `- [${done ? 'x' : ' '}] ${body}${tagTail(meta.tags)}${metaTail({ ...meta, by })}`
}

/**
 * 체크 토글 — 그 줄만 바꾼다(바이트 보존: 다른 줄·개행은 그대로).
 * TP-7 · `stamp`(YYYY-MM-DD)를 주면 끝낸 날을 `✅ 날짜` 로 단다. 체크를 풀면 붙어 있던 끝낸 날을 뗀다.
 */
export function toggleLine(md: string, line: number, done: boolean, stamp?: string): string {
  const nl = md.includes('\r\n') ? '\r\n' : '\n'
  const lines = md.split(/\r?\n/)
  const m = LINE.exec(lines[line] ?? '')
  if (!m) return md
  const sm = splitMeta(m[3])
  const want = done ? (stamp && /^\d{4}-\d{2}-\d{2}$/.test(stamp) ? stamp : sm.meta.doneAt) : undefined
  const body = want !== sm.meta.doneAt ? `${sm.text}${metaTail({ ...sm.meta, doneAt: want })}` : m[3]
  lines[line] = `${m[1]}- [${done ? 'x' : ' '}] ${body}`
  return lines.join(nl)
}

/**
 * RP · 반복하는 일을 끝낸다 — 다음 날짜의 새 줄을 바로 위에 세우고, 끝낸 줄에서는 반복을 뗀다(그래서 같은 줄이 다음 것을 두 번 만들지 않는다).
 * 마감이 있으면 같은 만큼 뒤로 간다. 끝난 반복이면 새 줄 없이 반복만 뗀다. `line` 은 끝낼 줄이 지금 선 자리다.
 */
export interface Rolled { md: string; line: number; rep: string; /** 새 줄 */ next?: { id: string; day: string; note?: string } }
export function rollLine(md: string, line: number, today: string, fresh: { id: string; note: string }): Rolled | null {
  const { nl, lines } = split(md), m = LINE.exec(lines[line] ?? ''); if (!m) return null
  const { text, meta } = splitMeta(m[3]); if (!meta.rep || meta.proposed) return null
  const base = meta.sched ?? meta.due, r = rollOf(meta.rep, base, today), { rep, ...rest } = meta
  lines[line] = `${m[1]}- [${m[2]}] ${text}${metaTail(rest)}`; if (!r) return { md: lines.join(nl), line, rep }
  const move = (d: string) => { const gap = Math.round((Date.parse(r.day) - Date.parse(base!)) / 86_400_000); return new Date(Date.parse(d) + gap * 86_400_000).toISOString().slice(0, 10) }, late = meta.due && base ? move(meta.due) : undefined
  const next: LineMeta = { by: meta.by, rep: r.rule, ...(meta.flag ? { flag: true } : {}), ...(late ? { due: late } : {}), ...(meta.sched || !meta.due ? { sched: r.day } : {}), ...(meta.at ? { at: meta.at } : {}), id: fresh.id, ...(meta.note ? { note: fresh.note } : {}) }
  lines.splice(line, 0, `${m[1]}- [ ] ${text}${metaTail(next)}`)
  return { md: lines.join(nl), line: line + 1, rep, next: { id: fresh.id, day: r.day, ...(meta.note ? { note: meta.note } : {}) } }
}

/**
 * 제목·설명 편집 — 그 줄만. 완료 상태와 표식(봇·짝·제안)은 유지.
 * `due` — 안 주면(undefined) 마감도 그대로, `null` 이면 지운다, 날짜면 바꾼다.
 */
export function editLine(md: string, line: number, title: string, desc: string, due?: string | null): string {
  const nl = md.includes('\r\n') ? '\r\n' : '\n'
  const lines = md.split(/\r?\n/)
  const m = LINE.exec(lines[line] ?? '')
  if (!m || !title.trim()) return md
  const { text, meta } = splitMeta(m[3]), { tags } = splitTags(text)
  const next = due === undefined ? meta.due : due ?? undefined
  lines[line] = `${m[1]}${formatLine(title, desc, meta.by, m[2] !== ' ', { ...meta, due: next, tags })}`
  return lines.join(nl)
}
/** CK-1 · 마감만 바꾼다 — 본문·표식은 바이트 그대로. `null` 이면 지운다 */
export function setDueLine(md: string, line: number, due: string | null): string {
  const nl = md.includes('\r\n') ? '\r\n' : '\n'
  const lines = md.split(/\r?\n/)
  const m = LINE.exec(lines[line] ?? '')
  if (!m) return md
  if (due !== null && !/^\d{4}-\d{2}-\d{2}$/.test(due)) return md
  const { text, meta } = splitMeta(m[3])
  lines[line] = `${m[1]}- [${m[2]}] ${text}${metaTail({ ...meta, due: due ?? undefined })}`
  return lines.join(nl)
}
/** 표식만 바꾼다(짝 id · 제안 → 정식) — 본문은 그대로 */
export function setMetaLine(md: string, line: number, patch: Partial<LineMeta>): string {
  const nl = md.includes('\r\n') ? '\r\n' : '\n'
  const lines = md.split(/\r?\n/)
  const m = LINE.exec(lines[line] ?? '')
  if (!m) return md
  const { text, meta } = splitMeta(m[3]), body = patch.tags ? `${splitTags(text).text}${tagTail(patch.tags)}` : text
  lines[line] = `${m[1]}- [${m[2]}] ${body}${metaTail(stampProposed({ ...meta, ...patch }, meta.proposed))}`
  return lines.join(nl)
}
/** 줄 삭제 — 그 줄만 지운다 (되돌리기는 화면이 addLine 으로) */
export function deleteLine(md: string, line: number): string {
  const nl = md.includes('\r\n') ? '\r\n' : '\n'
  const lines = md.split(/\r?\n/)
  if (!LINE.test(lines[line] ?? '')) return md
  lines.splice(line, 1)
  return lines.join(nl)
}

/**
 * 새 항목 추가 — `section` 이 있으면 그 절의 마지막 항목 뒤. 없으면 맨 앞의 `## 할 일`, 그것도 없이 섹션만 있으면 섹션 없는 자리(첫 섹션 앞),
 * 섹션이 하나도 없으면 첫 `## 완료` 절 앞 → 마지막 체크박스 뒤 → 파일 끝. `done` 이면 끝낸 줄로 «완료» 절에.
 */
export function addLine(md: string, title: string, desc: string, by: TodoItem['by'], section = '', meta: Omit<Partial<LineMeta>, 'by'> = {}, done = false): string {
  const nl = md.includes('\r\n') ? '\r\n' : '\n'
  const lines = md.length ? md.split(/\r?\n/) : []
  const entry = formatLine(title, desc, by, done, stampProposed(meta)), secs = section ? [] : todoSections(md), base = baseSection(secs), code = codeLines(lines)
  const want = done ? (h: string) => isDoneSection(h) : section || base ? (h: string) => h === (section || base) : null
  if (want) { // 그 절 안 마지막 항목 뒤 (절 끝의 빈 줄 위)
    const start = lines.findIndex((l, i) => { const hm = code[i] ? null : HEAD.exec(l); return !!hm && want(hm[1].trim()) })
    if (start >= 0) {
      let at = endOf(lines, start)
      while (at > start + 1 && lines[at - 1].trim() === '') at--
      lines.splice(at, 0, entry)
      return lines.join(nl)
    }
  }
  if (secs.length && !base) return moveToSection([...lines, entry].join(nl), lines.length, '')
  const doneIdx = lines.findIndex((l) => /^##\s*완료/.test(l))
  if (doneIdx >= 0) {
    let at = doneIdx
    while (at > 0 && lines[at - 1].trim() === '') at--
    lines.splice(at, 0, entry)
    return lines.join(nl)
  }
  let last = -1
  lines.forEach((l, i) => { if (LINE.test(l)) last = i })
  if (last >= 0) {
    lines.splice(last + 1, 0, entry)
    return lines.join(nl)
  }
  if (lines.length === 0) return `# todo${nl}${nl}${entry}${nl}`
  if (lines[lines.length - 1] !== '') lines.push('')
  lines.push(entry)
  return lines.join(nl)
}

/**
 * 줄 하나를 다른 자리로 옮긴다 — 끌어서 순서 바꾸기(V15). `before` 줄 **앞**에 놓고, null 이면 마지막 항목 뒤.
 * 다른 줄(절 제목·빈 줄·주석)은 건드리지 않는다. 옮기면 줄 번호가 바뀌므로 화면은 다시 parseTodo 한 결과를 쓴다.
 */
export function moveLine(md: string, from: number, before: number | null): string {
  const nl = md.includes('\r\n') ? '\r\n' : '\n'
  const lines = md.split(/\r?\n/)
  if (!LINE.test(lines[from] ?? '')) return md
  if (before === from || before === from + 1) return md
  const [row] = lines.splice(from, 1)
  let at: number
  if (before === null) { let last = -1; lines.forEach((l, i) => { if (LINE.test(l)) last = i }); at = last + 1 }
  else at = Math.max(0, Math.min(lines.length, before > from ? before - 1 : before))
  lines.splice(at, 0, row)
  return lines.join(nl)
}

/**
 * 체크 — `[x]` 로 바꾸고 «완료» 절이 있으면 그 절 끝으로 내린다 (V15).
 * 체크를 풀 때는 제자리에서 `[ ]` 로만 바꾼다 — 원래 어느 절이었는지는 파일에 없으니 지어내지 않는다.
 */
export function toggleAndMove(md: string, line: number, done: boolean, stamp?: string): string {
  const next = toggleLine(md, line, done, stamp)
  if (!done || next === md) return next
  const lines = next.split(/\r?\n/)
  const code = codeLines(lines), secStart = lines.findIndex((l, i) => { const hm = code[i] ? null : HEAD.exec(l); return !!hm && isDoneSection(hm[1]) })
  if (secStart < 0) return next // 완료 절이 없으면 제자리
  if (line > secStart && endOf(lines, secStart) > line) return next // 이미 완료 절 안
  let at = endOf(lines, secStart)
  while (at > secStart + 1 && lines[at - 1].trim() === '') at--
  return moveLine(next, line, at)
}

/* ───────── TD · 섹션 — todo.md 의 `## 제목` ───────── */

const DEEP = /^(#{2,6})\s+(.*)$/
const split = (md: string) => ({ nl: md.includes('\r\n') ? '\r\n' : '\n', lines: md.split(/\r?\n/) })
/** 제목 줄 찾기 — 코드 상자 안의 `#` 은 제목이 아니다 */
const findHead = (lines: string[], is: (name: string) => boolean): number => { const code = codeLines(lines); return lines.findIndex((l, i) => { const m = code[i] ? null : DEEP.exec(l); return !!m && is(m[2].trim()) }) }
const headAt = (lines: string[], name: string): number => findHead(lines, (h) => h === name)
/** 제목 줄 다음부터 다음 제목 앞까지 */
function endOf(lines: string[], from: number): number { const code = codeLines(lines); for (let i = from + 1; i < lines.length; i++) if (!code[i] && HEAD.test(lines[i])) return i; return lines.length }
/**
 * 섹션으로 세울 제목 — «완료» 와 체크박스 없이 글만 있는 절(«확인 필요» 같은 것)은 뺀다. 막 만든 빈 섹션은 넣는다.
 * 맨 위 `# 제목` 은 문서 이름이라 섹션이 아니다.
 */
export function todoSections(md: string): string[] {
  const { lines } = split(md), out: string[] = [], code = codeLines(lines)
  lines.forEach((l, i) => {
    const m = code[i] ? null : DEEP.exec(l); if (!m) return
    const name = m[2].trim(), body = lines.slice(i + 1, endOf(lines, i)).filter((x) => x.trim())
    if (!name || isDoneSection(name) || out.includes(name) || (body.length && !body.some((x) => LINE.test(x)))) return
    out.push(name)
  })
  return out
}
/** TD · 맨 앞의 `## 할 일` 은 섹션이 아니라 목록 그 자체다 — 이름을 따로 보이지 않고, «섹션 없이» 가 여기를 가리킨다 */
/** 붙들고 있던 할 일을 새 목록에서 다시 찾는다 — 그 줄이 그대로면 그 줄, 밀렸으면 이름이 같은 하나. 여럿이라 모르면 없다고 한다(엉뚱한 줄을 건드리지 않는다) */
export const followItem = (list: TodoItem[], t: Pick<TodoItem, 'line' | 'title' | 'done'>): TodoItem | undefined => {
  const at = list.find((x) => x.line === t.line && x.title === t.title); if (at) return at
  const m = list.filter((x) => x.title === t.title && x.done === t.done); return m.length === 1 ? m[0] : undefined
}
export const baseSection = (secs?: string[]): string => (secs?.[0]?.trim() === '할 일' ? secs[0] : '')
export const cleanSection = (s: string): string => s.replace(/[\r\n]+/g, ' ').replace(/^[#\s]+/, '').trim().slice(0, 60)
const doneAtLine = (lines: string[]): number => findHead(lines, isDoneSection)
/** 글을 `at` 에 넣는다 — 앞뒤로 빈 줄 하나씩 */
const putBlock = (lines: string[], at: number, block: string[]): void => {
  let a = at; while (a > 0 && !lines[a - 1].trim()) a--
  let z = at; while (z < lines.length && !lines[z].trim()) z++
  lines.splice(a, z - a, ...(a ? [''] : []), ...block, '')
}
/** 섹션 더하기 — «완료» 앞, 없으면 맨 끝 */
export function addSection(md: string, name: string): string {
  const { nl, lines } = split(md), n = cleanSection(name); if (!n || headAt(lines, n) >= 0) return md
  if (!md.trim()) return `# todo${nl}${nl}## ${n}${nl}`
  const d = doneAtLine(lines); putBlock(lines, d < 0 ? lines.length : d, [`## ${n}`]); return lines.join(nl)
}
export function renameSection(md: string, from: string, to: string): string {
  const { nl, lines } = split(md), n = cleanSection(to), i = headAt(lines, from); if (!n || i < 0 || n === from || headAt(lines, n) >= 0) return md
  lines[i] = `${DEEP.exec(lines[i])![1]} ${n}`; return lines.join(nl)
}
/** 섹션을 `before` 섹션 앞으로. null 이면 섹션들의 맨 뒤(«완료» 앞) */
export function moveSection(md: string, name: string, before: string | null): string {
  const { nl, lines } = split(md), i = headAt(lines, name); if (i < 0 || before === name) return md
  const block = lines.splice(i, endOf(lines, i) - i); while (block.length > 1 && !block[block.length - 1].trim()) block.pop()
  const b = before === null ? -1 : headAt(lines, before), d = doneAtLine(lines)
  putBlock(lines, b >= 0 ? b : d < 0 ? lines.length : d, block); return lines.join(nl)
}
/** 섹션 지우기 — 제목만 없앤다. 그 안의 할 일과 글은 섹션 없는 자리(첫 섹션 앞)로 올라간다 */
export function dropSection(md: string, name: string): string {
  const { nl, lines } = split(md), i = headAt(lines, name); if (i < 0) return md
  const block = lines.splice(i, endOf(lines, i) - i).slice(1); while (block.length && !block[0].trim()) block.shift(); while (block.length && !block[block.length - 1].trim()) block.pop()
  if (!block.length) { if (lines[i] !== undefined && !lines[i].trim() && (!i || !lines[i - 1].trim())) lines.splice(i, 1); return lines.join(nl) }
  let at = findHead(lines, () => true); if (at < 0) at = lines.length
  let a = at; while (a > 0 && !lines[a - 1].trim()) a--
  const loose = a > 0 && !HEAD.test(lines[a - 1])   // 섹션 없는 일이 이미 있으면 바로 아래에 잇는다
  lines.splice(a, at - a, ...(loose || !a ? [] : ['']), ...block, ''); return lines.join(nl)
}
/** 할 일을 섹션으로 — 그 섹션 끝에. '' 은 섹션 없는 자리. `before` 를 주면 그 줄 앞. 밑에 들여 쓴 줄도 같이 간다 */
export function moveToSection(md: string, line: number, name: string, before?: number): string {
  const { nl, lines } = split(md); if (!LINE.test(lines[line] ?? '')) return md
  let z = line + 1; while (z < lines.length && /^\s+\S/.test(lines[z]) && !LINE.test(lines[z])) z++
  if (before !== undefined && before >= line && before <= z) return md
  const mark = before === undefined ? -1 : before > line ? before - (z - line) : before, block = lines.splice(line, z - line)
  let at: number
  if (mark >= 0) at = mark
  else if (name) { const h = headAt(lines, name); if (h < 0) return md; at = endOf(lines, h); while (at > h + 1 && !lines[at - 1].trim()) at-- }
  else { at = findHead(lines, () => true); if (at < 0) at = lines.length; while (at > 0 && !lines[at - 1].trim()) at-- }
  const under = at > 0 && !LINE.test(lines[at - 1]) && !/^\s+\S/.test(lines[at - 1]) && !name && mark < 0   // `# todo` 나 머리글 바로 밑이면 한 줄 띄운다
  lines.splice(at, 0, ...(under ? [''] : []), ...block); if (HEAD.test(lines[at + block.length + (under ? 1 : 0)] ?? '')) lines.splice(at + block.length + (under ? 1 : 0), 0, '')
  return lines.join(nl)
}

/**
 * 🔴 **CK-3 · 할 일 만들기 규칙의 기본값** (2026-10-16 Dave «추천대로» · 기획안 §4). 볼트 루트 CLAUDE.md 에 ```md todo-rules``` 블록이 있으면
 * 그것이 이긴다(`Registry.todoRules`). 종전 규약 3번(«다음 세션에서 할 일도 적을 수 있다»)과 5번(«기한 문법을 만들지 않는다»)을 바꿨다.
 */
export const TODO_RULES_PROMPT = `이 폴더의 todo.md 는 사람과 봇이 같이 쓰는 할 일 목록이다. 규약:
1. 할 일 한 줄 = 누군가 해야 할 행동 하나. 기다리는 일·확인 필요는 체크박스가 아니라 일반 불릿("- ")으로 쓴다.
2. 봇은 줄을 직접 쓰지 않고 todo_propose 로 제안한다. 사람이 [넣기] 한 것만 정식 할 일이 된다. 예외: 사람이 대화에서 «할 일로 적어 줘» 라고 한 것은 todo_add 로 바로 쓴다.
3. 봇 자신이 다음 세션에 할 일은 todo.md 가 아니라 state.md «다음 작업» 에 쓴다.
4. 줄 모양은 "- [ ] 제목(한글 15자 이내): 설명 — 약 N분 · 첫 행동: …" 이다. 마감은 바깥에서 정해진 날(제출일·행사일·약속일)만 due 로 준다 — 줄 끝에 "📅 YYYY-MM-DD" 로 붙는다. 지어내지 않는다.
5. 같은 일이 이미 있으면 새로 만들지 않는다 — 그 줄 설명에 덧붙이자고 대화에서 말한다.
네가 남긴 정식 줄(<!-- bot -->)은 먼저 처리하거나 왜 못 했는지 설명을 갱신한다. 완료한 항목은 "- [x]" 로 바꾼다. 줄 끝 표식(📅 · <!-- … -->)은 지우거나 고치지 않는다.`

/**
 * 🔴 **AK · 안 끝난 일이 맨 위에 온다** (2026-09-24 Dave: *«아직 끝내지 않은 항목이 맨 상단에 떠야 돼.
 *    지금 완료된 게 굳이 너무 많이 나와서 아직 안 끝낸 리스트가 뭔지 파악하기가 너무 어려워»*).
 * 종전 차례는 **파일 순서 그대로**였다. 「완료」 절 하나는 접혀 있었지만, 절 안에서 그 자리에 체크한 항목은
 *   (완료 절이 없는 파일에서는 `toggleAndMove` 가 제자리에 둔다) 안 끝난 일 사이에 그대로 섞여 있었다.
 * ⚠ **파일은 건드리지 않는다.** 이건 보여 주는 차례일 뿐이라, todo.md 를 다른 도구로 열면 쓴 그대로다.
 */
export const DONE_PEEK = 1   // RB · 2026-12-04 Dave «할일에 완료된건 마지막 1개만 보여주고, 더보기로 해줘» — 종전 3(9/24 AK «최근 몇 개»)

/** 한 절 안 — 안 끝난 것이 위, 끝난 것이 아래. 각 무리 안 차례는 **파일 그대로** (끌어 옮긴 순서를 지킨다) */
export function orderItems<T extends { done: boolean }>(list: T[]): T[] {
  return [...list.filter((t) => !t.done), ...list.filter((t) => t.done)]
}

/** 절 차례 — 안 끝난 일이 하나라도 있는 절이 먼저. 그 안에서는 파일 순서 그대로 */
export function orderSections<T extends { done: boolean }>(secs: [string, T[]][]): [string, T[]][] {
  const live = (l: T[]) => l.some((t) => !t.done)
  return [...secs.filter(([, l]) => live(l)), ...secs.filter(([, l]) => !live(l))]
}

/**
 * 끝난 것은 **최근 몇 개만** 보이고 나머지는 「더보기」 뒤로.
 * ⚠ 완료 시각은 파일에 없다 — 지어내지 않는다. 대신 `toggleAndMove` 가 체크한 줄을 **완료 절 끝**으로 보내므로
 *    **파일에서 뒤에 있는 것이 최근**이다. 그래서 «마지막 `peek` 개» 를 보여 준다.
 */
export function peekDone<T extends { done: boolean }>(list: T[], peek = DONE_PEEK, all = false): { rows: T[]; hidden: number } {
  const done = list.filter((t) => t.done)
  if (all || done.length <= peek) return { rows: done, hidden: 0 }
  return { rows: done.slice(done.length - peek), hidden: done.length - peek }
}

/* ───────── TP-7 · 끝난 줄 접기 — todo.md 에서 todo-past.md 로 ───────── */

/**
 * 🔴 **TP-7 · 끝난 지 오래된 줄은 todo-past.md 로 옮긴다** (2026-12-08 Dave «todo.md 도 너무 내용이 지나치게 많아서 … 더 깔끔하게
 *    정리할 방법도 고민해줘» → 목업 «세부 파일 + 끝난 줄 접기» 확정).
 *    지우지 않고 옮긴다 — «무엇을 요청했고 어떻게 처리됐나» 대조는 todo-past.md 에서 그대로 된다(볼트 규칙).
 *    · 대상: 끝낸 날(`✅ YYYY-MM-DD`)이 `days` 일 넘은 줄. `undated` 면 날짜 없는 끝난 줄도(TP-7 전에 끝낸 줄 — 첫 이전 때만, 사람이 누른다).
 *    · 줄 밑의 들여 쓴 줄(→ 처방 등)도 같이 간다. 절 제목은 옮긴 쪽에 «원래 절» 로 남긴다.
 */
export const FOLD_DAYS = 30
export const PAST_FILE = 'todo-past.md'
export function foldDone(md: string, today: Date, opts: { days?: number; undated?: boolean } = {}): { md: string; moved: { section: string; lines: string[] }[]; count: number } {
  const days = opts.days ?? FOLD_DAYS
  const cutoff = new Date(today.getFullYear(), today.getMonth(), today.getDate() - days)
  const old = (d?: string): boolean => { if (!d) return !!opts.undated; const [y, m, dd] = d.split('-').map(Number); return new Date(y, m - 1, dd) < cutoff }
  const lines = md.split(/\r?\n/)
  const take = new Set<number>()
  const bySec = new Map<string, string[]>()
  for (const it of parseTodo(md)) {
    if (!it.done || !old(it.doneAt)) continue
    const grab = [lines[it.line]]; take.add(it.line)
    for (let j = it.line + 1; j < lines.length && /^\s+\S/.test(lines[j]) && !LINE.test(lines[j]); j++) { grab.push(lines[j]); take.add(j) }
    const k = it.section ?? ''; bySec.set(k, [...(bySec.get(k) ?? []), ...grab])
  }
  if (!take.size) return { md, moved: [], count: 0 }
  const kept = lines.filter((_, i) => !take.has(i))
  const moved = [...bySec].map(([section, ls]) => ({ section, lines: ls }))
  return { md: kept.join('\n'), moved, count: moved.reduce((n, s) => n + s.lines.filter((l) => LINE.test(l)).length, 0) }
}
/** todo-past.md 에 덧붙일 덩이 — 날짜 머리 + 원래 절마다 */
export function pastBlock(moved: { section: string; lines: string[] }[], stamp: string): string {
  return `\n## ${stamp} 옮김\n` + moved.map((s) => `${s.section ? `\n### ${s.section}\n` : '\n'}${s.lines.join('\n')}`).join('\n') + '\n'
}
export const PAST_HEAD = '# 지난 할 일\n\n> todo.md 에서 끝난 지 30일 넘은 줄을 옮겨 둔 곳이다. 지우지 않는다 — 무엇을 요청했고 어떻게 처리됐는지는 여기서 대조한다.\n'
