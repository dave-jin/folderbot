import type { ListWhen } from '../host/taskTools'

/**
 * BT · `folderbot todo` — 바깥 상대(할일이)가 셸에서 Folder Bot 할 일을 읽고 고친다 (2026-12-26 «근거 있으면 바로»).
 * 여기는 인자 읽기와 글 만들기만 한다(순수). 길과 토큰은 `folderbot ask` 와 같다(host/index.ts).
 */
export const TODO_EXIT = { ok: 0, some: 1, usage: 2, refused: 3, hostDown: 4 } as const
export const TODO_CARD = `folderbot todo --as <상대> <일> …
  list  [--when open|today|late|week|done] [--folder 폴더]        할 일 읽기(기본 open)
  add   "제목" --source "어디서 나온 일인지" [--folder 폴더] [--day 날짜] [--at 14:30] [--due 날짜] [--min 분] [--repeat "매주 토"] [--desc 설명] [--flag] [--someday]
  move  <key> --day 날짜 [--at 14:30] [--min 분]                  날짜·시각 옮기기(--day none 이면 날짜 빼기 · --at none 이면 시각 빼기)
  later <key>                                                    나중에로
  done  <key> · undone <key>                                     끝내기 · 되돌리기
  note  <key> "덧붙일 글"                                         세부 내용 끝에 덧붙이기(지우지 않는다)
  batch -                                                        여러 일을 한 번에 — JSON 배열을 표준 입력으로
key 는 list 가 준다. --json 을 주면 JSON 으로 찍는다. 초대 메일과 구글 일정은 여기서 못 한다(사람이 화면에서).`

export type TodoOp =
  | { op: 'list'; when?: ListWhen; folder?: string; limit?: number }
  | { op: 'add'; title: string; source: string; desc?: string; folder?: string; day?: string; at?: string; due?: string; min?: number; repeat?: string; someday?: boolean; flag?: boolean }
  | { op: 'update'; key: string; day?: string | null; at?: string | null; min?: number; done?: boolean; someday?: boolean; note?: string; repeat?: string | null }
export interface TodoArgs { as?: string; json: boolean; help?: boolean; stdin?: boolean; ops: TodoOp[] }

const WHEN: readonly string[] = ['open', 'today', 'late', 'week', 'done']
const VALUE = new Set(['--as', '--when', '--folder', '--source', '--day', '--at', '--due', '--min', '--repeat', '--desc', '--limit'])
const FLAG = new Set(['--flag', '--someday'])
const USES: Record<string, string[]> = { list: ['--when', '--folder', '--limit'], add: ['--source', '--folder', '--day', '--at', '--due', '--min', '--repeat', '--desc', '--flag', '--someday'], move: ['--day', '--at', '--min'], later: [], done: [], undone: [], note: [], batch: [] }

export function parseTodoArgs(argv: string[]): TodoArgs {
  const o: TodoArgs = { json: false, ops: [] }, v: Record<string, string> = {}, on = new Set<string>(), rest: string[] = []
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--help' || a === '-h') o.help = true
    else if (a === '--json') o.json = true
    else if (VALUE.has(a)) { const x = argv[++i]; if (x === undefined || x.startsWith('--')) throw new Error(`${a} 뒤에 값이 없어요`); v[a] = x }
    else if (FLAG.has(a)) on.add(a)
    else if (a.startsWith('--')) throw new Error(`모르는 옵션이에요: ${a}`)
    else rest.push(a)
  }
  if (o.help) return o
  o.as = v['--as']; if (!o.as) throw new Error('--as <상대> 가 필요해요(예: --as halili)')
  const verb = rest.shift() ?? '', uses = USES[verb]; if (!uses) throw new Error(verb ? `모르는 일이에요: ${verb}` : '무엇을 할지 적어 주세요')
  for (const k of [...Object.keys(v), ...on]) if (k !== '--as' && !uses.includes(k)) throw new Error(`${verb} 에는 ${k} 를 못 써요`)
  const num = (k: string): number | undefined => { if (v[k] === undefined) return undefined; const n = Number(v[k]); if (!Number.isInteger(n) || n < 1) throw new Error(`${k} 는 숫자예요: ${v[k]}`); return n }
  const none = (k: string): string | null | undefined => (v[k] === undefined ? undefined : /^(none|없음)$/i.test(v[k]) ? null : v[k])
  const one = (what: string): string => { const x = rest.join(' ').trim(); if (!x) throw new Error(`${what} 가 없어요`); return x }
  if (verb === 'list') {
    if (v['--when'] && !WHEN.includes(v['--when'])) throw new Error(`--when 은 ${WHEN.join(' · ')} 중 하나예요`)
    o.ops.push({ op: 'list', ...(v['--when'] ? { when: v['--when'] as ListWhen } : {}), ...(v['--folder'] ? { folder: v['--folder'] } : {}), ...(num('--limit') ? { limit: num('--limit') } : {}) })
  } else if (verb === 'add') {
    const title = one('제목'); if (!v['--source']) throw new Error('--source 가 필요해요 — 메일 제목 · 카톡 방과 시각 · 링크처럼 어디서 나온 일인지')
    const str = (k: string, n: string) => (v[k] === undefined ? {} : { [n]: v[k] })
    o.ops.push({ op: 'add', title, source: v['--source'], ...str('--desc', 'desc'), ...str('--folder', 'folder'), ...str('--day', 'day'), ...str('--at', 'at'), ...str('--due', 'due'), ...str('--repeat', 'repeat'), ...(num('--min') ? { min: num('--min') } : {}), ...(on.has('--flag') ? { flag: true } : {}), ...(on.has('--someday') ? { someday: true } : {}) })
  } else if (verb === 'batch') { if (rest.join('') !== '-') throw new Error('batch 뒤에는 - 를 적고 JSON 을 표준 입력으로 주세요'); o.stdin = true }
  else if (verb === 'note') { const key = rest.shift(); if (!key) throw new Error('key 가 없어요 — list 로 보세요'); o.ops.push({ op: 'update', key, note: one('덧붙일 글') }) }
  else {
    const key = rest.shift(); if (!key) throw new Error('key 가 없어요 — list 로 보세요'); if (rest.length) throw new Error(`알 수 없는 말이 남았어요: ${rest.join(' ')}`)
    if (verb === 'move') {
      const day = none('--day'), at = none('--at'), min = num('--min'); if (day === undefined && at === undefined && min === undefined) throw new Error('--day · --at · --min 가운데 하나는 주세요')
      o.ops.push({ op: 'update', key, ...(day !== undefined ? { day } : {}), ...(at !== undefined ? { at } : {}), ...(min ? { min } : {}) })
    } else o.ops.push({ op: 'update', key, ...(verb === 'later' ? { someday: true } : { done: verb === 'done' }) })
  }
  return o
}

export const OPS_MAX = 100
/** 창구와 batch 가 받는 일 목록 — 모양이 틀리면 하나도 하지 않는다 */
export function readOps(x: unknown): TodoOp[] {
  if (!Array.isArray(x) || !x.length) throw new Error('할 일 목록(ops)이 비었어요')
  if (x.length > OPS_MAX) throw new Error(`한 번에 ${OPS_MAX}개까지예요`)
  const S = ['title', 'source', 'desc', 'folder', 'due', 'key', 'note'], N = ['min', 'limit'], B = ['someday', 'flag', 'done'], Z = ['day', 'at', 'repeat']
  return x.map((r, i) => {
    const o = (r && typeof r === 'object' ? r : {}) as Record<string, unknown>, at = `${i + 1}번째`
    if (!['list', 'add', 'update'].includes(String(o.op))) throw new Error(`${at}: op 는 list · add · update 중 하나예요`)
    for (const [k, v] of Object.entries(o)) {
      if (k === 'op' || v === undefined) continue
      const ok = S.includes(k) ? typeof v === 'string' : N.includes(k) ? typeof v === 'number' : B.includes(k) ? typeof v === 'boolean' : Z.includes(k) ? typeof v === 'string' || (v === null && o.op === 'update') : k === 'when' ? WHEN.includes(String(v)) : false
      if (!ok) throw new Error(`${at}: ${k} 를 못 읽었어요`)
    }
    if (o.op === 'add' && (!String(o.title ?? '').trim() || !String(o.source ?? '').trim())) throw new Error(`${at}: add 에는 title 과 source 가 필요해요`)
    if (o.op === 'update' && !String(o.key ?? '').trim()) throw new Error(`${at}: update 에는 key 가 필요해요`)
    return o as unknown as TodoOp
  })
}

export type OpResult = { ok: true; [k: string]: unknown } | { ok: false; error: string }
interface Row { key: string; folder: string; title: string; day?: string; at?: string; due?: string; min?: number; repeat?: string; late?: boolean; flag?: boolean; someday?: boolean; proposed?: boolean; done?: string }
const rowText = (t: Row): string => [t.key, t.day ? `${t.day}${t.at ? ` ${t.at}` : ''}` : t.someday ? '나중에' : '날짜 없음', t.folder, `${t.flag ? '❗' : ''}${t.title}`, [t.late ? '밀림' : '', t.proposed ? '제안' : '', t.min ? `${t.min}분` : '', t.due ? `마감 ${t.due}` : '', t.repeat ?? '', t.done ? `끝냄 ${t.done}` : ''].filter(Boolean).join(' · ')].join('\t')
/** 결과를 사람이 읽는 줄로 */
export function resultText(op: TodoOp, r: OpResult): string {
  if (!r.ok) return `못 했어요 · ${r.error}`
  if (op.op === 'list') { const rows = (r.tasks ?? []) as Row[]; return rows.length ? [...rows.map(rowText), ...(Number(r.total) > rows.length ? [`… ${Number(r.total) - rows.length}개 더`] : [])].join('\n') : '없어요' }
  if (op.op === 'add') return r.same ? `이미 있어요 · ${r.key} · ${r.folder}` : `넣었어요 · ${r.key} · ${r.folder}`
  return `고쳤어요 · ${r.title} · ${r.folder}${r.next ? ` · 다음은 ${r.next}` : ''}`
}
