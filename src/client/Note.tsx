import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react'
import { useStore } from './store'
import { ApiError, api, token, uploadFile } from './api'
import { Icon } from './FolderBot'
import { errText } from './errText'
import { askJump, takeJump, useJump, type EditorApi } from './jump'
import type { Say } from './Sheets'
import { hm } from '../core/day'
import { ymd } from '../core/due'
import { notePeek, type NoteData } from '../core/note'

/**
 * 하루 노트 (NT · 2026-12-21 Dave «오늘 오른쪽 칸 · 이대로 만들기»)
 * 승인 목업 `PARA/2. Area/제품_FolderBot/03_디자인/2026-12-21_노트-목업/노트.html`
 *
 * - 넓은 창: «오늘» 오른쪽 칸의 첫 탭. 오른쪽 칸이 없으면(폰 · 좁은 창) «지금 할 일» 아래 한 줄 → 가운데 칸 전체.
 * - 적은 글은 **치는 순간 이 기기에 남는다**(`DRAFTS`). 0.8초 뒤 메인으로 보내고, 끊겨 있으면 이어졌을 때 보낸다.
 *   보낼 때는 고치기 시작한 글(`was`)을 함께 보낸다 — 그사이 다른 데서 고친 줄과 합치는 일은 메인이 한다(`host/note.ts`).
 * - 답이 오기 전에 더 쳤으면 «방금 보낸 글» 이 다음 저장의 `was` 가 된다. 친 글을 답으로 덮지 않는다.
 */
const MdEditor = lazy(() => import('./MdEditor'))
interface Draft { text: string; was: string }
type Drafts = Record<string, Draft>
type Seen = Record<string, NoteData>
const DRAFTS = 'fb:note-drafts', SEEN = 'fb:note-seen', SEEN_DAYS = 5
const readObj = <T,>(k: string): Record<string, T> => { try { const r = JSON.parse(localStorage.getItem(k) ?? '{}'); return r && typeof r === 'object' && !Array.isArray(r) ? r : {} } catch { return {} } }
const keep = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* 꽉 찬 저장소 — 메모리에는 있다 */ } }
const move = (day: string, n: number): string => { const [y, m, d] = day.split('-').map(Number); return ymd(new Date(y, m - 1, d + n)) }
export const dayTitle = (day: string) => { const [y, m, d] = day.split('-').map(Number); return `${y !== new Date().getFullYear() ? `${y}년 ` : ''}${m}월 ${d}일 ${'일월화수목금토'[new Date(y, m - 1, d).getDay()]}요일` }

export interface NoteCtl {
  day: string; today: string
  /** 지금 보일 글 — 아직 못 보낸 내 글이 있으면 그것 */
  text: string
  note?: NoteData
  /** 글을 보여도 되나 — 읽는 중이면 false. 끊겨서 못 읽었으면 빈 노트로 연다(보낼 때 메인이 합친다) */
  ready: boolean
  err: '' | 'old' | 'off' | string
  state: 'saved' | 'typing' | 'held'
  /** 못 보낸 까닭이 연결인가 — 아니면 메인이 안 받았다 */
  cut: boolean
  /** 못 보내고 이 기기에 둔 날의 수 */
  waiting: number
  /** 오늘 노트의 첫머리 */
  peek: string
  edit: (day: string, text: string) => void
  commit: (day: string, text: string) => void
  shift: (n: number) => void
  open: (day: string, line?: number, words?: string[]) => void
  tab: 'note' | 'pick'; setTab: (t: 'note' | 'pick') => void
  /** 오른쪽 칸이 없을 때 노트가 가운데 칸을 다 쓰는가 */
  screen: boolean; setScreen: (on: boolean) => void
}
export const noteKey = (day: string) => `note:${day}`

export function useNote(say: Say, on: boolean, today: string, openCopy: (rel: string) => void): NoteCtl {
  const { s } = useStore()
  const [day, setDay] = useState(today)
  const [tab, setTab] = useState<'note' | 'pick'>('note'); const [screen, setScreenS] = useState(false)
  const [notes, setNotesS] = useState<Seen>(() => readObj<NoteData>(SEEN)); const notesRef = useRef(notes)
  const [drafts, setDraftsS] = useState<Drafts>(() => readObj<Draft>(DRAFTS)); const draftsRef = useRef(drafts)
  /** 못 보낸 날 — 앱을 다시 켜면 남아 있던 글은 모두 여기서 시작한다 */
  const [stuck, setStuckS] = useState<string[]>(() => Object.keys(drafts)); const stuckRef = useRef(stuck)
  const [err, setErr] = useState(''); const [cut, setCut] = useState(true)
  const setDraft = (d: string, v: Draft | null) => { const n = { ...draftsRef.current }; if (v) n[d] = v; else delete n[d]; draftsRef.current = n; setDraftsS(n); keep(DRAFTS, n) }
  const setStuck = (d: string, v: boolean) => { if (stuckRef.current.includes(d) === v) return; stuckRef.current = v ? [...stuckRef.current, d] : stuckRef.current.filter((x) => x !== d); setStuckS(stuckRef.current) }
  const put = (r: NoteData) => { const n = { ...notesRef.current, [r.day]: r }; notesRef.current = n; setNotesS(n); keep(SEEN, Object.fromEntries(Object.entries(n).sort(([a], [b]) => (a < b ? 1 : -1)).slice(0, SEEN_DAYS))) }

  /** 저장한 답보다 먼저 떠난 읽기가 늦게 와서 옛 글로 덮지 않게 — 날마다 센다 */
  const gen = useRef<Record<string, number>>({})
  const load = async (d: string) => {
    const g = gen.current[d] = (gen.current[d] ?? 0) + 1
    try { const r = await api<NoteData>(`/note?day=${d}`); if (g === gen.current[d]) { put(r); setErr('') } }
    catch (e) { if (g === gen.current[d]) setErr(!(e instanceof ApiError) ? 'off' : e.status === 404 ? 'old' : errText('노트를 못 읽었어요', e)) }
  }
  useEffect(() => { if (on && s.loaded) void load(day) }, [on, s.loaded, day]) // eslint-disable-line react-hooks/exhaustive-deps
  const wait = useRef<number | undefined>(undefined); const dayRef = useRef(day); dayRef.current = day
  useEffect(() => { if (!on || !s.loaded || !s.todayTick || wait.current) return; wait.current = window.setTimeout(() => { wait.current = undefined; void load(dayRef.current) }, 400) }, [s.todayTick]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { window.clearTimeout(wait.current); wait.current = undefined }, [])

  const busy = useRef(new Set<string>()), again = useRef(new Set<string>())
  const push = async (d: string): Promise<void> => {
    const mine = draftsRef.current[d]; if (!mine) { setStuck(d, false); return }
    if (busy.current.has(d)) { again.current.add(d); return }
    busy.current.add(d)
    try {
      const r = await api<NoteData>('/note', { body: { act: 'save', day: d, text: mine.text, was: mine.was } })
      gen.current[d] = (gen.current[d] ?? 0) + 1; put(r); setErr('')
      const now = draftsRef.current[d]
      setDraft(d, now && now.text !== mine.text ? { text: now.text, was: mine.text } : null); setStuck(d, false)
      if (r.copy) { const rel = r.copy; say('같은 줄을 다른 데서 먼저 고쳐서 내 글을 옆에 따로 두었어요', { label: '열어 보기', run: () => openCopy(rel) }) }
    } catch (e) {
      if (e instanceof ApiError && !stuckRef.current.includes(d)) say(errText('노트를 못 저장했어요', e))
      setCut(!(e instanceof ApiError)); setStuck(d, true)
    } finally { busy.current.delete(d); if (again.current.delete(d)) void push(d) }
  }
  // 이어지면 못 보낸 날부터 보낸다
  useEffect(() => { if (s.online === 'on' && s.loaded) for (const d of stuckRef.current) void push(d) }, [s.online, s.loaded, s.todayTick]) // eslint-disable-line react-hooks/exhaustive-deps
  // 연결이 잠깐 끊긴 것은 앱이 «끊김» 으로 세기 전에 돌아온다 — 그때는 아무 신호가 없으니 스스로 다시 보낸다
  useEffect(() => { if (!stuck.length) return; const t = window.setInterval(() => { for (const d of stuckRef.current) void push(d) }, 10_000); return () => window.clearInterval(t) }, [stuck.length]) // eslint-disable-line react-hooks/exhaustive-deps

  const textOf = (d: string) => draftsRef.current[d]?.text ?? notesRef.current[d]?.text ?? ''
  const edit = (d: string, text: string) => {
    const was = draftsRef.current[d]?.was ?? notesRef.current[d]?.text ?? ''
    const t = /\r\n/.test(was) ? text.replace(/\r?\n/g, '\r\n') : text   // 윈도우에서 만든 노트는 그 줄바꿈을 지킨다
    if (t !== textOf(d)) setDraft(d, { text: t, was })
  }
  const commit = (d: string, text: string) => { edit(d, text); void push(d) }

  // 자정 — 오늘 노트를 보고 있었으면 새 날로 옮긴다. 쓰는 중이면 그대로 둔다(글이 딴 날로 가지 않게)
  const prev = useRef(today)
  useEffect(() => { const p = prev.current; prev.current = today; if (p !== today && day === p && !draftsRef.current[p] && !document.activeElement?.closest('.ntpane')) setDay(today) }, [today]) // eslint-disable-line react-hooks/exhaustive-deps
  // «오늘» 을 떠나면 다음에는 오늘 노트부터
  useEffect(() => { if (!on) { setDay(prev.current); setScreenS(false) } }, [on])
  const cur = drafts[day], note = notes[day]
  return {
    day, today, note, err, cut, tab, setTab, screen,
    text: cur?.text ?? note?.text ?? '', ready: !!cur || !!note || !!err,
    state: !cur ? 'saved' : stuck.includes(day) ? 'held' : 'typing',
    waiting: stuck.length, peek: notePeek(drafts[today]?.text ?? notes[today]?.text ?? ''),
    edit, commit,
    shift: (n) => { const d = move(day, n); if (d <= today) setDay(d) },
    open: (d, line, words) => { setDay(d); setTab('note'); setScreenS(true); if (line) askJump(noteKey(d), line, words ?? []) },
    setScreen: (v) => { setScreenS(v); if (!v) setDay(today) }
  }
}

/** 머리의 상태 한 마디 */
export function NoteState({ n }: { n: NoteCtl }) {
  const { s } = useStore()
  const t = n.state === 'held' ? (s.online === 'on' && !n.cut ? '아직 못 보냈어요' : '이어지면 보내요') : n.state === 'typing' ? '적는 중' : n.note?.text ? '저장됨' : ''
  return <span className={`nt-st ${n.state}`} role="status">{t}</span>
}

const PEEK = 3
export function NotePane({ n, go, say, openDoc, phone }: { n: NoteCtl; go: (botId: string, sid?: string) => void; say: Say; openDoc: (botId: string, rel: string) => void; phone?: boolean }) {
  const { day, today, note } = n
  const ed = useRef<EditorApi | null>(null); const key = noteKey(day); useJump(key, ed)
  const [all, setAll] = useState(false); useEffect(() => setAll(false), [day])
  const dir = note?.rel.includes('/') ? note.rel.slice(0, note.rel.lastIndexOf('/') + 1) : ''
  const raw = (p: string) => (/^(https?:|data:)/.test(p) ? p : `/api/bots/orch/raw?rel=${encodeURIComponent(dir + p.replace(/^\.\//, ''))}&token=${encodeURIComponent(token())}`)
  const files = useCallback(async () => (await api<{ rel: string; dir: boolean }[]>('/bots/orch/files?depth=4').catch(() => [])).filter((x) => !x.dir && /\.md$/i.test(x.rel)).map((x) => x.rel), [])
  const image = async (f: File) => { try { return (await uploadFile('orch', f, undefined, true)).rel } catch (e) { say(errText('사진을 못 올렸어요', e)); return null } }
  const rec = note?.records ?? []
  return <div className="ntpane" data-day={day}>
    <div className="nt-h"><b>{day === today ? '오늘 · ' : day === move(today, -1) ? '어제 · ' : ''}{dayTitle(day)}</b><span className="sp" />
      <button className="ib" onClick={() => n.shift(-1)} title="하루 앞 노트" aria-label="하루 앞 노트"><Icon n="back" size={phone ? 18 : 13} /></button>
      <button className="ib" onClick={() => n.shift(1)} disabled={day >= today} title="하루 뒤 노트" aria-label="하루 뒤 노트"><Icon n="chev" size={phone ? 18 : 13} /></button></div>
    {n.err === 'old' ? <div className="td-none">노트는 메인의 앱이 새 판이어야 보여요. 메인에서 왼쪽 아래 버전을 눌러 주세요.</div>
      : !n.ready ? <div className="skel" style={{ width: '70%', margin: '12px 0' }} />
      : <div className="nt-ed">
        {n.err && n.err !== 'off' ? <div className="td-none">{n.err}</div> : null}
        {!n.text.trim() ? <span className="nt-ph" aria-hidden>{day === today ? '떠오른 것을 적어 두세요' : '이날은 적은 것이 없어요'}</span> : null}
        <Suspense fallback={<div className="skel" style={{ width: '70%', margin: '12px 0' }} />}>
          <MdEditor key={day} value={n.text} bar={phone} onChange={(t) => n.edit(day, t)} onCommit={(t) => n.commit(day, t)} rawUrl={raw} files={files} onPasteImage={image}
            onOpen={(t) => openDoc('orch', t.endsWith('.md') ? t : `${t}.md`)} onReady={(a) => { ed.current = a; takeJump(key, a) }} />
        </Suspense>
      </div>}
    {rec.length ? <div className="nt-rec"><div className="lab">봇이 남긴 기록</div>
      {(all ? rec : rec.slice(0, PEEK)).map((r) => <button key={`${r.botId}${r.at}${r.name}`} className="ln" onClick={() => go(r.botId, r.sid)} title={`${r.folder} · ${r.name}`}><Icon n="doc" size={13} /><span className="el">{r.name}</span>{r.ok ? null : <span className="bad">못 끝냈어요</span>}<span className="f el">{r.folder}</span><time>{hm(new Date(r.at).getHours() * 60 + new Date(r.at).getMinutes())}</time></button>)}
      {rec.length > PEEK ? <button className="td-more" onClick={() => setAll(!all)}>{all ? '접기' : `더 보기 ${rec.length - PEEK}`}</button> : null}</div> : null}
  </div>
}
