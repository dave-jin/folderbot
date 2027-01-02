import { Suspense, lazy, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useStore } from './store'
import { ApiError, api, token } from './api'
import { Icon } from './FolderBot'
import { Float, anchorOf, type Anchor } from './Float'
import { useEsc } from './esc'
import { useSwipeClose } from './swipeClose'
import { useSheet } from './Sheet'
import { errText } from './errText'
import { askExists } from './existsCache'
import { GLOBE, faviconNow, onFavicon } from './favicons'
import { FocusGo } from './Focus'
import { onPreview } from './previews'
import { fileB64 } from './TodoExtras'
import { CAL_TEXT, DayPop, FolderPop, Long, Slots, dayShort, keyOf, lineOf, minText, whenText } from './dayParts'
import { lostDone, lostDrop, lostMove, lostOf, lostPut, revive } from './lostText'
import type { CiteApi, CiteItem } from './mdFormat'
import type { Ctx } from './TaskKit'
import { GiveSplit, SessRow, useGive, useSessOf } from './TaskSess'
import type { EditorApi } from './jump'
import { docName } from '../core/docTodo'
import { INBOX_ID, addDays, hm } from '../core/day'
import { dueText } from '../core/due'
import { ruleText } from '../core/repeat'
import { RepeatPop } from './EventEdit'
import { cleanTag } from '../core/todo'
import { isUrl } from '../core/todoNote'
import { baseSection, namedSections, type TaskDetail, type TaskFile, type TaskPatch, type TaskRow } from '../core/tasks'

/**
 * 할 일 하나의 상세 편집 (TD · 2026-12-26 Dave *«더블 클릭하면 상세 할일 편집이 나오고 거기서 이름, 내용 첨부, 링크 등 모두 수정하고 싶어»*)
 * 승인 시안 `PARA/2. Area/제품_FolderBot/03_디자인/2026-12-26_할일-상세-편집-시안` · 기획 `01_기획/2026-12-26_기획_할일-상세-편집과-섹션.md`
 *
 * - 맥은 누른 줄 옆에 뜨는 창, 폰은 전체 화면이다. 플래너 · 폴더 화면의 시간표 · 폴더의 할 일 칸이 모두 이 창 하나를 쓴다.
 * - 저장 단추가 없다. 글은 멈추거나 칸을 벗어나면 적히고, 속성은 고르는 대로 적힌다. ⌘Z 는 방금 한 일 하나를 무른다(글을 고친 것은 한 번에).
 * - 보내기는 한 줄로 선다(`later`) — 이름을 고치는 중에 날짜를 바꿔도 뒤엣것이 새 이름으로 간다.
 * - 치는 중인 칸은 밖에서 온 글로 덮지 않는다.
 */
const MdEditor = lazy(() => import('./MdEditor'))
export const EDIT_W = 500
/** 창이 바라는 높이 — 아래가 모자라면 그만큼 올라간다 */
const EDIT_H = 620
/** 누른 것 옆에 — 오른쪽이 좁으면 왼쪽, 둘 다 좁으면 가운데 */
const beside = (el: HTMLElement | null): Anchor => {
  const W = window.innerWidth, H = window.innerHeight, mid = Math.max(8, (W - EDIT_W) / 2), low = Math.max(8, H - EDIT_H - 8)
  if (!el) return { x: mid, y: Math.min(96, low) }
  const r = el.getBoundingClientRect()
  return { x: r.right + 8 + EDIT_W <= W - 8 ? r.right + 8 : r.left - 8 - EDIT_W >= 8 ? r.left - 8 - EDIT_W : mid, y: Math.max(8, Math.min(r.top - 56, low)) }
}
/**
 * 이름이 바뀌면 옛 열쇠로 못 찾는다. 봇이나 다른 기기가 고쳤을 수도 있으니 같은 줄에 새로 선 이름을 따라가고,
 * 그래도 없으면 잠깐은 보던 것을 그대로 두었다가 닫는다. `n` 은 연 차례 — 다른 것을 열면 보던 것을 잊는다
 */
export function useKeptTask(todos: TaskRow[] | undefined, key: string, gone: () => void, n = 0): TaskRow | undefined {
  const was = useRef<TaskRow | undefined>(undefined), seen = useRef<{ n: number; todos?: TaskRow[]; keys: Set<string>; before: Set<string> }>({ n, keys: new Set(), before: new Set() })
  const o = seen.current; if (o.n !== n || !key) { was.current = undefined; o.n = n }
  if (o.todos !== todos) { o.todos = todos; o.before = o.keys; o.keys = new Set(todos?.map(keyOf)) }
  const find = (k: string) => todos?.find((t) => keyOf(t) === k), w = was.current
  const hit = !key ? undefined : find(key) ?? (w ? find(keyOf(w)) ?? todos?.find((t) => t.botId === w.botId && t.rel === w.rel && t.line === w.line && !o.before.has(keyOf(t))) : undefined)
  if (hit) was.current = hit
  useEffect(() => { if (!key || hit || !todos) return; const t = window.setTimeout(gone, 900); return () => window.clearTimeout(t) }, [key, !!hit, !todos]) // eslint-disable-line react-hooks/exhaustive-deps
  return hit ?? was.current
}

// ───────── 링크 · 첨부 ─────────
const MAX = 25 * 1024 * 1024
type Who = { botId: string; line: number; title: string; rel?: string; nth?: number }
const readDetail = (w: Who) => api<TaskDetail>(`/todo/detail?botId=${encodeURIComponent(w.botId)}&line=${w.line}&title=${encodeURIComponent(w.title)}${w.rel ? `&rel=${encodeURIComponent(w.rel)}` : ''}`)
/** 페이지 제목 — 3초 안에 못 읽으면 빈 글(주소가 이름이 된다) */
const titleOf = (url: string): Promise<string> => new Promise((ok) => { const t = window.setTimeout(() => ok(''), 3000); onPreview(url, (m) => { window.clearTimeout(t); ok(m && m.title && m.title !== m.host && m.title !== url ? m.title : '') }) })
/** 볼트 안의 파일이면 가리키기만 하고, 바깥 파일이나 그림 데이터는 사본을 둔다 */
async function sendFile(w: Who, f: File): Promise<TaskDetail> {
  const path = (window as unknown as { folderbotDesktop?: { pathOf?: (f: File) => string } }).folderbotDesktop?.pathOf?.(f)
  if (path) try { return await api<TaskDetail>('/todo/attach', { body: { ...w, path } }) } catch (e) { if (!(e instanceof ApiError) || (e.status !== 400 && e.status !== 404)) throw e }
  if (f.size > MAX) throw new ApiError(413, `«${f.name}» 은 너무 커요. 25MB 까지 넣을 수 있어요`)
  return api<TaskDetail>('/todo/attach', { body: { ...w, name: f.name || '그림.png', data: await fileB64(f) } })
}
interface Clip { files: File[]; urls: string[] }
function clipOf(dt: DataTransfer | null): Clip {
  const files = [...(dt?.files ?? [])], words = (dt?.getData('text/plain') ?? '').trim().split(/\s+/).filter(Boolean)
  return { files, urls: !files.length && words.length && words.every(isUrl) ? [...new Set(words)] : [] }
}
const typing = (e: Event) => !!(e.target as HTMLElement | null)?.closest?.('input:not([type=checkbox]), textarea, [contenteditable=true]')
const LINKED = (n: number) => (n > 1 ? `링크 ${n}개를 넣었어요` : '링크를 넣었어요'), FILED = (n: number) => (n > 1 ? `파일 ${n}개를 붙였어요` : '파일을 붙였어요')
/** 줄을 고른 채 ⌘V — 주소면 링크로, 그림이나 파일이면 첨부로. `get` 이 없음을 돌려주면 아무것도 안 한다 */
export function usePasteTo(x: Ctx | null, get: () => TaskRow | undefined): void {
  const cur = useRef({ x, get }); cur.current = { x, get }
  useEffect(() => {
    const on = (e: ClipboardEvent) => {
      if (e.defaultPrevented || typing(e)) return
      const { x, get } = cur.current, t = x ? get() : undefined, clip = clipOf(e.clipboardData); if (!x || !t || (!clip.files.length && !clip.urls.length)) return
      e.preventDefault()
      void (async () => {
        const w = lineOf(t)
        try {
          const was = await readDetail(w)
          if (clip.urls.length) {
            const add = clip.urls.filter((u) => !was.links.some((l) => l.url === u)); if (!add.length) { x.say('이미 있는 링크예요'); return }
            const links = [...was.links, ...(await Promise.all(add.map(async (url) => ({ url, title: await titleOf(url) }))))]
            if (await x.c.act({ act: 'save', ...w, to: { links } })) x.c.did(LINKED(add.length), () => x.c.act({ act: 'save', ...w, to: { links: was.links } }))
          } else {
            x.say('붙이는 중이에요'); for (const f of clip.files) await sendFile(w, f)
            x.c.did(FILED(clip.files.length), () => x.c.act({ act: 'save', ...w, to: { files: was.files.map((f) => f.rel) } }))
          }
        } catch (err) { x.say(err instanceof ApiError ? err.message : errText('못 넣었어요', err)) }
      })()
    }
    window.addEventListener('paste', on); return () => window.removeEventListener('paste', on)
  }, [])
}

// ───────── 작은 부품 ─────────
/** 폴더 기준 경로를 볼트 기준으로 */
const inVault = (base: string, rel: string): string => { const out: string[] = []; for (const s of `${base}/${rel}`.split('/')) { if (s === '..') out.pop(); else if (s && s !== '.') out.push(s) } return out.join('/') }
const rawUrl = (base: string, rel: string) => `/api/bots/orch/raw?rel=${encodeURIComponent(inVault(base, rel))}&token=${encodeURIComponent(token())}`
const hostOf = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, '') } catch { return u } }
const sizeOf = (n?: number) => (n === undefined ? '' : n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))}KB` : `${(n / 1024 / 1024).toFixed(1)}MB`)
const same = (a: string, b: string) => { const f = (s: string) => s.replace(/\s+/g, ' ').replace(/:/g, '：').trim(); return f(a) === f(b) }
function Auto({ value, set, done, ...p }: { value: string; set: (v: string) => void; done: () => void } & Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange' | 'onBlur'>) {
  const el = useRef<HTMLTextAreaElement>(null)
  // ⚠ 창(Float)은 그린 뒤에야 문서에 붙는다 — 처음 잰 높이는 0 이라, 붙거나 너비가 바뀔 때 다시 잰다
  const fit = () => { const e = el.current; if (e) { e.style.height = '0'; e.style.height = `${e.scrollHeight}px` } }
  useLayoutEffect(fit, [value]); useEffect(() => { const e = el.current; if (!e || typeof ResizeObserver === 'undefined') return; let w = -1; const o = new ResizeObserver(() => { if (e.clientWidth !== w) { w = e.clientWidth; fit() } }); o.observe(e); return () => o.disconnect() }, [])
  return <textarea ref={el} rows={1} {...p} value={value} onChange={(e) => set(e.target.value.replace(/\n/g, ' '))} onBlur={done} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.blur() } }} />
}
function Fav({ url }: { url: string }) {
  const [src, set] = useState(() => faviconNow(url) ?? GLOBE)
  useEffect(() => { const now = faviconNow(url); set(now ?? GLOBE); if (now === undefined) onFavicon(url, (d) => { if (d) set(d) }) }, [url])
  return <img className="fv" src={src} alt="" width={16} height={16} />
}
/** 그림 크게 보기 */
function Look({ src, name, close }: { src: string; name: string; close: () => void }) {
  useEsc(close)
  return createPortal(<div className="tkd-look" role="dialog" aria-label={name} onClick={close} onMouseDown={(e) => e.stopPropagation()}><img src={src} alt={name} /></div>, document.body)
}
const dueWord = (k: string, today: string) => (k === today || k === addDays(today, 1) ? dayShort(k, today) : dueText(k).replace(/\(.\)$/, ''))
type PopK = 'day' | 'rep' | 'time' | 'len' | 'due' | 'tag' | 'sec' | 'folder' | 'link' | 'clip' | 'cite' | 'more'
interface Pop { k: PopK; at: Anchor; by: HTMLElement }
type Texts = { name: string; body: string; first: string }
/** 못 보낸 글을 다시 보내는 틈 — 세 번 해 보고, 그 뒤로는 인터넷이 돌아오거나 이 창을 다시 볼 때 */
const AGAIN = [4000, 15_000, 60_000]
/** 지금 보내는 중인 글(열쇠와 칸) — 방금 닫은 창이 보내는 것을 다시 연 창이 «못 저장한 글» 로 알지 않게 */
const flying = new Set<string>()

// ───────── 창 ─────────
export function TaskWindow({ x, t, by, onKey, close, from = '할 일', nav, inline }: { x: Ctx; /** OT · 문서 칸에 서는 꼴 — 떠 있는 창이 아니라 칸이다. 대화는 옆 칸에, 닫기 · 끝냄은 머리 막대에 있다 */ inline?: boolean; /** PT · 폰 — 보던 목록에서 몇 번째인가. 위아래 화살표로 앞뒤 일을 본다 */ nav?: { at: number; n: number; go: (by: 1 | -1) => void }; /** PT · 폰 — 어느 화면 위에 떴나. «‹» 옆에 적힌다 */ from?: string; t: TaskRow; by: HTMLElement | null; /** 이름이나 폴더가 바뀌면 새 열쇠 */ onKey: (k: string) => void; close: () => void }) {
  const { c, d, say, phone } = x, { s } = useStore(), inbox = t.botId === INBOX_ID, bid = inbox ? 'orch' : t.botId
  const [at] = useState(() => beside(by)), [v, setV] = useState<TaskDetail | null>(null), [name, setName] = useState(t.title), [first, setFirst] = useState(t.first), [body, setBodyS] = useState('')
  const [pop, setPop] = useState<Pop | null>(null), [past, setPast] = useState(false), [wide, setWide] = useState(false), [ask, setAsk] = useState(false), [look, setLook] = useState<TaskFile | null>(null), [over, setOver] = useState(false), [busy, setBusy] = useState(0)
  const box = useRef<HTMLDivElement>(null), pic = useRef<HTMLInputElement>(null), file = useRef<HTMLInputElement>(null), ed = useRef<EditorApi | null>(null), edBox = useRef<HTMLDivElement>(null)
  useEsc(close, !!phone && !inline); const edge = useSwipeClose(close, !!phone && !inline), see = useGive(), sess = useSessOf(t)

  // ── 보내기 한 줄 ──
  const who = useRef<Who>(lineOf(t)), row = useRef(t); row.current = t
  const q = useRef<Promise<unknown>>(Promise.resolve()), waiting = useRef(0), gen = useRef(0), now = useRef<TaskDetail | null>(null)
  /** 마지막에 저장된 글 · 되돌릴 글 · 그 뒤로 고친 칸 · 치는 중인 칸 */
  const saved = useRef<Texts | null>(null), base = useRef<Texts | null>(null), mine = useRef(new Set<keyof Texts>()), dirty = useRef(new Set<keyof Texts>())
  const draft = useRef<Texts>({ name, body, first }); draft.current = { name, body: draft.current.body, first }
  /** 보내는 중인 글 · 창이 닫혔나 · 다시 보낸 횟수 */
  const out = useRef<Partial<Texts>>({}), dead = useRef(false), tries = useRef(0), again = useRef<number | undefined>(undefined), start = useRef({ name: t.title, first: t.first, body: '' })
  const setBody = (b: string) => { draft.current.body = b; setBodyS(b) }
  const later = <T,>(f: () => Promise<T>): Promise<T> => { waiting.current++; const p = q.current.then(f, f); q.current = p.catch(() => {}).finally(() => { waiting.current-- }); return p }
  const take = (r: TaskDetail) => {
    now.current = r; setV(r); const n: Texts = { name: r.title, body: r.body, first: r.first }
    saved.current = n; const b = base.current ?? n; base.current = { name: mine.current.has('name') ? b.name : n.name, body: mine.current.has('body') ? b.body : n.body, first: mine.current.has('first') ? b.first : n.first }
    if (!dirty.current.has('name') && !same(draft.current.name, n.name)) setName(n.name)
    if (!dirty.current.has('first') && !same(draft.current.first, n.first)) setFirst(n.first)
    if (!dirty.current.has('body') && draft.current.body.trim() !== n.body.trim()) setBody(n.body)
    if (read1.current) return
    // 처음 읽었다 — 그 전에 고친 것은 이제 보내고, 지난번에 못 저장한 글이 있으면 되살린다
    read1.current = true; const key = keyOf(who.current), left = lostOf(key); let back = false
    for (const k of ['name', 'first', 'body'] as const) {
      if (dirty.current.has(k)) { void text(k, draft.current[k]); continue }
      if (!left[k] || flying.has(`${key}|${k}`)) continue
      const val = revive(k, left[k], n[k]); if (val === null) { lostDrop(key, k); continue }
      dirty.current.add(k); if (k === 'name') setName(val); else if (k === 'first') setFirst(val); else setBody(val)
      back = true; void text(k, val)
    }
    if (back) say('저장하지 못했던 글을 되살렸어요')
  }
  const read1 = useRef(false)
  const load = () => later(async () => {
    const n = ++gen.current
    try { const r = await readDetail(who.current); if (n === gen.current) take(r) }
    catch (e) { if (!now.current && !(e instanceof ApiError && e.status === 409)) say(e instanceof ApiError ? e.message : errText('할 일을 못 읽었어요', e)) }
  })
  useEffect(() => { if (t.title === who.current.title || !waiting.current) who.current = lineOf(t); void load() }, [t, s.filesTick[bid]]) // eslint-disable-line react-hooks/exhaustive-deps
  /** 다른 일을 했다 — 이 뒤의 ⌘Z 는 그 일을 무르고, 글은 여기서부터 다시 센다 */
  const settle = () => { base.current = saved.current; mine.current.clear() }
  /** 고친 칸만 보낸다 */
  const put = (to: TaskPatch, quiet?: boolean) => later(async () => {
    gen.current++; const r = await c.act({ act: 'save', ...who.current, to }, quiet); if (!r) return false
    const title = r.key ?? who.current.title; if (saved.current) saved.current = { ...saved.current, ...(to.name !== undefined ? { name: title } : {}), ...(to.body !== undefined ? { body: to.body } : {}), ...(to.first !== undefined ? { first: to.first } : {}) }
    if (title !== who.current.title) moved({ ...who.current, title })
    return true
  })
  /** 이름이나 폴더가 바뀌었다 — 제목이 같은 것이 앞에 있으면 몇 번째인지 센다. 닫힌 창은 화면을 건드리지 않는다 */
  const moved = (w: Who) => {
    const old = keyOf(who.current), nth = c.d!.todos.filter((o) => o.botId === w.botId && o.rel === w.rel && o.title === w.title && (w.botId === who.current.botId ? o.line < w.line : !o.done)).length
    who.current = { ...w, nth: nth || undefined }; const k = keyOf(who.current); lostMove(old, k); if (!dead.current) { c.setSel(k); onKey(k) }
  }
  const text = async (k: keyof Texts, val: string, quiet?: boolean): Promise<void> => {
    const was = saved.current?.[k] ?? start.current[k], key = keyOf(who.current), eq = (o: string) => (k === 'body' ? val.trim() === o.trim() : same(val, o))
    if (!saved.current) { if (!eq(was)) lostPut(key, k, val, was); return }   // 아직 다 못 읽었다 — 읽고 나서 보낸다
    if (out.current[k] === val) return
    if (out.current[k] === undefined && eq(was)) { dirty.current.delete(k); lostDrop(key, k); return }
    if (k === 'name' && !val.trim()) { dirty.current.delete(k); lostDrop(key, k); setName(saved.current.name); return }
    mine.current.add(k); out.current[k] = val; lostPut(key, k, val, was); const fly = `${key}|${k}`; flying.add(fly)
    const ok = await put({ [k]: val }, quiet); flying.delete(fly); if (out.current[k] === val) delete out.current[k]
    // 못 보낸 글은 «치는 중» 으로 남겨 두고 다시 보낸다 — 밖에서 온 글이 덮지 못하고, 닫아도 이 기기에 남아 있다
    if (!ok) { dirty.current.add(k); if (tries.current < AGAIN.length) { window.clearTimeout(again.current); again.current = window.setTimeout(() => resend.current(), AGAIN[tries.current++]) } return }
    tries.current = 0; lostDone(keyOf(who.current), k, val); if (draft.current[k] === val || eq(draft.current[k])) dirty.current.delete(k)
    const b = base.current!, keys = [...mine.current]; c.did('', () => put(Object.fromEntries(keys.map((f) => [f, b[f]]))).then(load)); void load()
  }
  /** 못 보낸 글 다시 보내기 — 닫힌 창은 이 기기에 적어 둔 것만(그사이 다시 연 창이 저장했으면 남아 있지 않다) */
  const resend = useRef(() => {}); resend.current = () => {
    const left = lostOf(keyOf(who.current))
    for (const k of ['name', 'first', 'body'] as const) if (out.current[k] === undefined && left[k] && dirty.current.has(k) && (!dead.current || left[k].v === draft.current[k])) void text(k, draft.current[k], true)
  }
  useEffect(() => {
    const on = () => { if (document.visibilityState === 'visible') resend.current() }, hide = () => { for (const k of dirty.current) lostPut(keyOf(who.current), k, draft.current[k], saved.current?.[k] ?? start.current[k]) }
    window.addEventListener('online', on); window.addEventListener('focus', on); window.addEventListener('pagehide', hide)
    return () => { window.removeEventListener('online', on); window.removeEventListener('focus', on); window.removeEventListener('pagehide', hide) }
  }, [])
  const prop = async (to: TaskPatch, back: TaskPatch, msg: string) => { if (await put(to)) { settle(); c.did(msg, () => put(back).then(load)); void load(); return true } return false }
  /** 날짜 · 폴더 · 섹션 · 끝냄 · 지우기 — 줄째로 옮기는 일 */
  const move = (f: (t: TaskRow) => Promise<boolean>) => later(async () => { const r = await f({ ...row.current, ...who.current }); if (r) settle(); return r })

  // 글 — 멈추면 저장하고, 닫으면서도 적던 글을 잃지 않는다
  const flush = () => Promise.all([...dirty.current].map((k) => text(k, draft.current[k])))
  const last = useRef(() => {}); last.current = () => void flush()
  useEffect(() => { if (!dirty.current.has('name') && !dirty.current.has('first')) return; const h = window.setTimeout(() => last.current(), 1200); return () => window.clearTimeout(h) }, [name, first])
  useEffect(() => { dead.current = false; return () => { dead.current = true; last.current() } }, [])

  // ── 링크 · 첨부 ──
  const addUrls = async (urls: string[]) => {
    const have = now.current?.links ?? [], add = urls.filter((u) => !have.some((l) => l.url === u)); if (!add.length) { if (urls.length) say('이미 있는 링크예요'); return }
    setV((o) => (o ? { ...o, links: [...o.links, ...add.map((url) => ({ url, title: '' }))] } : o)); setBusy((n) => n + 1)
    const got = await Promise.all(add.map(async (url) => ({ url, title: await titleOf(url) }))), was = now.current?.links ?? have; setBusy((n) => n - 1)
    if (!(await prop({ links: [...was, ...got] }, { links: was }, LINKED(got.length)))) void load()
  }
  const addFiles = async (l: File[]) => {
    if (!l.length) return; const was = (now.current?.files ?? []).map((f) => f.rel); setBusy((n) => n + 1); let n = 0
    for (const f of l) await later(async () => { gen.current++; try { take(await sendFile(who.current, f)); n++ } catch (e) { say(e instanceof ApiError ? e.message : errText('못 붙였어요', e)) } })
    setBusy((n) => n - 1); if (n) { settle(); c.did(FILED(n), () => put({ files: was }).then(load)) }
  }
  const cite = async (path: string) => { const was = (now.current?.files ?? []).map((f) => f.rel); await later(async () => { gen.current++; try { take(await api<TaskDetail>('/todo/attach', { body: { ...who.current, path } })); settle(); c.did('문서를 가리켜 두었어요', () => put({ files: was }).then(load)) } catch (e) { say(e instanceof ApiError ? e.message : errText('못 붙였어요', e)) } }) }
  const got = (k: Clip) => { if (k.files.length) void addFiles(k.files); else if (k.urls.length) void addUrls(k.urls) }
  const gotRef = useRef(got); gotRef.current = got
  useEffect(() => {
    const on = (e: ClipboardEvent) => { if (e.defaultPrevented) return; const k = clipOf(e.clipboardData), own = !!box.current?.contains(e.target as Node); if (typing(e) && !(own && k.files.length)) return; if (!k.files.length && !k.urls.length) return; e.preventDefault(); gotRef.current(k) }
    window.addEventListener('paste', on); return () => window.removeEventListener('paste', on)
  }, [])
  /** 폰의 «복사한 것 붙여넣기» — ⚠ 누른 그 자리에서 읽는다(사이에 기다리면 iOS 가 거절한다) */
  const pasteNow = () => {
    setPop(null); const cb = navigator.clipboard; if (!cb || !('read' in cb)) { say('여기서는 복사한 것을 못 읽어요. 파일 고르기로 넣어 주세요'); return }
    cb.read().then(async (l) => {
      for (const it of l) {
        const img = it.types.find((k) => k.startsWith('image/')); if (img) { got({ files: [new File([await it.getType(img)], `그림.${(img.split('/')[1] ?? 'png').replace('jpeg', 'jpg')}`, { type: img })], urls: [] }); return }
        if (it.types.includes('text/plain')) { const w = (await (await it.getType('text/plain')).text()).trim().split(/\s+/).filter(Boolean); if (w.length && w.every(isUrl)) { got({ files: [], urls: w }); return } }
      }
      say('복사해 둔 링크나 그림이 없어요')
    }).catch(() => say('복사한 것을 못 읽었어요. 붙여넣기를 허락해 주세요'))
  }

  // ── 내용 편집기 ──
  const citeApi = useMemo<CiteApi>(() => ({
    find: (w) => api<CiteItem[]>(`/bots/${bid}/cite?q=${encodeURIComponent(w)}`),
    make: async (n) => { try { const r = await api<{ rel: string; write?: string }>(`/bots/${bid}/new`, { body: { dir: '', name: `${n.replace(/\.md$/i, '')}.md`, cite: true } }); say(`「${n}」 문서를 만들었어요`); return r.write ?? n } catch (e) { say(errText('문서를 못 만들었어요', e)); return null } }
  }), [bid]) // eslint-disable-line react-hooks/exhaustive-deps
  const openCite = async (target: string) => { try { const hit = (await askExists(bid, [target]))[target]; if (hit && !hit.dir) x.openAt?.(bid, hit.rel); else say('그 문서를 찾지 못했어요') } catch (e) { say(errText('문서를 못 열었어요', e)) } }
  const openFile = (f: TaskFile) => { if (f.gone) { say('파일이 없어졌어요'); return } if (f.image || /\.(png|jpe?g|gif|webp|heic|heif|svg)$/i.test(f.name)) setLook(f); else x.openAt?.(bid, inbox ? inVault(v!.base, f.rel) : f.rel) }

  // ── 고르기 ──
  const open = (k: PopK, right?: boolean) => (e: React.MouseEvent<HTMLElement>) => { const b = e.currentTarget; setPop((o) => (o?.k === k ? null : { k, at: anchorOf(b, { right }), by: b })) }
  const shut = () => setPop(null), done = !!t.done, today = d.day, on = t.sched && t.sched >= today ? t.sched : today
  const leave = (p: Promise<boolean>) => void p.then((r) => { if (r) close() })
  const chip = (k: PopK, icon: Parameters<typeof Icon>[0]['n'], label: ReactNode, set: boolean, title: string, tone = '') => <button key={k} className={`tkd-c ${set ? '' : 'no'} ${tone}`} data-k={k} title={title} aria-label={set ? undefined : title} aria-expanded={pop?.k === k} onClick={open(k)}><Icon n={icon} size={phone ? 14 : 12} />{label ? <span className="el">{label}</span> : null}</button>
  const late = !done && !!t.due && t.due < today, tags = v?.tags ?? t.tags ?? []
  const sec = v && v.section !== baseSection(v.sections) ? v.section : ''
  const when = done ? null : <>
    {chip('day', 'cal', t.sched ? (t.sched < today ? dueText(t.sched) : whenText(t.sched, undefined, today)) : t.someday ? '언젠가' : '할 날', !!t.sched || !!t.someday, '할 날', t.sched && t.sched < today ? 'late' : '')}
    {chip('time', 'clock', t.sched && t.at !== undefined ? hm(t.at) : '시각', !!t.sched && t.at !== undefined, '시각')}
    {chip('len', 'sand', v && v.min !== null ? minText(v.min) : '걸리는 시간', !!v && v.min !== null, '걸리는 시간')}
    {t.rel ? null : chip('rep', 'loop', t.rep ? ruleText(t.rep, true) : '반복', !!t.rep, '반복')}
    {chip('due', 'flag', t.due ? `마감 ${dueWord(t.due, today)}` : '마감', !!t.due, t.due ? `${dueText(t.due)} 마감` : '마감', late ? 'late' : '')}
  </>
  const place = t.rel ? <button className="tkd-c" data-godoc onClick={() => x.openDoc(t)} title={t.rel}><Icon n="doc" size={12} /><span className="el">{docName(t.rel)}</span></button> : <>
    {chip('folder', inbox ? 'inbox' : 'folder', inbox ? '프로젝트 없음' : t.folder, true, '프로젝트 옮기기')}{chip('sec', 'sort', sec || '섹션', !!sec, '섹션')}</>
  const star = () => void prop({ flag: !v!.flag }, { flag: v!.flag }, v!.flag ? '중요 표시를 뺐어요' : '중요 표시를 했어요')
  const flag = <button className={`ib tkd-i ${v?.flag ? 'imp' : ''}`} aria-pressed={!!v?.flag} title={v?.flag ? '중요 표시 빼기' : '중요 표시'} aria-label="중요" disabled={!v} onClick={star}><Icon n="imp" size={15} /></button>
  const more = <button className="ib tkd-i" title="더 보기" aria-label="더 보기" aria-expanded={pop?.k === 'more'} onClick={open('more', true)}><Icon n="more" size={phone ? 18 : 14} /></button>
  const adds = <><button className="ib tkd-i" title="링크 넣기" aria-label="링크 넣기" onClick={open('link')}><Icon n="link" size={15} /></button><button className="ib tkd-i" title="파일 붙이기" aria-label="파일 붙이기" onClick={open('clip')}><Icon n="att" size={15} /></button></>
  /** 적던 글까지 저장한 뒤에 넘긴다 — 봇이 옛 글을 읽지 않게 */
  const ready = async () => { await flush(); while (waiting.current) await q.current; if (dirty.current.size) { say('적은 글이 아직 저장되지 않았어요. 잠시 뒤에 다시 넘겨 주세요'); return null } return { ...row.current, ...who.current } }
  const give = done || inline ? null : <GiveSplit t={t} to={t.folder} phone={phone} ready={ready} close={close} />
  /** 폰의 ⋯ — 단추 하나에 다 못 싣는 다른 길 */
  const hand = (f: (w: TaskRow) => void) => { shut(); void ready().then((w) => { if (w) f(w as TaskRow) }) }

  const pops = !pop ? null : pop.k === 'day' ? <DayPop at={pop.at} day={today} cur={t.sched} title="언제 할까요?" none={t.sched || t.someday ? phone ? '날짜 빼기' : '날짜 없이' : false} someday={t.someday ? undefined : () => { shut(); void move(x.someday) }} onClose={shut} onPick={(k) => { shut(); void move((w) => x.toDay(w, k)) }} />
    : pop.k === 'rep' ? <RepeatPop at={pop.at} phone={phone} day={t.sched && t.sched >= today ? t.sched : today} rule={t.rep} onClose={shut} onPick={(rule) => { shut(); if (rule === (t.rep ?? null)) return; void move((w) => x.repeat(w, rule)) }} />
    : pop.k === 'due' ? <DayPop at={pop.at} day={today} cur={t.due} title="언제까지 해야 하나요?" past none={t.due ? '마감 빼기' : false} onClose={shut} onPick={(k) => { shut(); void prop({ due: k }, { due: t.due ?? null }, k ? `마감을 ${dueText(k)}로 적었어요` : '마감을 뺐어요') }} />
    : pop.k === 'time' ? <Float at={pop.at} onClose={shut} className="menu td-pop" width={268} sheet="몇 시에 할까요?"><Slots a={x.acts(on)} t={t} after={shut} /></Float>
    : pop.k === 'len' ? <Float at={pop.at} onClose={shut} className="menu tkd-len" width={200} sheet="얼마나 걸릴까요?">{phone ? <div className="q">{[15, 30, 45, 60, 90, 120].map((n) => <button key={n} className={`c ${v?.min === n ? 'on' : ''}`} onClick={() => { shut(); void prop({ min: n }, { min: v?.min ?? null }, '') }}>{minText(n)}</button>)}</div> : null}<div className="td-slot"><Long min={v?.min ?? t.min} onLen={(n) => void prop({ min: n }, { min: v?.min ?? null }, '')} /></div>{v && v.min !== null ? <button onClick={() => { shut(); void prop({ min: null }, { min: v.min }, '걸리는 시간을 뺐어요') }}>시간 빼기</button> : null}</Float>
    : pop.k === 'folder' ? <FolderPop at={pop.at} inbox={!inbox} onClose={shut} onPick={(id) => { shut(); void move(async (w) => { const r = await x.assign(w, id); if (r) moved({ botId: id, line: w.line, title: w.title }); return r }) }} />
    : pop.k === 'sec' ? <SecPop at={pop.at} v={v} onClose={shut} onPick={(n, make) => { shut(); void move((w) => x.toSection(w, n, make)) }} />
    : pop.k === 'tag' ? <TagPop at={pop.at} have={tags} all={d.todos.flatMap((w) => w.tags ?? [])} onClose={shut} onSet={(l) => void prop({ tags: l }, { tags }, '')} />
    : pop.k === 'link' ? <LinkPop at={pop.at} phone={phone} onClose={shut} onPaste={pasteNow} onAdd={(u) => { shut(); void addUrls([u]) }} />
    : pop.k === 'cite' ? <CitePop at={pop.at} bid={bid} onClose={shut} onPick={(p) => { shut(); void cite(p) }} />
    : pop.k === 'clip' ? <Float at={pop.at} onClose={shut} className="menu tkd-m" width={220} sheet="무엇을 넣을까요?">{phone ? <button onClick={pasteNow}><Icon n="copy" size={14} />복사한 것 붙여넣기</button> : null}{phone ? <button onClick={() => { shut(); pic.current?.click() }}><Icon n="pic" size={14} />사진 고르기</button> : null}<button onClick={() => { shut(); file.current?.click() }}><Icon n="att" size={14} />파일 고르기</button><button onClick={() => setPop({ ...pop, k: 'cite' })}><Icon n="doc" size={14} />볼트 문서 가리키기</button>{phone ? <button onClick={() => setPop({ ...pop, k: 'link' })}><Icon n="link" size={14} />링크 넣기</button> : <div className="h">그림이나 파일은 ⌘V 나 끌어 놓기로도 들어가요</div>}</Float>
    : <Float at={pop.at} onClose={shut} className="menu tkd-m" width={210} sheet="이 할 일">
      {phone && v ? <button data-star onClick={() => { shut(); star() }}><Icon n="imp" size={14} />{v.flag ? '중요 표시 빼기' : '중요 표시'}</button> : null}
      {phone && !done ? <button data-some onClick={() => { shut(); void move(t.someday ? (w) => x.toDay(w, null) : x.someday) }}><Icon n="archive" size={14} />{t.someday ? '할 일로' : '언젠가로'}</button> : null}
      {phone && see && !done && !inbox && !inline ? <button onClick={() => hand((w) => { see.cont(w); close() })}><Icon n="chat" size={14} />하던 대화에 이어서 넘기기</button> : null}
      {phone && see && !done && !inbox && !inline ? <button data-give-loose onClick={() => hand((w) => see.give(w, null, { to: see.orchId, after: close }))}><Icon n="sub" size={14} />프로젝트 없이 대화하기</button> : null}
      {done || t.rel || inbox || v?.prompt || ask ? null : <button onClick={() => { shut(); setAsk(true) }}><Icon n="chat" size={14} />봇에게 맡길 글 쓰기</button>}
      {t.calUrl ? <a href={t.calUrl} target="_blank" rel="noreferrer" onClick={shut}><Icon n="cal" size={14} />구글 캘린더에서 열기</a> : null}
      {t.rel || inbox ? null : <button onClick={() => { shut(); x.openAt?.(bid, 'todo.md') }}><Icon n="doc" size={14} />todo.md 에서 보기</button>}
      <button className="warn" onClick={() => { shut(); leave(move(x.remove)) }}><Icon n="trash" size={14} />지우기</button>
    </Float>

  const title = <div className="tkd-n"><label className="hit"><input type="checkbox" className="chk" checked={done} onChange={() => { void flush(); const p = move(x.done); if (!done) leave(p) }} aria-label={`«${t.title}» 끝냄`} /></label><Auto className="nm" value={name} set={(n) => { dirty.current.add('name'); setName(n) }} done={() => void text('name', draft.current.name)} aria-label="할 일 이름" /></div>
  const act1 = done && !v?.first ? null : <label className="tkd-1"><span>첫 행동</span><Auto value={first} set={(n) => { dirty.current.add('first'); setFirst(n) }} done={() => void text('first', draft.current.first)} placeholder="시작할 때 5초 안에 할 것" aria-label="첫 행동" /></label>
  const inner = <>
    {phone || done ? act1 : <div className="tkd-1r">{act1}<FocusGo cls="btn" text start={() => hand((w) => { x.acts(today).start(w); close() })} /></div>}
    {t.cal && t.cal !== 'ok' && !done ? <div className="tkd-cal">구글 캘린더 · {CAL_TEXT[t.cal]}{t.cal === 'late' || t.cal === 'auth' ? <button className="btn ghost sm" onClick={() => void c.act({ act: 'cal-retry' })}>{t.cal === 'late' ? '다시 넣기' : '다시 잇기'}</button> : null}{t.cal === 'apart' ? <span className="why">참석자나 반복이 있는 일정이라 구글 쪽은 그대로 뒀어요. 구글의 시각은 시간표에 따로 보여요.</span> : null}</div> : null}
    {phone ? <h4 className="tkd-lb">내용</h4> : null}
    <div className="tkd-ed" ref={edBox} onClick={(e) => { if (e.target === e.currentTarget) edBox.current?.querySelector<HTMLElement>('[contenteditable]')?.focus() }}>{v ? <Suspense fallback={null}><MdEditor value={body} bar={phone} hint={phone ? '여기에 적으세요' : '내용'} onChange={(b) => { dirty.current.add('body'); setBody(b) }} onCommit={(b) => void text('body', b)} onOpen={(k) => void openCite(k)} cite={citeApi} rawUrl={(p) => (/^(https?:|data:)/.test(p) ? p : rawUrl(v.base, p))} onFiles={(l) => void addFiles(l)} onReady={(a) => { ed.current = a }} /></Suspense> : null}</div>
    {v?.past.length ? <div className="tkd-past"><button className="tkd-f1" onClick={() => setPast(!past)} aria-expanded={past}><Icon n={past ? 'chevd' : 'chev'} size={10} />지난 경위 {v.past.length}개</button>{past ? <ol>{v.past.map((p, i) => <li key={i}><time>{p.when.split(' ').map((w) => <span key={w}>{w}</span>)}</time><p>{p.text}</p></li>)}</ol> : null}</div> : null}
    {v && !t.rel && !inbox && (v.prompt || ask) ? <Prompt key={bid} bid={bid} who={who} text={v.prompt} say={say} load={load} auto={ask} /> : null}
    {v?.links.length ? <section className="tkd-s"><h4>링크</h4>{v.links.map((l) => <div key={l.url} className="tkd-l"><a href={l.url} target="_blank" rel="noreferrer" title={l.url}><Fav url={l.url} /><span className="n el">{l.title || hostOf(l.url)}</span><span className="h el">{l.title ? hostOf(l.url) : l.url.replace(/^https?:\/\/(www\.)?/, '')}</span></a><button className="ib" title="링크 빼기" aria-label={`«${l.title || hostOf(l.url)}» 링크 빼기`} onClick={() => void prop({ links: v.links.filter((k) => k !== l) }, { links: v.links }, '링크를 뺐어요')}><Icon n="x" size={12} /></button></div>)}</section> : null}
    {v?.files.length ? <section className="tkd-s"><h4>첨부</h4><div className="tkd-fs">{v.files.map((f) => <div key={f.rel} className={`tkd-a ${f.image && !f.gone ? 'im' : ''} ${f.gone ? 'gone' : ''}`}><button className="o" onClick={() => openFile(f)} title={f.rel}>{f.image && !f.gone ? <img src={rawUrl(v.base, f.rel)} alt={f.name} loading="lazy" /> : <><Icon n={f.dir ? 'folder' : 'doc'} size={16} /><span className="b"><span className="n el">{f.name}</span><span className="h el">{f.gone ? '파일이 없어졌어요' : f.own ? sizeOf(f.size) : '볼트 문서'}</span></span></>}</button><button className="ib rm" title={f.own ? '첨부 빼기' : '가리키기 그만하기'} aria-label={`«${f.name}» 빼기`} onClick={() => void prop({ files: v.files.filter((k) => k !== f).map((k) => k.rel) }, { files: v.files.map((k) => k.rel) }, '첨부를 뺐어요')}><Icon n="x" size={12} /></button></div>)}</div></section> : null}
    {sess.length && !inline ? <section className="tkd-s tkd-ses"><h4>이 할 일의 대화 {sess.length}</h4>{sess.map((w) => <SessRow key={w.id} x={w} bot={s.bots.find((k) => k.id === w.botId)} phone={phone} pick={() => { close(); see?.see(w, keyOf(t)) }} />)}</section> : null}
    {busy ? <div className="tkd-busy" role="status"><span className="spin" />넣는 중이에요</div> : null}
  </>
  const drop = {
    onDragOver: (e: React.DragEvent) => { if ([...e.dataTransfer.types].some((k) => k === 'Files' || k === 'text/uri-list')) { e.preventDefault(); setOver(true) } },
    onDragLeave: (e: React.DragEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false) },
    onDrop: (e: React.DragEvent) => { setOver(false); if (e.defaultPrevented) return; const k = clipOf(e.dataTransfer); if (k.files.length || k.urls.length) { e.preventDefault(); got(k) } }
  }
  const tagChip = chip('tag', 'tag', tags.length ? tags.join(' · ') : phone ? '태그' : '', tags.length > 0, '태그')
  // PT · 폰 — 자주 정하는 넷은 칸으로, 나머지는 정해진 것만 보이다가 펴면 다 선다
  const cell = (k: PopK, label: string, val: string, tone = '') => <button key={k} className="pt-ce" data-k={k} aria-expanded={pop?.k === k} onClick={open(k)}><small>{label}</small><span className={`el ${val ? tone : 'no'}`}>{val || '정하기'}</span></button>
  const cells = <div className="pt-gr">{done ? null : <>
    {cell('day', '할 날', t.sched ? (t.sched < today ? dueText(t.sched) : whenText(t.sched, undefined, today)) : t.someday ? '언젠가' : '', t.sched && t.sched < today ? 'hot' : '')}
    {cell('due', '마감', t.due ? dueWord(t.due, today) : '', late ? 'hot' : '')}
    {cell('len', '걸리는 시간', v && v.min !== null ? minText(v.min) : '')}</>}
    {t.rel ? <button className="pt-ce" data-godoc onClick={() => x.openDoc(t)}><small>적힌 문서</small><span className="el">{docName(t.rel)}</span></button> : cell('folder', '프로젝트', inbox ? '프로젝트 없음' : t.folder)}
    {done ? <div className="pt-ce"><small>끝낸 날</small><span className="el">{t.doneAt ? dueText(t.doneAt) : '모름'}</span></div> : null}</div>
  const timed = !!t.sched && t.at !== undefined, extra = ([['time', timed, !done], ['rep', !!t.rep, !done && !t.rel], ['sec', !!sec, !t.rel], ['tag', tags.length > 0, true]] as const).filter(([, , can]) => can), rest = extra.filter(([, set]) => !set)
  const chipOf: Record<string, ReactNode> = { time: chip('time', 'clock', timed ? hm(t.at!) : '시각', timed, '시각'), rep: chip('rep', 'loop', t.rep ? ruleText(t.rep, true) : '반복', !!t.rep, '반복'), sec: chip('sec', 'sort', sec || '섹션', !!sec, '섹션'), tag: tagChip }
  const more4 = <>{v?.flag || extra.some(([, set]) => set) || wide ? <div className="tkd-cs">{v?.flag ? <button className="tkd-c imp" onClick={star} aria-label="중요 표시 빼기"><Icon n="imp" size={14} />중요</button> : null}{extra.filter(([, set]) => set || wide).map(([k]) => chipOf[k])}</div> : null}
    {rest.length && !wide ? <button className="pt-mo" onClick={() => setWide(true)}>{rest.map(([k]) => ({ time: '시각', rep: '반복', sec: '섹션', tag: '태그' })[k]).join(', ')}도 정하기</button> : null}</>
  const win = <div ref={box} {...edge} className={`tkd ${inline ? 'inl' : ''} ${phone ? inline ? 'ph' : 'ph ph-layer' : ''} ${over ? 'over' : ''} ${done ? 'fin' : ''}`} role={inline ? 'region' : 'dialog'} aria-label={inline ? '할 일 내용' : '할 일 고치기'} style={phone || inline ? undefined : { maxHeight: window.innerHeight - at.y - 10 }} {...drop}
    onMouseDownCapture={(e) => { if (pop && box.current?.contains(e.target as Node) && !pop.by.contains(e.target as Node)) setPop(null) }}>
    {phone && inline ? <><div className="tkd-b">{title}{cells}{more4}<div className="tkd-in">{inner}</div></div>
      <div className="tkd-ft"><button className="btn pl-plus" aria-label="사진 · 파일 · 링크 넣기" onClick={open('clip')}><Icon n="plus" size={20} /></button><span className="sp" />{more}</div></>
      : phone ? <><div className="tkd-h"><button className="tk-back" onClick={close}><Icon n="back" size={18} /><span className="el">{from}</span></button><span className="sp" />{nav ? <span className="pt-nv"><button className="ib tkd-i up" disabled={nav.at <= 0} onClick={() => nav.go(-1)} aria-label="앞의 할 일"><Icon n="chevd" size={16} /></button><span aria-label={`${nav.n}개 가운데 ${nav.at + 1}번째`}>{nav.at + 1} / {nav.n}</span><button className="ib tkd-i" disabled={nav.at >= nav.n - 1} onClick={() => nav.go(1)} aria-label="다음 할 일"><Icon n="chevd" size={16} /></button></span> : null}{more}</div>
      <div className="tkd-b">{title}{cells}{more4}<div className="tkd-in">{inner}</div></div>
      <div className="tkd-ft"><button className="btn pl-plus" aria-label="사진 · 파일 · 링크 넣기" onClick={open('clip')}><Icon n="plus" size={20} /></button>{give}</div></>
      : <><div className="tkd-h">{when}{done ? <span className="tkd-done">끝낸 일{t.doneAt ? ` · ${dueText(t.doneAt)}` : ''}</span> : null}<span className="sp" />{flag}{more}{inline ? null : <button className="ib tkd-i" onClick={close} title="닫기 ⎋" aria-label="닫기"><Icon n="x" size={14} /></button>}</div>
        <div className="tkd-b">{title}<div className="tkd-in">{inner}</div></div>
        <div className="tkd-ft">{place}{tagChip}{adds}<span className="sp" />{give}</div></>}
    <input ref={pic} type="file" accept="image/*" multiple hidden onChange={(e) => { const l = [...(e.target.files ?? [])]; e.target.value = ''; void addFiles(l) }} />
    <input ref={file} type="file" multiple hidden onChange={(e) => { const l = [...(e.target.files ?? [])]; e.target.value = ''; void addFiles(l) }} />
    {pops}{look && v ? <Look src={rawUrl(v.base, look.rel)} name={look.name} close={() => setLook(null)} /> : null}
  </div>
  return inline ? win : phone ? createPortal(win, document.body) : <Float at={at} by={by} keep onClose={close} className="tkd-pop" width={EDIT_W}>{win}</Float>
}

// ───────── 고르는 창들 ─────────
function SecPop({ at, v, onClose, onPick }: { at: Anchor; v: TaskDetail | null; onClose: () => void; onPick: (name: string, make?: boolean) => void }) {
  const [q, setQ] = useState(''), sheet = useSheet(), l = namedSections(v?.sections), base = baseSection(v?.sections), name = q.trim()
  return <Float at={at} onClose={onClose} className="menu td-fold" width={220} sheet="어느 섹션에 둘까요?">
    {l.map((n) => <button key={n} className={v?.section === n ? 'on' : ''} onClick={() => (v?.section === n ? onClose() : onPick(n))}><span className="el" style={{ flex: 1 }}>{n}</span>{v?.section === n ? <Icon n="check" size={12} /> : null}</button>)}
    {v?.section && v.section !== base ? <button onClick={() => onPick(base)}>섹션 없이</button> : null}
    <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="새 섹션 이름" aria-label="새 섹션 이름" autoFocus={!l.length && !sheet} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && name) onPick(name, !v?.sections.includes(name)) }} />
    {name && !l.includes(name) ? <button onClick={() => onPick(name, true)}><Icon n="plus" size={12} /><span className="el">«{name}» 만들기</span></button> : null}
  </Float>
}
function TagPop({ at, have, all, onClose, onSet }: { at: Anchor; have: string[]; all: string[]; onClose: () => void; onSet: (l: string[]) => void }) {
  const [q, setQ] = useState(''), sheet = useSheet(), [on, setOn] = useState(have), name = cleanTag(q)
  const list = useMemo(() => { const n = new Map<string, number>(); for (const t of all) n.set(t, (n.get(t) ?? 0) + 1); for (const t of have) if (!n.has(t)) n.set(t, 1); return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([t]) => t) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const hits = [...new Set([...on, ...list])].filter((t) => !name || t.toLowerCase().includes(name.toLowerCase())).slice(0, 12)
  const flip = (t: string) => { const l = on.includes(t) ? on.filter((k) => k !== t) : [...on, t]; setOn(l); setQ(''); onSet(l) }
  return <Float at={at} onClose={onClose} className="menu td-fold" width={220} sheet="태그">
    <input autoFocus={!sheet} value={q} onChange={(e) => setQ(e.target.value)} placeholder="태그 찾기나 새로 적기" aria-label="태그 찾기나 새로 적기" onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && name) flip(hits.find((t) => t === name) ?? name) }} />
    {hits.map((t) => <button key={t} role="menuitemcheckbox" aria-checked={on.includes(t)} className={on.includes(t) ? 'on' : ''} onClick={() => flip(t)}><span className="el" style={{ flex: 1 }}>{t}</span>{on.includes(t) ? <Icon n="check" size={12} /> : null}</button>)}
    {name && !hits.includes(name) ? <button onClick={() => flip(name)}><Icon n="plus" size={12} /><span className="el">«{name}» 만들기</span></button> : null}
    {!hits.length && !name ? <div className="h">아직 태그가 없어요</div> : null}
  </Float>
}
function LinkPop({ at, phone, onClose, onPaste, onAdd }: { at: Anchor; phone?: boolean; onClose: () => void; onPaste: () => void; onAdd: (url: string) => void }) {
  const [q, setQ] = useState(''), t = q.trim(), url = isUrl(t) ? t : /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(t) ? `https://${t}` : ''
  return <Float at={at} onClose={onClose} className="menu td-fold tkd-m" width={260} sheet="링크 넣기">
    {phone ? <button onClick={onPaste}><Icon n="copy" size={14} />복사한 것 붙여넣기</button> : null}
    <input autoFocus={!phone} inputMode="url" value={q} onChange={(e) => setQ(e.target.value)} placeholder="주소 붙여넣기" aria-label="링크 주소" onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && url) onAdd(url) }} />
    <button disabled={!url} onClick={() => onAdd(url)}><Icon n="link" size={14} />링크 넣기</button>
  </Float>
}
function CitePop({ at, bid, onClose, onPick }: { at: Anchor; bid: string; onClose: () => void; onPick: (path: string) => void }) {
  const [q, setQ] = useState(''), sheet = useSheet(), [l, setL] = useState<CiteItem[] | null>(null)
  useEffect(() => { let on = true; const t = window.setTimeout(() => void api<CiteItem[]>(`/bots/${bid}/cite?q=${encodeURIComponent(q)}`).then((r) => { if (on) setL(r.filter((c) => c.vrel).slice(0, 8)) }).catch(() => { if (on) setL([]) }), 150); return () => { on = false; window.clearTimeout(t) } }, [q, bid])
  return <Float at={at} onClose={onClose} className="menu td-fold tkd-cite" width={280} sheet="어느 문서인가요?">
    <input autoFocus={!sheet} value={q} onChange={(e) => setQ(e.target.value)} placeholder="문서 찾기" aria-label="문서 찾기" onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && l?.[0]) onPick(l[0].vrel!) }} />
    {l?.map((c) => <button key={c.vrel} onClick={() => onPick(c.vrel!)} title={c.vrel}><Icon n="doc" size={13} /><span className="b"><span className="el">{c.name}</span><small className="el">{c.dir}</small></span></button>)}
    {l && !l.length ? <div className="h">맞는 문서가 없어요</div> : null}
  </Float>
}
/** 봇에게 맡길 글 — 비워 두면 맡길 때 저절로 지어진다. 있을 때나 쓰기로 했을 때만 선다 */
function Prompt({ bid, who, text, say, load, auto }: { bid: string; who: React.RefObject<Who>; text: string; say: (m: string) => void; load: () => Promise<unknown>; auto: boolean }) {
  const [v, setV] = useState(text), [open, setOpen] = useState(auto), [busy, setBusy] = useState(false), was = useRef(text)
  useEffect(() => { setV((o) => (o === was.current ? text : o)); was.current = text }, [text])
  const w = () => ({ line: who.current.line, title: who.current.title })
  const save = async () => { if (v === was.current) return; try { await api(`/bots/${bid}/todo/note`, { body: { ...w(), prompt: v } }); was.current = v; await load() } catch (e) { say(errText('맡길 글을 못 적었어요', e)) } }
  const last = useRef(save); last.current = save; useEffect(() => () => void last.current(), [])
  const gen = async () => { setBusy(true); try { await save(); const r = await api<{ prompt: string; fallback?: boolean }>(`/bots/${bid}/todo/prompt`, { body: w() }); setV(r.prompt); if (!r.fallback) was.current = r.prompt; await load() } catch (e) { say(errText('맡길 글을 못 만들었어요', e)) } finally { setBusy(false) } }
  return <div className="tkd-past"><button className="tkd-f1" onClick={() => setOpen(!open)} aria-expanded={open}><Icon n={open ? 'chevd' : 'chev'} size={10} />봇에게 맡길 글</button>{open ? <div className="tkd-p"><textarea rows={4} value={v} onChange={(e) => setV(e.target.value)} onBlur={() => void save()} placeholder="비워 두면 맡길 때 저절로 만들어요" aria-label="봇에게 맡길 글" /><button className="btn ghost sm" disabled={busy} onClick={() => void gen()}>{busy ? '만드는 중' : '지금 만들기'}</button></div> : null}</div>
}
