// 옮기기 실행기 — 연습은 볼트 사본에, 본판은 진짜 볼트에. 쓰는 일은 모두 제품의 저장 함수로 한다(표식 · 세부 파일 · 원자적 쓰기가 앱과 같다)
//   node scripts/akiflow/run.mjs --vault <볼트> --tasks <백업.json> --rules <반복.json> --log <기록.json> [--today YYYY-MM-DD] [--write]
//   node scripts/akiflow/run.mjs --vault <볼트> --undo <기록.json>
// `--write` 가 없으면 아무것도 쓰지 않고 표만 보여 준다. 같은 기록으로 두 번 돌려도 이미 옮긴 일은 건너뛴다.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { parse } from 'yaml'
import { newTodoId } from '../../src/core/todo'
import type { TodoItem } from '../../src/core/types'
import { noteDrop, noteRead, noteWrite, readTodo, todoAdd, todoDelete, todoMeta } from '../../src/host/todoStore'
import { mapTasks, type AkRules, type AkTask, type Row } from './map'

const A = process.argv.slice(2), opt = (k: string) => { const i = A.indexOf(`--${k}`); return i < 0 ? undefined : A[i + 1] }, need = (k: string) => { const v = opt(k); if (!v) { console.error(`--${k} 가 필요해요`); process.exit(2) } return v }
const vault = need('vault'), json = <T>(f: string): T => JSON.parse(readFileSync(f, 'utf8')) as T, N = (s: string) => s.normalize('NFC')
interface Did { ak: string; rel: string; id: string; how: 'new' | 'join'; title: string; was?: Partial<TodoItem> }
const find = (rel: string, id: string) => readTodo(join(vault, rel)).find((t) => t.id === id)

if (opt('undo')) {
  const l = json<Did[]>(need('undo')); let n = 0, left = 0
  for (const d of l.reverse()) { const t = find(d.rel, d.id); if (!t || d.how === 'join' || t.done) { left++; continue } todoDelete(join(vault, d.rel), t.line); if (t.note) noteDrop(join(vault, d.rel), t.note); n++ }
  console.log(`거둔 것 ${n} · 그대로 둔 것 ${left}(합친 줄이거나 그사이 끝냈거나 지운 것)`); process.exit(0)
}
const now = new Date(), p2 = (n: number) => String(n).padStart(2, '0'), today = opt('today') ?? `${now.getFullYear()}-${p2(now.getMonth() + 1)}-${p2(now.getDate())}`
const inbox = ''   // 폴더 없는 일은 볼트 맨 위 todo.md 에 산다(src/host/day.ts)
const live = new Map<string, string>()   // 봇이 있는 폴더 이름 → 자리. 플래너가 읽는 곳이 봇 폴더와 인박스뿐이라 봇 없는 폴더에 넣으면 안 보인다
for (const b of (parse(readFileSync(join(vault, '.folderbot/bots.yml'), 'utf8')) as { bots?: { rel?: string }[] })?.bots ?? []) if (b.rel && existsSync(join(vault, b.rel)) && !b.rel.startsWith('4.')) live.set(N(basename(b.rel)), b.rel)
const R = json<{ series: AkRules; folders?: Record<string, string>; join?: Record<string, string> }>(need('rules'))   // folders = 이름이 바뀐 프로젝트 → 지금 폴더 이름 · join = 볼트에 다른 제목으로 이미 있는 일 → 그 제목
const { rows, miss } = mapTasks(json<AkTask[]>(need('tasks')), R.series, { today, now: now.getHours() * 60 + now.getMinutes(), folderOf: (p) => live.get(N(R.folders?.[p] ?? p)) ?? null })
const logF = need('log'), log: Did[] = existsSync(logF) ? json(logF) : [], had = new Set(log.map((d) => d.ak)), write = A.includes('--write'), key = (s: string) => N(s).replace(/[\s\p{P}\p{S}]+/gu, '').toLowerCase()
const save = () => { mkdirSync(dirname(logF), { recursive: true }); writeFileSync(logF, JSON.stringify(log, null, 1)) }
const count: Record<string, number> = {}, note = (k: string) => { count[k] = (count[k] ?? 0) + 1 }, says: string[] = [], bad: string[] = []

const put = (r: Row): Did => {
  const rel = r.folder || inbox, abs = join(vault, rel), l = existsSync(abs) ? readTodo(abs) : [], same = l.filter((t) => key(t.title) === key(R.join?.[r.ak] ?? r.title)), open = same.find((t) => !t.done && !had.has(t.ak ?? '') && !log.some((d) => d.id === t.id))
  if (same.some((t) => t.done)) says.push(`볼트에는 끝난 줄이 있다 · ${rel || '인박스'} · ${r.title}`)
  const links = r.links.map((url) => ({ url, title: url === r.url ? 'Akiflow 원본' : '' }))
  if (open) {   // 같은 일이 이미 있다 — 줄은 그대로 두고 비어 있는 칸만 채운다
    note('이미 있어 합침'); says.push(`합침 · ${rel || '인박스'} · ${r.title}`); const id = open.id ?? newTodoId(), was = { ...open }
    if (write) { todoMeta(abs, open.line, { id, ...(open.proposed ? { proposed: false } : {}), ...(open.sched || open.someday ? {} : { ...(r.sched ? { sched: r.sched } : {}), ...(r.at ? { at: r.at } : {}) }), ...(open.due || !r.due ? {} : { due: r.due }), ...(r.flag ? { flag: true } : {}), ...(r.tags.length ? { tags: [...new Set([...(open.tags ?? []), ...r.tags])] } : {}) }); const t = find(rel, id)!, cur = noteRead(abs, t.note, t.title); noteWrite(abs, t.line, { body: [cur.body, r.body].filter(Boolean).join('\n\n'), links: [...cur.links, ...links.filter((x) => !cur.links.some((y) => y.url === x.url))] }) }
    return { ak: r.ak, rel, id, how: 'join', title: r.title, was }
  }
  note(r.folder ? '봇 폴더에' : '인박스에'); const id = newTodoId()
  if (write) { mkdirSync(abs, { recursive: true }); todoAdd(abs, r.title, r.desc, r.by, '', { id, ...(r.sched ? { sched: r.sched } : {}), ...(r.at ? { at: r.at } : {}), ...(r.due ? { due: r.due } : {}), ...(r.rep ? { rep: r.rep } : {}), ...(r.flag ? { flag: true } : {}), ...(r.someday ? { someday: true } : {}), ...(r.tags.length ? { tags: r.tags } : {}) }); const t = find(rel, id); if (!t) throw new Error(`넣은 줄을 못 찾았다: ${r.title}`); noteWrite(abs, t.line, { body: r.body, links }) }
  return { ak: r.ak, rel, id, how: 'new', title: r.title }
}
/** 되읽어 대조 — 파일에 적힌 것이 옮기려던 것과 같은가 */
const same = (r: Row, d: Did) => {
  const t = find(d.rel, d.id); if (!t) { bad.push(`없음 · ${r.title}`); return }
  const n = noteRead(join(vault, d.rel), t.note, t.title), ck = (k: string, a: unknown, b: unknown) => { if (a !== b) bad.push(`${k} · ${r.title} · 파일 ${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`) }
  if (!n.body.includes(r.body.slice(-200).trim())) bad.push(`내용 · ${r.title}`); for (const u of r.links) if (!n.links.some((x) => x.url === u)) bad.push(`링크 · ${r.title} · ${u}`)
  for (const g of r.tags) if (!t.tags?.includes(g)) bad.push(`태그 · ${r.title} · ${g}`)
  if (d.how === 'join') return
  ck('제목', t.title, r.title); ck('할 날', t.sched, r.sched); ck('시각', t.at, r.at); ck('마감', t.due, r.due); ck('반복', t.rep, r.rep); ck('나중에', !!t.someday, !!r.someday); ck('중요', !!t.flag, !!r.flag); ck('누가', t.by, r.by); if (r.min) ck('소요', new RegExp(`약 ${r.min}분`).test(t.desc), true); ck('태그', (t.tags ?? []).join(), r.tags.join())
}
for (const r of rows) { if (had.has(r.ak)) { note('앞서 옮김'); const d = log.find((x) => x.ak === r.ak)!; if (write) same(r, d); continue } const d = put(r); if (write) { log.push(d); save(); same(r, d) } }
/** Akiflow 번호 ↔ 새 할 일 — 볼트 기록에 남은 Akiflow 링크는 이 표로 찾아간다(기획 §2) */
if (write) { const q = (s: string) => `"${s.replace(/"/g, '""')}"`, url = new Map(rows.map((r) => [r.ak, r.url])); writeFileSync(logF.replace(/\.json$/, '') + '-대응표.csv', '\uFEFF' + ['Akiflow 번호,Akiflow 링크,폴더,새 번호,어떻게,제목', ...log.map((d) => [d.ak, url.get(d.ak) ?? '', d.rel || '(볼트 맨 위)', d.id, d.how === 'join' ? '합침' : '새로', d.title].map(q).join(','))].join('\n') + '\n') }
const c = (f: (r: Row) => unknown) => rows.filter(f).length
console.log(JSON.stringify({ 볼트: vault, 오늘: today, 쓰기: write, 옮길것: rows.length, 나눔: count, 칸: { 시각: c((r) => r.at), 날짜만: c((r) => r.sched && !r.at), 밀림: c((r) => r.sched && r.sched < today && !r.rep), 나중에: c((r) => r.someday), 마감: c((r) => r.due), 반복: c((r) => r.rep), 중요: c((r) => r.flag), 봇: c((r) => r.by === 'bot'), 첫행동: c((r) => /첫 행동/.test(r.desc)) }, 짝없음: miss, 알림: says, ...(write ? { 어긋남: bad } : {}) }, null, 1))
if (!write && opt('show')) for (const r of rows) console.log(`${r.folder || '인박스'} | ${r.by} | ${r.title} | ${r.desc} | ${r.sched ?? ''} ${r.at ?? ''} ${r.due ?? ''} ${r.rep ?? ''}`)
process.exit(bad.length ? 1 : 0)
