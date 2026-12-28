import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { isOverviewRel, type AskRef } from '../core/overviewPage'
import { OverviewPage } from './OverviewPage'
import { openSheet } from './openSheet'
import { createPortal } from 'react-dom'
import { renderMarkdown } from './render'
import { ImageView } from './ImageView'
import { copyImageWhy } from './clip'

/** ⚠ 지연 로드 — CodeMirror 와 마크다운 파서는 문서를 열 때만 받는다 (번들 계약) */
import { takeJump, useJump, type EditorApi } from './jump'
import { askExists } from './existsCache'
import { sectionAt } from '../core/docRef'
import { absKey } from './Cite'
import { leaveView, pickText, pickedText, seeLines, showView, talkAbout, touchDoc, usePicked, viewKey, type DocSel } from './docView'
import type { SeenLines } from './MdEditor'
import type { CiteApi, CiteItem } from './mdFormat'
import { DocTitle } from './DocTitle'
import { WhenMenu } from './DocTodos'
import { unmark } from '../core/docTodo'
import { setMetaLine, type LineMeta } from '../core/todo'
const loadMdEditor = () => import('./MdEditor')
const MdEditor = lazy(loadMdEditor)
/** CF-1 · 데스크톱에서 한가할 때 편집기 조각을 미리 받는다 — 원격에서 문서 처음 열기 844ms 의 대부분이 이 600KB 였다.
 *  ⚠ 폰은 부르지 않는다(번들 계약: 문서를 안 연 폰이 마크다운 파서를 받으면 안 된다) */
export function preloadEditor(): void { void loadMdEditor().catch(() => {}) }
/** ⚠ 캔버스도 지연 로드 — `.canvas` 를 한 번도 안 연 사람이 이 코드를 받을 이유가 없다 */
const Canvas = lazy(() => import('./Canvas'))
import type { Bot } from '../core/types'
import { copyText } from './clip'
import { rootOutAbs, tildePath } from '../core/outside'
import { copyFiles } from './fileCopy'
import { api, ApiError, uploadFile } from './api'
import { normalizeDepth, outline } from '../core/outline'
import { Icon, Mid } from './FolderBot'
import { Md } from './Sheets'
import { Float, anchorOf, type Anchor } from './Float'
import { Seg } from './Modal'
import { fmtTime, useStore } from './store'
import { localBridge, openOnThisDevice, useLocalSettings, vaultRelOf } from './localOpen'
import { docLinkRel } from '../core/docLink'
import { cacheWriter, dropDoc, readDoc, writeDoc, type DocRec } from './cache'
import { openTab, replaceTab, type DocTab } from '../core/docTabs'
import { errText } from './errText'
import { readPos, writePos } from './docPos'

/**
 * DW · 원문(textarea)·읽기 전용 글의 읽던 자리 — 픽셀로 남긴다(`docPos.ts` 머리말).
 *    봇+파일 하나에 한 번 만든다(`useMemo`) — 그래야 React 가 떠날 때만 null 로 부르고, 그때 못 낸 마지막 자리를 낸다.
 *    떠나는 순간엔 칸이 이미 떨어져 다시 잴 수 없으니 스크롤할 때 잰 값을 쓴다.
 */
const pxMem = (k: string) => {
  let el: HTMLElement | null = null; let y = -1; let t = 0
  const flush = () => { window.clearTimeout(t); t = 0; if (y >= 0) { writePos(k, { y }); y = -1 } }
  const onScroll = () => { if (!el) return; y = el.scrollTop; if (!t) t = window.setTimeout(flush, 250) }
  return (node: HTMLElement | null) => {
    if (node === el) return
    if (el) { el.removeEventListener('scroll', onScroll); flush() }
    el = node; if (!node) return
    const p = readPos(k); const put = () => { if (p && 'y' in p && node.scrollTop === 0) node.scrollTop = p.y }
    put(); requestAnimationFrame(put)
    node.addEventListener('scroll', onScroll, { passive: true })
  }
}

/** DA · 이번 실행에 받은 문서 — 봇·탭을 오가도 남는다(디스크 사본은 `cache.ts`) */
const docMem = new Map<string, DocRec>()

/**
 * 문서 탭 — 봇별로 기억.
 * 🔴 DA · **누를 때마다 새 탭** (2026-10-17 Dave: *«상단에 여러 탭이 동시에 켜질 수 있으면 좋겠어»* → «누를 때마다 새 탭»).
 *    종전엔 VS Code 식 미리보기 탭(기울어진 제목 · 다음 클릭에 바뀜 · 두 번 눌러야 고정)이라, 탭이 늘 하나로 보였다 —
 *    봇이 열어 준 문서도 미리보기라 사람이 고정하는 법을 알 길이 없었다. 이제 연 문서는 사람이 닫을 때까지 남고,
 *    탭이 많으면 탭 줄을 옆으로 넘긴다(잘라 «+N» 으로 숨기지 않는다).
 * ⚠ **폰은 종전대로 한 장**(`multi=false`) — 폰엔 탭 줄이 없다(`styles.css` 의 `.doc .tabs`). 보이지 않는 탭을 쌓지 않는다.
 * ⚠ **옆 문서로 넘기기(↑↓ · ‹ ›)는 새 탭이 아니라 지금 탭을 바꾼다**(`replace`) — 넘길 때마다 탭이 쌓이면 줄이 금세 가득 찬다.
 */
export type { DocTab }
export interface DocsApi { tabs: DocTab[]; active: string | null; open: (rel: string, pin?: boolean) => void; replace: (rel: string) => void; close: (rel: string) => void; pin: (rel: string) => void; setActive: (rel: string) => void }

type DocsSt = { key: string; tabs: DocTab[]; active: string | null }
const readDocs = (key: string): DocsSt => { try { const j = JSON.parse(localStorage.getItem(key) ?? ''); return { key, tabs: Array.isArray(j?.tabs) ? j.tabs : [], active: j?.active ?? null } } catch { return { key, tabs: [], active: null } } }
/**
 * 🔴 BF · **봇을 바꾸는 그 렌더에도 탭은 그 봇 것이다** (2026-09-27 저장 뒤바뀜).
 *    종전엔 탭 상태가 봇과 따로 놀아, 봇을 바꾼 **첫 렌더 한 번** 동안 «새 봇 + 옛 봇의 열린 파일» 이 짝지어졌다.
 *    그 틈에 옛 편집기가 떠나며 낸 저장이 새 봇의 같은 이름 파일(state.md)로 갔고, 새 키에 옛 탭이 한 번 써지기도 했다.
 *    이제 상태에 키를 달고, 키가 다르면 그 자리에서 새 봇 것을 읽는다.
 */
export function useDocs(botId: string, multi = true): DocsApi {
  const key = `fb:docs:${botId}`
  const [st0, setSt0] = useState<DocsSt>(() => readDocs(key))
  const st = st0.key === key ? st0 : readDocs(key)
  const setSt = (f: (s: { tabs: DocTab[]; active: string | null }) => { tabs: DocTab[]; active: string | null }) => setSt0((s) => ({ key, ...f(s.key === key ? s : readDocs(key)) }))
  useEffect(() => { if (st0.key !== key) setSt0(readDocs(key)) }, [key])
  useEffect(() => { if (st0.key === key) try { localStorage.setItem(key, JSON.stringify({ tabs: st0.tabs, active: st0.active })) } catch { /* */ } }, [key, st0])
  return useMemo(() => ({
    tabs: multi && st.tabs.some((t) => !t.pinned) ? st.tabs.map((t) => ({ ...t, pinned: true })) : st.tabs, active: st.active,   // DA · 옛 미리보기 탭도 고정으로 보인다
    open: (rel, pin = false) => setSt((s) => openTab(s, rel, pin, multi)),
    replace: (rel) => setSt((s) => (multi ? replaceTab(s, rel) : openTab(s, rel, false, false))),
    close: (rel) => setSt((s) => { const i = s.tabs.findIndex((t) => t.rel === rel); const tabs = s.tabs.filter((t) => t.rel !== rel); const active = s.active === rel ? (tabs[Math.min(i, tabs.length - 1)]?.rel ?? null) : s.active; return { tabs, active } }),
    pin: (rel) => setSt((s) => ({ ...s, tabs: s.tabs.map((t) => (t.rel === rel ? { ...t, pinned: true } : t)) })),
    setActive: (rel) => setSt((s) => ({ ...s, active: rel }))
  }), [st, key, multi])
}

interface DocData { kind: string; text?: string; size?: number; mtime?: number; truncated?: boolean; ver?: string; clashes?: string[] }
/** 받은 문서 + **어느 봇의 어느 파일인지** — 화면의 «지금 봇·지금 탭» 이 아니라 이것이 저장의 주소다 (BF) */
type OpenDoc = DocData & { botId: string; rel: string }
type DocId = { botId: string; rel: string }
const keyOf = (id: DocId) => `${id.botId}\u0000${id.rel}`

/** 문서 열 — 헤더(탭) · 툴바(폴더/파일 · 위치 · ⋯) · 본문. 편집은 자동 저장, 봇이 고치면 한 줄 배너 */
export function DocPane({ backTo, fresh, onFresh, onNew, bot, docs, filesTick, onHide, wide, onWide, onAttach, onTalk, say, phone, onBack, ov }: { /** VD · 폰 «이 문서로 말하기» — 채팅으로 */ onTalk?: () => void; /** UN · 방금 만든 문서 — 위에 제목 칸이 선다(제목 = 파일 이름) */ fresh?: string | null; onFresh?: (rel: string | null) => void; /** 새 문서 (⌘E) */ onNew?: () => void; bot: Bot; docs: DocsApi; filesTick?: number; /** 폴더 개요 한 장(가짜 경로 `OVERVIEW_REL`)이 쓰는 길 — 없으면 한 장을 못 연다 */ ov?: { tick: string; askOn: string; onAsk: (r: AskRef) => void; onSay: (t: string) => void; go: (b: string, sid?: string) => void }; onHide: () => void; wide: boolean; onWide: () => void; onAttach: (rel: string) => void; say: (m: string) => void; phone?: boolean; onBack?: () => void; /** PT · 할 일의 첨부로 왔다 — 왼쪽 위가 «‹ 할 일» 이 된다 */ backTo?: string }) {
  const { s: { device, hostName, root }, refresh } = useStore(); const main = device.main   // 원격이면 «이 기기에서» 연다(localOpen.openOnThisDevice) — E
  const [lcfg] = useLocalSettings()
  /**
   * 폴더 밖 문서 (D · 2026-09-19) — rel 이 `../` 로 시작하면 이 봇 폴더 밖·볼트 안이다. **읽기로만** 열고(호스트도 쓰기는 봇 폴더
   * 안으로 막는다) 「폴더 외 문서」 띠에 볼트 기준 경로와 «참조 폴더로 추가» 를 둔다. BC(2026-09-27)부터 `refs` 에 더한다(최대 5 · cwd 그대로).
   */
  const [repoMsg, setRepoMsg] = useState('')
  const addRepo = async () => {
    const dir = vaultRel.includes('/') ? vaultRel.slice(0, vaultRel.lastIndexOf('/')) : ''
    if (!dir) { setRepoMsg('볼트 루트 바로 아래 파일은 참조 폴더로 둘 수 없어요'); return }
    try { await api(`/bots/${bot.id}/refs`, { body: { path: `${root}/${dir}` } }); await refresh(); setRepoMsg('참조 폴더로 추가했어요 — 새 세션부터 이 봇이 그 폴더를 읽어요') } catch (e) { setRepoMsg((e as Error).message) }
  }
  /** 이 화면이 파일을 직접 열 수 있는 맥 앱인가 — 메인이거나, 원격이라도 맥 앱 */
  const onMac = main || !!localBridge()
  const openHere = () => void openOnThisDevice(bot, rel!, 'open', { main, hostName, phone: !!phone, say })
  const rel = docs.active
  const [doc0, setDoc] = useState<OpenDoc | null>(null)
  /** 🔴 BF · 화면이 그리는 문서는 **지금 봇·지금 탭과 짝이 맞을 때만** 있다 — 옛 문서를 새 자리에 그리는 틈을 없앤다 */
  const doc = doc0 && doc0.botId === bot.id && doc0.rel === rel ? doc0 : null
  const want = useRef<DocId | null>(null); want.current = rel ? { botId: bot.id, rel } : null
  const isCur = (id: DocId) => want.current?.botId === id.botId && want.current?.rel === id.rel
  const [err, setErr] = useState('')
  /**
   * 🔴 **보는 화면이 곧 고치는 화면이다** (2026-09-13 Dave: «rondo 와 같이 보기화면과 편집화면이 완벽하게 싱크»).
   *    「편집 모드」라는 상태를 없앴다 — 마크다운 문서는 **언제나** 라이브 프리뷰 편집기 하나로 그린다.
   *    ⛔ 읽기용 `Md`(marked) 와 편집용 편집기를 **둘 다 두지 않는다.** 둘을 오가는 순간 «싱크» 가 사람 몫이 되고,
   *       실제로 그 왕복에서 «떠날 때의 저장이 새 문서를 덮는» 사고가 났다(v0.6.3).
   *    ⚠ **잘려서 받은 파일(`truncated`)만 예외로 읽기 전용**이다 — 앞부분만 들고 저장하면 뒷부분이 날아간다.
   */
  const [draft, setDraft] = useState(''); const [saveSt, setSaveSt] = useState<'' | 'saving' | 'saved' | 'fail'>('')
  const [botTouched, setBotTouched] = useState<number | null>(null)
  const [menu, setMenu] = useState<Anchor | null>(null)
  const [sibs, setSibs] = useState<string[]>([])
  /**
   * PDF 내보내기 (루프 9/10) — 🔴 **편집기를 인쇄하지 않는다.** CodeMirror 는 보이는 줄만 그리므로 긴 문서가
   *    잘려 나온다. 대신 지금 글(`draft`)을 marked 로 한 번 더 그려 body 에 **인쇄용 사본**(`.printdoc`)을 세우고,
   *    `@media print` 가 앱을 숨기고 그 사본만 남긴다. 맥 앱은 `printToPDF` 로 파일을 쓰고(자리는 사람이 고른다),
   *    브라우저·폰은 인쇄 대화상자에서 «PDF 로 저장» 을 고른다. 끝나면 사본을 걷는다.
   */
  const [printHtml, setPrintHtml] = useState<string | null>(null)
  useEffect(() => {
    if (!printHtml) return
    let live = true
    const run = async () => {
      await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 60)))
      if (!live) return
      const d = (window as unknown as { folderbotDesktop?: { savePdf?: (name: string) => Promise<string | null> } }).folderbotDesktop
      try {
        if (d?.savePdf) { const p = await d.savePdf((rel ?? 'document').split('/').pop() ?? 'document'); if (p) say(`PDF 로 저장했어요 — ${p}`) }
        else window.print()
      } catch (e) { say(errText('PDF 로 못 저장했어요', e)) } finally { if (live) setPrintHtml(null) }
    }
    void run()
    return () => { live = false }
  }, [printHtml])
  /** 「고치는 중」이 아니라 **「아직 안 낸 글이 있다」** — 봇이 같은 파일을 바꿨을 때 새로 받을지 판단하는 근거다 */
  const dirtyRef = useRef(false)
  /**
   * 🔴 BF · **저장은 «연 판» 위에만 한다** (2026-09-27 · 문서 창이 남의 파일을 덮었다 — `host/docSave.ts` 머리말).
   *    문서마다(봇+파일) 연 판(`ver`)과 그때의 글을 쥐고, 저장은 그 판을 `base` 로 함께 보낸다. 디스크가 그새 바뀌었으면
   *    호스트가 원본을 두고 내 글을 «충돌 사본» 으로 옆에 둔다. 글이 연 판과 같으면(읽기만 했다) 아예 보내지 않는다.
   *    같은 문서의 저장은 줄을 세운다 — 두 저장이 같은 `base` 로 겹치면 뒤엣것이 제 앞엣것과 충돌한다.
   */
  const bases = useRef(new Map<string, string>()); const lastText = useRef(new Map<string, string>())
  const chain = useRef(new Map<string, Promise<void>>()); const blocked = useRef(new Set<string>())
  /** BK · 글에 적힌 그림 경로 → 파일 경로. `%20` 같은 인코딩을 푼다(푼 것이 깨지면 적힌 그대로). 어느 폴더 기준인지는 호스트가 정한다 */
  const imgRel = (p: string) => { let c = p; try { c = decodeURI(p) } catch { /* 그대로 */ } return c.replace(/^\.\//, '') }
  const raw = (r: string) => `/api/bots/${bot.id}/raw?rel=${encodeURIComponent(r)}&token=${encodeURIComponent(localStorage.getItem('folderbot:token') ?? '')}`
  /** RF · 연 문서의 원본 주소에 판(크기+수정 시각)을 붙인다 — 봇이 다 쓰기 전에 연 그림·PDF 가 파일이 바뀌어도 같은 주소라 흰 판으로 남던 것 (2026-12-09 Dave 원격) */
  const rawV = (r: string) => (doc?.ver && doc.rel === r ? `${raw(r)}&v=${encodeURIComponent(doc.ver)}` : raw(r))
  /**
   * DA · 한 번 받은 문서는 먼저 보인다 (2026-10-17 Dave: *«한번 다운로드 받은건 더 빠르게 가져 올 수 있을것 같아»*).
   *   원격 데스크톱이면 받은 문서를 메모리·디스크(`cache.ts`)에 두고, 다시 열 때 그것부터 그린 뒤 판(`v`)만 내밀어 «그대로» 인지 묻는다.
   * ⚠ 먼저 보인 뒤 판이 달랐는데 **그새 사람이 고치기 시작했으면 덮지 않는다** — 그 글이 저장될 때 판이 달라 «충돌 사본» 으로 간다(글은 안 잃는다).
   */
  const cacheOn = cacheWriter(main)
  /** DA · 탭 줄이 넘치면 옆으로 — 지금 탭이 늘 보이게 끌어온다 */
  const tabsRef = useRef<HTMLDivElement>(null)
  useEffect(() => { const el = tabsRef.current; if (!el || !rel) return; const b = [...el.querySelectorAll<HTMLElement>('.tab')].find((x) => x.dataset.rel === rel); if (!b) return
    // ⚠ scrollIntoView 를 안 쓴다 — 넘친 조상(앱 틀)까지 옆으로 밀린다. 탭 줄만 굴린다
    // UN · offsetLeft 는 «자리 잡은 조상» 기준이라 칸 순서에 따라 값이 달라진다 — 화면 좌표의 차이로 잰다
    const R = el.getBoundingClientRect(), r = b.getBoundingClientRect()
    if (r.left < R.left) el.scrollLeft -= R.left - r.left
    else if (r.right > R.right) el.scrollLeft += r.right - R.right
  }, [rel, docs.tabs.length])
  const load = async (r: string, silent = false) => {
    const id: DocId = { botId: bot.id, rel: r }; const k = keyOf(id)
    let shown: DocRec | undefined
    if (!silent && cacheOn) {
      // 저장이 날아가는 중이면 끝난 뒤에 본다 — 저장 전 글을 캐시에서 꺼내 그 위에 다시 쓰면 방금 저장한 글이 지워진다
      // ⚠ silent 는 저장 안(충돌)에서 부른다 — 거기서 기다리면 제 꼬리를 기다린다
      await chain.current.get(k)?.catch(() => {})
      const c = docMem.get(k) ?? await readDoc(k)
      if (c && isCur(id)) {
        shown = c; docMem.set(k, c); const d = c.data as DocData
        if (d.ver) { bases.current.set(k, d.ver); lastText.current.set(k, d.text ?? '') }
        blocked.current.delete(k)
        setDoc({ ...d, ...id }); setDraft(d.text ?? ''); setErr(''); dirtyRef.current = false; setSaveSt(''); setBotTouched(null)
      }
    }
    try {
      const sv = shown && (shown.data as DocData).ver
      const d = await api<DocData & { same?: boolean }>(`/bots/${id.botId}/file?rel=${encodeURIComponent(r)}${sv ? `&v=${encodeURIComponent(sv)}` : ''}`)
      if (!isCur(id)) return                                   // 그새 다른 문서로 갔다 — 늦게 온 답을 새 자리에 두지 않는다
      if (d.same) { setDoc((o) => (o && keyOf(o) === k ? { ...o, clashes: d.clashes } : o)); const c = docMem.get(k) ?? shown; if (c) remember(k, { ...(c.data as DocData), clashes: d.clashes }); return }
      if (shown && dirtyRef.current) return
      if (d.ver) { bases.current.set(k, d.ver); lastText.current.set(k, d.text ?? '') }
      blocked.current.delete(k)
      setDoc({ ...d, ...id }); setDraft(d.text ?? ''); setErr('')
      if (!silent) { dirtyRef.current = false; setSaveSt(''); setBotTouched(null) }
      if (cacheOn) remember(k, d)
    } catch (e) {
      // 먼저 보인 캐시가 있어도 «파일이 없다·막혔다» 는 알린다 — 그 글을 고치면 충돌 사본만 생긴다. 끊김(네트워크)만 조용히 넘긴다
      const gone = e instanceof ApiError && e.status >= 400 && e.status < 500
      if (gone) { docMem.delete(k); void dropDoc(k) }
      if (isCur(id) && (!shown || gone)) setErr((e as Error).message)
    }
  }
  /** 받은 문서를 기억한다 — 1MB 넘는 글은 디스크에 안 둔다(PDF·그림은 몸통이 없어 작다 · 몸통은 브라우저 캐시가 304 로 쥔다) */
  const remember = (k: string, d: DocData) => {
    if ((d.text?.length ?? 0) > 1_000_000) { docMem.delete(k); void dropDoc(k); return }
    const rec: DocRec = { key: k, ver: d.ver ?? '', data: { ...d, same: undefined }, at: Date.now() }
    docMem.set(k, rec); void writeDoc(rec)
  }
  const saveTo = (id: DocId, text: string): Promise<void> => {
    const k = keyOf(id)
    const run = async () => {
      const base = bases.current.get(k)
      if (base === undefined || blocked.current.has(k)) return        // 판을 모르는 문서엔 안 쓴다
      if (lastText.current.get(k) === text) { if (isCur(id)) dirtyRef.current = false; return }   // 연 글 그대로 — 쓸 것이 없다
      if (isCur(id)) setSaveSt('saving')
      let r: { ok: boolean; ver?: string; conflict?: { copy: string; ver: string } }
      try { r = await api(`/bots/${id.botId}/file`, { body: { rel: id.rel, text, base } }) } catch { if (isCur(id)) setSaveSt('fail'); return }
      if (r.ok && r.ver) {
        bases.current.set(k, r.ver); lastText.current.set(k, text)
        if (cacheOn) { const c = docMem.get(k); if (c) remember(k, { ...(c.data as DocData), text, ver: r.ver }) }   // DA · 다음에 열 때 내 글이 먼저 보이게
        if (isCur(id)) { setSaveSt('saved'); dirtyRef.current = false }
      } else if (r.conflict) {
        const c = r.conflict
        // 원본은 남(봇·다른 기기)의 것이 이겼다. 내 글은 사본에 있다 — 새 판을 받을 때까지 이 문서엔 더 쓰지 않는다
        blocked.current.add(k)
        say(`충돌 — ${id.rel.split('/').pop()} 이 다른 곳에서 먼저 바뀌어, 내 글은 「${c.copy.split('/').pop()}」 에 따로 저장했어요`)
        if (isCur(id)) { setSaveSt(''); dirtyRef.current = false; await load(id.rel, true) }
      } else if (isCur(id)) setSaveSt('fail')
    }
    const p = (chain.current.get(k) ?? Promise.resolve()).then(run, run)
    chain.current.set(k, p)
    return p
  }
  /** 충돌 사본 정리 — «내 글로 바꾸기»(mine) · «지금 파일 유지»(theirs). 사본은 호스트가 휴지통으로 보낸다 */
  const resolveClash = async (copy: string, action: 'mine' | 'theirs') => {
    if (!rel) return
    try { await api(`/bots/${bot.id}/clash`, { body: { copy, action } }); say(action === 'mine' ? '내 글로 바꿨어요 — 사본은 휴지통으로' : '지금 파일을 두고 사본은 휴지통으로 보냈어요'); await load(rel) }
    catch (e) { say(errText('사본을 못 정리했어요', e)) }
  }
  /** 마크다운이 아닌 글(textarea) — 0.8초 모아 낸다. 떠날 때 남은 것은 **그 글의 문서로** 낸다 */
  const rawPend = useRef<{ id: DocId; text: string } | null>(null); const rawT = useRef<number | undefined>(undefined)
  const flushRaw = () => { window.clearTimeout(rawT.current); const x = rawPend.current; rawPend.current = null; if (x) void saveTo(x.id, x.text) }
  const typeRaw = (id: DocId, v: string) => { setDraft(v); dirtyRef.current = true; rawPend.current = { id, text: v }; window.clearTimeout(rawT.current); rawT.current = window.setTimeout(flushRaw, 800) }
  useEffect(() => () => flushRaw(), [bot.id, rel])
  /**
   * 🔴 **문서를 옮기면 편집을 먼저 닫는다.** 안 그러면 «떠날 때 못 낸 저장» 이 **새 문서에 실린다** —
   *    `onCommit` 은 매 렌더에 새로 묶이는데, `rel` 이 먼저 바뀌고 `edit` 은 `load` 가 끝난 뒤에야
   *    꺼지기 때문이다. 실제로 스모크가 **todo.md 가 표 문서로 덮인 것**으로 잡았다(2026-09-13).
   *    아래 `key={rel}` 과 짝이다 — 이쪽은 창을 닫고, 저쪽은 «옛 문서의 편집기» 를 옛 채로 보낸다.
   */
  useEffect(() => { if (rel && !isOverviewRel(rel)) { dirtyRef.current = false; setErr(''); void load(rel) } else { setDoc(null); setDraft(''); setErr('') } }, [bot.id, rel])
  // 같은 폴더의 형제 — 위치(2/4)와 ↑↓ 이동
  useEffect(() => {
    if (!rel || isOverviewRel(rel)) return
    // RO · 루트 밖은 형제 목록을 안 부른다 — 열어 주는 것은 «그 파일 하나» 이지 그 맥의 폴더 목록이 아니다
    if (rootOutAbs(root, bot.abs, rel)) { setSibs([]); return }
    const dir = rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : ''
    void api<{ name: string; rel: string; dir: boolean }[]>(`/bots/${bot.id}/ls?dir=${encodeURIComponent(dir)}`).then((l) => setSibs(l.filter((x) => !x.dir).map((x) => x.rel))).catch(() => setSibs([]))
  }, [bot.id, rel, filesTick])
  /**
   * 봇이 파일을 쓰면 — 편집 중이 아니면 조용히 새로고침, 편집 중이면 충돌 배너.
   *
   * ⚠ **먼저 `peek` 으로 «바뀌었나 · 사라졌나» 만 묻는다.** 종전에는 파일 이벤트마다 `/file` 을
   *    통째로 다시 받았는데, 그 사이 **이름이 바뀌거나 치워진 탭**이면 그때마다 404 가 나서
   *    브라우저 콘솔에 빨간 줄이 쌓였다(끌 수 없다 · 스모크가 «페이지 오류 0» 으로 잡았다).
   *    `peek` 은 없어도 200 이라, 사라진 파일은 **오류가 아니라 상태**로 받는다.
   * ⚠ 내용은 정말 바뀌었을 때만 받는다 — 파일 이벤트는 남의 파일 때문에도 온다.
   */
  useEffect(() => {
    if (!rel || !filesTick || isOverviewRel(rel)) return
    const id: DocId = { botId: bot.id, rel }
    void api<{ kind: string; mtime?: number; ver?: string }>(`/bots/${bot.id}/peek?rel=${encodeURIComponent(rel)}`).then(async (p) => {
      if (!isCur(id)) return
      if (p.kind === 'none') { setErr('이 파일이 사라졌어요 (이름이 바뀌었거나 치워졌어요)'); return }
      // BF · 판으로 잰다 — mtime 은 동기화가 바꾸고, 내 저장도 바꾼다
      if (!p.ver || p.ver === bases.current.get(keyOf(id))) return
      // 아직 안 낸 내 글이 있으면 받지 않는다 — 그 글이 저장될 때 판이 달라 «충돌 사본» 으로 간다(글은 안 잃는다)
      if (dirtyRef.current) return
      /**
       * 🔴 **손가락이 편집기 안에 있으면 덮지 않는다** (2026-09-15 — 표 스모크가 드물게 빨개지던 진짜 이유).
       *    `dirtyRef` 는 «문서가 바뀌었다» 로만 켜진다. 그런데 **표 칸은 `contentEditable`** 이라,
       *    치는 동안에는 CodeMirror 문서가 아직 안 바뀌어 있다(칸을 떠날 때 한 번에 들어간다).
       *    그 사이에 파일 이벤트가 오면 «안 고치는 중» 으로 보고 문서를 갈아 끼워 **치던 글자가 사라졌다.**
       * ⚠ 조용히 건너뛴다(배너도 안 띄운다) — 아직 아무것도 안 쓴 사람에게 충돌을 물을 이유가 없다.
       *    칸을 떠나 글이 문서에 들어가는 순간부터는 위의 `dirtyRef` 길로 들어온다.
       */
      // BF · 막는 것은 **표 칸**뿐이다 — 글줄에 커서만 두고 읽는 사람까지 막으면 봇의 새 글을 영영 못 받고, 옛 판 위에 쓰다 충돌이 난다
      if ((document.activeElement as HTMLElement | null)?.closest?.('.mded .lp-tbl')) return
      await load(rel, true)
      if (isCur(id)) setBotTouched(Date.now())
    }).catch(() => {})
  }, [filesTick])
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (!rel) return
      const t = e.target as HTMLElement | null
      if ((e.metaKey || e.ctrlKey) && e.key === 'w') { e.preventDefault(); docs.close(rel) }
      /**
       * 🔴 **↑↓ 는 지금 보고 있는 칸의 것이다** (2026-09-13 Dave: *«문서에서 위아래로 이동하려는데 폴더에서 파일 선택이 움직인다»*).
       *    종전 판정은 «`textarea`·`input` 이 아니면 글 쓰는 중이 아니다» 였는데, 문서 편집기는
       *    **`contenteditable`** 이라 그 그물에 안 걸렸다 — 그래서 문서에서 화살표를 누르면 커서 대신
       *    **옆 칸의 파일 선택**이 움직였다.
       * ⚠ 고치는 방법은 두 겹이다: ① 글 쓰는 중인가(`isContentEditable` 포함) ② **포커스가 문서 열 안인가**.
       *    ②가 없으면 편집기를 눌러 두고 마우스를 뗀 순간(포커스는 그대로) 또 같은 일이 난다.
       */
      const typing = !!t && (t.tagName === 'TEXTAREA' || t.tagName === 'INPUT' || t.isContentEditable)
      const inDoc = !!t?.closest?.('.col.doc')
      if (!typing && !inDoc && (e.key === 'ArrowUp' || e.key === 'ArrowDown') && sibs.length) { const i = sibs.indexOf(rel); const n = sibs[(i + (e.key === 'ArrowDown' ? 1 : -1) + sibs.length) % sibs.length]; if (n) { e.preventDefault(); docs.replace(n) } }
    }
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k)
  })
  /**
   * `[[` 자동완성이 고를 목록 (Rondo 이식 B5) — 이 봇 폴더의 **문서**만.
   * ⚠ 깊이는 4단이다 — 더 깊이 훑으면 큰 볼트에서 첫 `[[` 가 몇 초씩 멎는다.
   * ⛔ 캐시는 `mdFormat` 쪽이 쥔다(문서 탭이 바뀌면 새 함수가 들어가 캐시도 버려진다).
   */
  const wikiFiles = useCallback(async () => {
    const l = await api<{ rel: string; dir: boolean }[]>(`/bots/${bot.id}/files?depth=4`).catch(() => [])
    return l.filter((n) => !n.dir && /\.(md|canvas)$/i.test(n.rel)).map((n) => n.rel)
  }, [bot.id])
  /**
   * UN · 다른 문서 인용 (docs/PRD.md §4.9) — 고르기는 메인에 묻고(`/cite`), 누르면 그 문서를 연다. 없는 문서면 보던 문서 옆에 만들며 연다.
   * 다른 폴더 문서는 종전 규칙대로 읽기로 열린다(`outside`).
   */
  const hereDir = rel && !rel.startsWith('../') && !isOverviewRel(rel) && rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : ''
  const makeDoc = (name: string, cite?: boolean) => api<{ rel: string; write?: string }>(`/bots/${bot.id}/new`, { body: { dir: hereDir, name: name.replace(/\.md$/i, '') + '.md', cite } })
  const citeApi = useMemo<CiteApi>(() => ({
    find: (q) => api<CiteItem[]>(`/bots/${bot.id}/cite?q=${encodeURIComponent(q)}`),
    make: async (name) => { try { const r = await makeDoc(name, true); say(`「${name}」 문서를 만들었어요`); return r.write ?? name } catch (e) { say(errText('문서를 못 만들었어요', e)); return null } }
  }), [bot.id, hereDir]) // eslint-disable-line react-hooks/exhaustive-deps
  const openCite = async (target: string) => {
    try {
      const hit = (await askExists(bot.id, [target]))[target]
      if (hit && !hit.dir) { docs.open(hit.rel, true); return }
      const name = target.split('/').pop() ?? target
      const r = await makeDoc(name); say(`없던 문서라 새로 만들었어요 — ${name}`); docs.open(r.rel, true)
    } catch (e) { say(errText('문서를 못 열었어요', e)) }
  }
  const lookCite = useCallback((el: HTMLElement) => { const t = el.dataset.t; if (t) void askExists(bot.id, [t]).then((r) => { const h = r[t]; el.classList.toggle('miss', !h); el.classList.toggle('far', !!h && h.rel.startsWith('../')) }).catch(() => {}) }, [bot.id])
  useEffect(() => { document.querySelectorAll<HTMLElement>('.md-edit .lp-wiki').forEach(lookCite) }, [filesTick, lookCite])
  /**
   * 그림을 붙여넣거나 끌어다 놓으면 (Rondo 이식 B6) — **봇 폴더의 `첨부/`** 에 올리고 그 경로를 돌려준다.
   * ⚠ 채팅의 붙여넣기와 **같은 창구**(`/upload`)를 쓴다 — 두 길이 갈리면 한쪽만 이름이 겹치거나 상한이 다르다.
   */
  const pasteImage = useCallback(async (f: File) => {
    try { const r = await uploadFile(bot.id, f); return r.rel } catch { return null }
  }, [bot.id])
  /**
   * 목차 (B4) · 글자 크기 · 폭 (B9) — 셋 다 **이 기기에만** 남는다(localStorage).
   * ⚠ 문서마다 다르게 두지 않는다 — 「내가 읽기 편한 크기」는 문서의 성질이 아니라 사람의 성질이다.
   */
  /** RO · 루트 밖 문서 중 «고치기» 를 켠 것(봇+파일) — 창을 다시 열면 다시 읽기만으로 시작한다 */
  const [rootEdit, setRootEdit] = useState<Record<string, true>>({})
  const [toc, setToc] = useState(() => localStorage.getItem('fb:toc') === '1')
  const [fs, setFs] = useState(() => Number(localStorage.getItem('fb:docfs')) || 14.5)
  /** 글 폭 — 기본은 창에 맞춤(2026-12-27 Dave «가로폭 맞춤이 기본»). ⚠ 옛 열쇠 `fb:docw` 는 고른 적 없어도 '0' 이 적혀 있어 읽지 않는다 */
  const [docW, setDocW] = useState<'fit' | 'slim'>(() => (localStorage.getItem('fb:docwidth') === 'slim' ? 'slim' : 'fit'))
  const docwVar = docW === 'slim' ? '58ch' : 'none'
  useEffect(() => { localStorage.setItem('fb:toc', toc ? '1' : '0') }, [toc])
  useEffect(() => { localStorage.setItem('fb:docfs', String(fs)) }, [fs])
  useEffect(() => { localStorage.setItem('fb:docwidth', docW) }, [docW])
  const heads = useMemo(() => (/\.(md|markdown)$/i.test(rel ?? '') ? normalizeDepth(outline(draft)) : []), [draft, rel])
  const edApi = useRef<EditorApi | null>(null)
  /** DW · 이 문서(봇+파일)의 읽던 자리 — 편집기는 줄, 원문은 픽셀 */
  const posKey = doc ? keyOf(doc) : ''
  const linePos = useMemo(() => { if (!posKey) return undefined; const p = readPos(posKey); return p && 'l' in p ? p : undefined }, [posKey])
  useJump(posKey, edApi)   // NT · 찾은 글을 눌러 왔으면 그 줄로
  const pxRef = useMemo(() => pxMem(posKey), [posKey])
  const idx = rel ? sibs.indexOf(rel) : -1
  const ovw = isOverviewRel(rel); const name = ovw ? '개요' : rel?.split('/').pop() ?? ''; const dir0 = rel && rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : (bot.orchestrator ? '볼트' : bot.name)
  const isMd = /\.(md|markdown|txt)$/i.test(rel ?? '')
  const outside = !!rel && rel.startsWith('../')
  /**
   * RO · **루트 밖 문서** (2026-12-12 Dave «루트 밖의 문서도 문서로 보여져야 해. 다만 루트 밖 문서라는 UI 적 표시가 포함된 채로»).
   *  볼트 밖이면 「루트 밖」 배지 + 주황 띠(맥 이름 · 전체 경로 · 경로 복사). 고치기는 Dave 카드 «고칠 수 있게» — 다만 띠의
   *  «고치기» 를 한 번 눌러야 켜진다(저장 전 확인 한 번). 켠 뒤 저장마다 호스트가 이전 판을 남긴다(`host/outside.ts` keepPrev).
   *  볼트 안·폴더 밖(「폴더 외」)은 종전 그대로 읽기만이다.
   */
  const rootAbs = rel ? rootOutAbs(root, bot.abs, rel) : null
  const rootOut = !!rootAbs
  const home = /^\/Users\/[^/]+/.exec(root)?.[0]
  const editKey = `${bot.id}\u0000${rel ?? ''}`
  const ro = (outside && !rootOut) || (rootOut && !rootEdit[editKey])
  const vaultRel = rel ? vaultRelOf(bot.rel, rel) : ''
  /**
   * VD · **보고 있는 문서를 입력칸에 알린다** (`docView.ts`). 마크다운은 편집기가 보이는 줄과 고른 글을 주고, 원문·읽기 전용 글은 브라우저의 선택을 읽는다.
   * ⚠ 열지 않는 파일(`locked`)과 못 연 파일은 알리지 않는다. PDF·html 은 격리된 틀이라 이름만 간다.
   */
  const docAbs = !rel ? '' : rootAbs ?? (outside ? `${root}/${vaultRel}` : `${bot.abs}/${rel}`)
  const vkey = rel && !ovw && !err && doc?.kind !== 'locked' ? viewKey(bot.id, rel) : ''
  useEffect(() => { if (!vkey) return; showView({ key: vkey, botId: bot.id, rel: rel!, abs: docAbs, name }); return () => leaveView(vkey) }, [vkey, docAbs])   // eslint-disable-line react-hooks/exhaustive-deps
  const touched = () => { if (vkey) touchDoc(vkey) }
  const lastSeen = useRef<{ key: string; v: SeenLines } | null>(null)
  const onSeen = (v: SeenLines) => {
    lastSeen.current = { key: vkey, v }
    seeLines(vkey, { from: v.from, to: v.to, sec: sectionAt(heads, v.at) })
    if (v.sel !== undefined) pickText(vkey, v.sel && { ...v.sel, sec: sectionAt(heads, v.sel.from) })
  }
  useEffect(() => { const l = lastSeen.current; if (l && l.key === vkey) onSeen({ ...l.v, sel: undefined }) }, [heads, vkey])   // eslint-disable-line react-hooks/exhaustive-deps
  const colRef = useRef<HTMLDivElement | null>(null)
  const plain = doc?.kind === 'text' && (!isMd || !!doc.truncated || ro)
  useEffect(() => {
    if (!vkey || !plain) return
    const nth = (t: string, i: number) => t.slice(0, i).split('\n').length
    const on = () => {
      const box = colRef.current?.querySelector('.dbody'); if (!box) return
      const a = document.activeElement
      if (a instanceof HTMLTextAreaElement && box.contains(a)) { const { selectionStart: b, selectionEnd: e, value: t } = a; pickText(vkey, b === e ? null : { text: t.slice(b, e), from: nth(t, b), to: nth(t, e - 1) }); return }
      const s = document.getSelection(); if (!s?.anchorNode || !s.rangeCount || !box.contains(s.anchorNode)) return   // 문서 밖(입력칸)을 누른 것 — 고른 글을 풀지 않는다
      const r = s.getRangeAt(0), raw1 = r.startContainer === r.endContainer && r.startContainer.parentElement?.matches('pre.raw') ? r.startContainer.textContent ?? '' : ''
      pickText(vkey, s.isCollapsed ? null : { text: s.toString(), ...(raw1 ? { from: nth(raw1, r.startOffset), to: nth(raw1, r.endOffset - 1) } : {}) })
    }
    document.addEventListener('selectionchange', on)
    return () => document.removeEventListener('selectionchange', on)
  }, [vkey, plain])
  const hasPick = usePicked(vkey), grabbed = useRef<DocSel | undefined>(undefined)
  useJump(docAbs ? absKey(docAbs) : '', edApi)
  const dir = rootAbs ? tildePath(rootAbs.slice(0, rootAbs.lastIndexOf('/')) || '/', home) : dir0
  const copyRootPath = () => { if (rootAbs) void copyText(rootAbs).then((ok) => say(ok ? '경로를 복사했어요' : '복사를 못 했어요')) }
  /**
   * DL · 격리 틀 안 html 의 상대 링크 → 문서 칸 탭 (2026-12-08 Dave «바로 열리게 해줘» · `core/docLink.ts`).
   * 틀이 보낸 말은 **이 틀에서 온 것**이고 **사람이 틀을 누른 뒤**(틀에 초점)일 때만 받는다 — 틀 속 스크립트가 혼자 탭을 열지 못하게.
   * 경로는 `docLinkRel` 이 볼트 안으로만 푼다. 탭은 고정으로 연다 — 미리보기로 열면 대시보드 탭이 그 파일로 바뀌어 돌아갈 데가 없다.
   */
  const hRef = useRef<HTMLIFrameElement | null>(null)
  const htmlRel = doc?.kind === 'html' && rel ? rel : null
  useEffect(() => {
    if (!htmlRel) return
    const on = (e: MessageEvent) => {
      const f = hRef.current
      if (!f || e.source !== f.contentWindow || document.activeElement !== f) return
      const d = e.data as { fb?: unknown; href?: unknown } | null
      if (!d || d.fb !== 'open' || typeof d.href !== 'string') return
      const to = docLinkRel(bot.rel, htmlRel, d.href)
      if (to) docs.open(to, true); else say('이 링크는 볼트 밖이라 문서 칸에서 못 열어요')
    }
    window.addEventListener('message', on)
    return () => window.removeEventListener('message', on)
  }, [htmlRel, bot.rel, docs, say])
  /** UN · 제목 칸 — 제목이 곧 파일 이름이다. 치던 글을 먼저 저장하고 이름을 바꾼 뒤 그 문서로 갈아탄다(옛 이름으로 저장이 늦게 가지 않게) */
  const naming = useRef(false); const [bodyFocus, setBodyFocus] = useState('')
  const nameDoc = async (name: string, next: boolean) => {
    if (!rel || naming.current) return
    const cur = (rel.split('/').pop() ?? '').replace(/\.md$/i, ''); const want2 = name.trim().replace(/[/\\]/g, '-').replace(/\.md$/i, '')
    if (!want2 || want2 === cur) { if (next) edApi.current?.goToLine(1); return }
    naming.current = true
    try {
      edApi.current?.flush(); await chain.current.get(keyOf({ botId: bot.id, rel }))?.catch(() => {})
      const r = await api<{ rel: string }>(`/bots/${bot.id}/rename`, { body: { rel, name: `${want2}.md` } })
      if (next) setBodyFocus(r.rel)
      onFresh?.(r.rel); docs.replace(r.rel)
    } catch (e) { say(errText('이름을 못 바꿨어요', e)) } finally { naming.current = false }
  }
  /** UN · 이 문서의 체크박스 — todo.md 는 모든 줄이, 폴더 문서는 번호가 붙은 줄이 할 일이다. 루트와 폴더 밖 문서는 다루지 않는다 */
  const todoOf = bot.orchestrator || !doc || rootAbs ? '' : /^todo\.md$/i.test(doc.rel) ? 'list' : 'doc'
  const [when, setWhen] = useState<{ line: number; meta: LineMeta; at: Anchor } | null>(null); useEffect(() => setWhen(null), [rel])
  /** 이 문서를 클립보드로 — 화면에 보이는 것을 준다(글은 고치던 `draft`, 잘렸으면 그렇다고 말한다) */
  const copyDoc = () => {
    if (!rel || !doc) return
    if (doc.kind === 'text') { const t = draft || doc.text || ''; void copyText(t).then((ok) => say(ok ? (doc.truncated ? '보이는 데까지 복사했어요 (문서가 잘려 있어요)' : `문서를 복사했어요 · ${t.length.toLocaleString()}자`) : '복사를 못 했어요')); return }
    if (doc.kind === 'image') { void copyImageWhy(raw(rel), main ? `${bot.abs}/${rel}` : undefined).then((r) => say(r.ok ? '이미지를 복사했어요 — 메모·슬랙에 ⌘V' : r.why ?? '이 환경에서는 이미지 복사를 못 해요 — «이 기기에서 열기» 로 여세요')); return }
    void copyFiles(bot, [rel], { main, hostName, phone: !!phone, say })
  }
  const copyTitle = doc?.kind === 'text' ? '내용 복사' : doc?.kind === 'image' ? '그림 복사' : phone ? '공유…' : '파일 복사 — 카톡·Finder 에 ⌘V'
  return <div className={`col doc${hasPick ? ' picked' : ''}`} ref={colRef} style={{ flex: wide ? 3 : 1.15 }} onWheelCapture={touched} onPointerDownCapture={touched} onKeyDownCapture={touched}>
    {when ? <WhenMenu at={when.at} meta={when.meta} onClose={() => setWhen(null)} onSet={(m) => { setWhen((w) => (w ? { ...w, meta: { ...w.meta, ...m } } : w)); edApi.current?.setLine(when.line, (t) => setMetaLine(t, 0, m)) }} onDrop={todoOf === 'doc' ? () => edApi.current?.setLine(when.line, unmark) : undefined} /> : null}
    <div className="hdr" style={phone ? undefined : { paddingLeft: 10 }}>
      {/* AG · **좌상단은 네 화면이 같다** (2026-09-24 Dave: «왼쪽 위 폴더봇으로 가는 버튼이 문서와 다르다 · 통일») */}
      {phone ? <>{backTo ? <button className="tk-back pt-back" onClick={onBack}><Icon n="back" size={18} /><span className="el">{backTo}</span></button> : <button className="rb glassb" onClick={onBack} title="봇 목록"><Icon n="list" size={20} /></button>}<span className="ttl"><Mid s={name || '문서'} /></span><span className="sp" /></> : null}
      <div className="tabs" ref={tabsRef} onWheel={(e) => { const el = e.currentTarget; if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) el.scrollLeft += e.deltaY }}>{docs.tabs.map((t) => <button key={t.rel} data-rel={t.rel} className={`tab ${t.rel === docs.active ? 'on' : ''} ${t.pinned ? '' : 'pv'}`} onClick={() => docs.setActive(t.rel)} onAuxClick={(e) => { if (e.button === 1) { e.preventDefault(); docs.close(t.rel) } }} onDoubleClick={() => docs.pin(t.rel)} title={isOverviewRel(t.rel) ? '이 폴더의 개요 한 장' : t.rel}>{rootOutAbs(root, bot.abs, t.rel) ? <span className="rdot" title="루트 밖" /> : null}{isOverviewRel(t.rel) ? '개요' : t.rel.split('/').pop()}<span className="x" onClick={(e) => { e.stopPropagation(); docs.close(t.rel) }}><Icon n="x" size={9} /></span></button>)}{!phone && onNew ? <button className="ib tnew" data-newdoc onClick={onNew} title="새 문서 (⌘E)" aria-label="새 문서"><Icon n="plus" size={13} /></button> : null}</div>
      {phone && onNew ? <button className="rb glassb" data-newdoc onClick={onNew} title="새 문서" aria-label="새 문서"><Icon n="plus" size={20} /></button> : null}
      <div className="acts"><button className={`ib ${wide ? 'on' : ''}`} onClick={onWide} title={wide ? '원래대로 (⎋)' : '넓게'} aria-pressed={wide}><Icon n="expand" size={13} /></button><button className="ib" onClick={onHide} title="문서 열 접기 (⌘⇧D)"><Icon n="x" size={13} /></button></div>
    </div>
    {rel && !ovw ? <div className="dtb"><span>{dir}</span><span>/</span><span className="nm">{name}</span>{rootOut ? <span className="scp root" title={`${hostName || '이 맥'} · ${rootAbs}`}>루트 밖</span> : outside ? <span className="scp out" title={`볼트 기준: ${vaultRel}`}>폴더 외</span> : null}{!main && lcfg && lcfg.openMode !== 'sync' ? <span className="scp copy" title="이 기기에서 «열기» 를 누르면 메인에서 받은 사본을 열어요 — 고쳐도 되돌아가지 않아요">사본</span> : null}
      <span className="r">
        {sibs.length > 1 ? <><button className="nb" onClick={() => docs.replace(sibs[(idx - 1 + sibs.length) % sibs.length])}><Icon n="back" size={10} /></button><span className="pos">{idx + 1} / {sibs.length}</span><button className="nb" style={{ transform: 'scaleX(-1)' }} onClick={() => docs.replace(sibs[(idx + 1) % sibs.length])}><Icon n="back" size={10} /></button></> : null}
        {/* 모드가 없으니 알릴 상태도 없다 — 저장 중·실패일 때만 한 마디. ⛔ 「편집 중」 배지를 다시 만들지 마라 */}
        {saveSt === 'saving' || saveSt === 'fail' ? <span className={`st ${saveSt === 'fail' ? 'err' : ''}`}>{saveSt === 'saving' ? '저장 중' : '저장 실패'}</span> : null}
        {/* 🔴 **외부로 열기는 메뉴 밖에 둔다** (2026-09-13 Dave) — 문서를 보다가 «진짜 앱에서 열자» 는
            생각은 자주 들고, 그때마다 ⋯ 를 거치면 두 번 누르게 된다. ⚠ 여는 주체는 언제나 호스트라
            원격이면 이름이 「메인 맥에서」 로 바뀐다. */}
        {/* 목차 (B4) — 제목이 둘 이상일 때만 나온다. 하나짜리 문서에 목차는 자리만 먹는다 */}
        {heads.length > 1 ? <button className={`ib tocb ${toc ? 'on' : ''}`} title="목차" onClick={() => setToc(!toc)}><Icon n="list" size={13} /></button> : null}
        {/* 🔴 **복사는 메뉴 밖에도 둔다** (2026-10-19 Dave: «문서 상단에도 클립보드 복사가 있으면 좋겠어»).
            글 문서는 글 전체, 그림은 그림, 나머지(PDF 등)는 파일째 — 파일 목록의 ⌘C 와 같은 길(`copyFiles`)이라 카톡·Finder 에 ⌘V 로 붙는다 */}
        {doc ? <button className="ib copyb" title={copyTitle} onClick={copyDoc}><Icon n="copy" size={13} /></button> : null}
        <button className="ib openb" title={main ? '기본 앱으로 열기' : '이 기기에서 열기'} onClick={openHere}><Icon n="open" size={13} /></button>
        <span style={{ position: 'relative' }}><button className="ib" title="더 보기" onClick={(e) => setMenu(menu ? null : anchorOf(e.currentTarget, { right: true }))}><Icon n="more" size={13} /></button>
            {menu ? <Float at={menu} onClose={() => setMenu(null)}><div style={{ display: 'contents' }} onClick={() => setMenu(null)}>{phone && heads.length > 1 ? <button onClick={() => setToc(!toc)}><Icon n="list" size={13} /><span>목차</span></button> : null}<button onClick={() => onAttach(rel)}><Icon n="plus" size={13} /><span>첨부로 보내기</span></button>
              {/* MT · 2026-12-10 Dave «쓸데없는 메뉴가 너무 많아» — 봇에게 말하기 · 경로 복사 · 이 기기에서 열기 · 내려받기 · 새 창은 뺐다.
                  열기 · 목차 · 내용 복사는 바로 위 도구줄 단추가 한다(폰은 그 단추가 없어 목차 · 내용 복사가 여기 남는다). 그 단추가 없는 좁은 맥 창에서만 여기 남는다. 폰은 Finder 가 없어 «바깥으로 열기…» 시트 하나다(내려받기 · 링크 복사가 그 안에 있다). */}
              {!phone || onMac ? <button onClick={() => void openOnThisDevice(bot, rel, 'reveal', { main, hostName, phone: !!phone, say })}><Icon n="folder" size={13} /><span>Finder에서 열기</span>{onMac ? null : <span className="k">내려받기</span>}</button> : null}
              {phone && onMac ? <button onClick={openHere}><Icon n="open" size={13} /><span>{main ? '기본 앱으로 열기' : '이 기기에서 열기'}</span></button> : null}
              {/* OL · 폰 — 다른 앱으로 · 내려받기 · 링크 복사 · Safari 를 한 시트로 (2026-11-04 Dave) */}
              {phone && !onMac ? <button onClick={() => openSheet({ kind: 'file', bot, rel })}><Icon n="up" size={13} /><span>바깥으로 열기…</span></button> : null}
              <hr /><button onClick={() => docs.pin(rel)}><Icon n="doc" size={13} /><span>탭 고정</span><span className="k">더블클릭</span></button>
              {/**
                * 🔴 **AR · 글 전체 복사** (2026-09-24 Dave: *«모바일에서 … 텍스트 문서 내용 전체 복사 기능이 없어»*).
                *    종전 메뉴에는 **「경로 복사」만** 있었다 — 경로는 맥에서나 쓸모가 있고, 폰에서 남에게 보낼 때
                *    필요한 것은 **글 자체**다. 손으로 긁는 수밖에 없었는데 긴 문서에서는 사실상 불가능하다.
                * ⚠ 화면에 보이는 것을 준다 — 고치는 중이면 **고치던 글(`draft`)**, 아니면 저장된 글.
                * ⚠ 잘린 문서(`truncated`)면 그렇다고 말한다 — 다 복사한 것처럼 보이면 안 된다.
                */}
              {phone && doc?.kind === 'text' ? <button onClick={copyDoc}><Icon n="copy" size={13} /><span>내용 복사</span></button> : null}
              {doc?.kind === 'text' ? <button onClick={() => setPrintHtml(renderMarkdown(draft || doc.text || ''))}><Icon n="file" size={13} /><span>PDF 로 저장</span></button> : null}
              {/* 🔴 **읽기 편한 크기는 사람의 성질이다** (B9) — 문서마다 따로 두지 않고 이 기기에 남긴다.
                  ⚠ 폭은 «넓게»(문서 열을 키우는 것)와 다른 일이다 — 이건 **글줄 길이**다. 기본은 창 너비에 맞춤, «좁게» 는 한 줄 58자. */}
              {/* MA · 2026-12-10 — 크기와 폭은 글 편집기만 읽는다. 그림 · 웹페이지 · PDF · 코드 원문에서는 눌러도 바뀌는 것이 없어 안 보인다. 폰은 화면이 글줄보다 좁아 «글 폭» 이 없다 */}
              {doc?.kind === 'text' && isMd ? <><hr />{doc.truncated || ro ? null : <div className="mrow"><span>글자 크기</span><button className="mb" onClick={(e) => { e.stopPropagation(); setFs((v) => Math.max(11, +(v - 0.5).toFixed(1))) }}>−</button><b className="mono">{fs}</b><button className="mb" onClick={(e) => { e.stopPropagation(); setFs((v) => Math.min(22, +(v + 0.5).toFixed(1))) }}>＋</button></div>}
                {phone ? null : <div className="mrow docw" onClick={(e) => e.stopPropagation()}><span>글 폭</span><Seg value={docW} label="글 폭" options={[['fit', '맞춤'], ['slim', '좁게']] as const} onChange={setDocW} /></div>}</> : null}</div></Float> : null}</span>
      </span></div> : null}
    {rootOut && rel && rootAbs ? <div className={`outband root ${phone ? 'ph' : ''}`}>
        <span className="p"><span className="k">루트 밖 문서</span> · {hostName || '이 맥'}에만 있음 · {rootEdit[editKey] ? '고치는 중 — 저장할 때마다 이전 판을 남겨요' : '읽기만'}{phone ? <br /> : ' · '}<span className="mono">{tildePath(rootAbs, home)}</span></span><span className="sp" />
        {doc && (doc.kind === 'text' || doc.kind === 'canvas') && !doc.truncated && !rootEdit[editKey] ? <button className="btn" onClick={() => { setRootEdit((m) => ({ ...m, [editKey]: true })); say(`고치기를 켰어요 — 저장할 때마다 이전 판을 ${hostName || '맥'}에 남겨요`) }}>고치기</button> : null}
        <button className="btn" onClick={copyRootPath}>경로 복사</button>
      </div>
    : outside && rel ? <div className="outband"><Icon n="folder" size={12} /><span className="p">폴더 외 문서 · <span className="mono">{vaultRel}</span> · 읽기만</span><span className="sp" />{bot.repo ? <span className="h">참조 폴더는 하나뿐이에요 (지금: {bot.repo.split('/').pop()})</span> : <button className="btn" onClick={() => void addRepo()}>이 Folderbot 에 참조 폴더로 추가</button>}{repoMsg ? <span className="h">{repoMsg}</span> : null}</div> : null}
    {printHtml ? createPortal(<div className="printdoc md" dangerouslySetInnerHTML={{ __html: printHtml }} />, document.body) : null}
    {/* 🔴 BF · 충돌 — 저장하려던 사이 다른 곳(봇·다른 기기)이 먼저 바꿨다. 원본은 그대로, 내 글은 옆 «충돌 사본» 에 있다.
        고르기 전까지 매번 연다(다른 기기에서 열어도 뜬다 — 호스트 장부). 고르지 않은 사본은 7일 뒤 호스트가 휴지통에 넣는다. */}
    {doc?.clashes?.length ? <div className="dbanner clash"><span className="dot wait" /><span>충돌 — 다른 곳에서 먼저 바뀌어, 내 글은 <b>{doc.clashes[0].split('/').pop()}</b> 에 따로 저장했어요{doc.clashes.length > 1 ? ` (사본 ${doc.clashes.length}개)` : ''}</span>
        <button onClick={() => docs.open(doc.clashes![0], true)}>사본 열기</button><button onClick={() => void resolveClash(doc.clashes![0], 'mine')}>내 글로 바꾸기</button><button onClick={() => void resolveClash(doc.clashes![0], 'theirs')}>지금 파일 유지</button></div>
      : botTouched ? <div className="dbanner"><span className="dot run" /><span>봇이 {fmtTime(botTouched)} 고침</span><button onClick={() => setBotTouched(null)}>닫기</button></div> : null}
    {!rel ? <div className="empty">오른쪽 파일에서 열거나, 세션의 파일 칩을 누르세요</div>
      : ovw ? (ov ? <OverviewPage bot={bot} tick={ov.tick} askOn={ov.askOn} onAsk={ov.onAsk} onOpenFile={(r) => docs.open(r, true)} onTalk={ov.onSay} go={ov.go} phone={phone} /> : <div className="empty">개요는 폴더 봇에서만 열려요</div>)
      : err ? <div className="empty">{err}</div>
      : !doc ? <div className="dbody"><div className="skel" style={{ width: '60%', marginBottom: 10 }} /><div className="skel" style={{ width: '85%', marginBottom: 10 }} /><div className="skel" style={{ width: '70%' }} /></div>
      : doc.kind === 'locked' ? <div className="dbody"><div className="lockcard"><svg width="22" height="22" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"><rect x="3.5" y="7" width="9" height="6.5" rx="1.2" /><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" /></svg><b>열지 않는 파일이에요</b><span>열쇠·비밀번호가 드는 자리(<code>~/.ssh</code> · <code>~/.config/secrets</code> · 키체인 · <code>.env</code> · <code>.pem</code> 등)는 루트 밖이어도 내용을 보내지 않아요.</span></div></div>
      : doc.kind === 'text' ? (isMd && !doc.truncated && !ro
        ? <div className={`dbody edit md-edit ${fresh === rel ? 'fresh' : ''}`} style={{ ['--docfs' as string]: `${fs}px`, ['--docw' as string]: docwVar }}>
            {fresh === rel ? <DocTitle key={rel} rel={doc.rel} onDone={(name, next) => void nameDoc(name, next)} /> : null}
            {/* 목차 — 왼쪽에 붙는다. ⚠ 편집기와 **형제**로 둔다: 안에 넣으면 CodeMirror 가 제 DOM 으로 알고 지운다 */}
            {toc && fresh !== rel && heads.length > 1 ? <nav className="dtoc">{heads.map((h) => <button key={`${h.line}`} className={`l${h.level}`} onClick={() => edApi.current?.goToLine(h.line)} title={h.text}>{h.text}</button>)}</nav> : null}
            {/* 🔴 마크다운은 **서식이 보이는 채로** 읽고 그대로 고친다 — 보기/편집이 한 화면이다.
                원문 textarea 는 마크다운이 아닌 텍스트에만 남는다 — 코드·설정 파일은 서식이라는 게 없어서
                원문이 곧 정답이다.
                ⚠ 편집기는 **지연 로드**한다: 문서를 한 번도 안 연 폰이 마크다운 파서를 받으면 안 된다. */}
            <Suspense fallback={<div className="dbody"><div className="skel" style={{ width: '70%' }} /></div>}>
              {/* ⛔ `key` 를 빼지 마라 — 문서(**봇+파일**)마다 편집기를 따로 둬야 떠날 때의 저장이 옛 문서로 간다
                  (되돌리기 기록이 문서를 넘나드는 것도 함께 막는다). BF · 종전 `key={rel}` 은 봇만 바꾸면(같은 state.md)
                  편집기가 그대로 남아 옛 봇의 글을 새 봇의 파일에 냈다. 저장 주소도 화면이 아니라 이 문서(`doc`)에서 온다. */}
              <MdEditor key={keyOf(doc)} value={doc.text ?? ''} onChange={(v) => { setDraft(v); dirtyRef.current = true }} onCommit={(t) => void saveTo({ botId: doc.botId, rel: doc.rel }, t)} onOpen={(target) => void openCite(target)} look={lookCite} cite={citeApi} hint="바로 쓰세요. [] 는 할 일, @ 는 다른 문서예요" todo={todoOf} onTodo={(line, meta, el) => setWhen({ line, meta, at: anchorOf(el, { gap: 4, right: true }) })} rawUrl={(p) => (/^(https?:|data:)/.test(p) ? p : `${raw(imgRel(p))}&from=${encodeURIComponent(doc.rel)}`)} bar={phone}
                files={wikiFiles} onPasteImage={pasteImage} onReady={(a) => { edApi.current = a; takeJump(keyOf(doc), a); takeJump(absKey(docAbs), a); if (bodyFocus && bodyFocus === doc.rel) { setBodyFocus(''); requestAnimationFrame(() => a.goToLine(1)) } }} pos={linePos} onPos={(p) => writePos(keyOf(doc), p)} onView={onSeen} />
            </Suspense>
          </div>
        : doc.truncated || ro
          ? <div className="dbody" key={keyOf(doc)} ref={pxRef} style={{ ['--docw' as string]: docwVar }}>{isMd ? <Md text={doc.text ?? ''} /> : <pre className="raw">{doc.text}</pre>}{doc.truncated ? <div style={{ color: 'var(--t3)', fontSize: 12, marginTop: 12 }}>큰 파일이라 앞부분만 보여요 — 그래서 여기서는 못 고쳐요</div> : null}</div>
          : <div className="dbody edit"><textarea key={keyOf(doc)} ref={pxRef} value={draft} onChange={(e) => typeRaw({ botId: doc.botId, rel: doc.rel }, e.target.value)} spellCheck={false} /></div>)
      : doc.kind === 'canvas' ? <div className="dbody cvswrap">
          {/* Obsidian 의 `.canvas` — 보기만이 아니라 **고치기까지** (2026-09-13 Dave 확정) */}
          <Suspense fallback={<div className="dbody"><div className="skel" style={{ width: '70%' }} /></div>}>
            <Canvas key={keyOf(doc)} text={doc.text ?? ''} onCommit={(t) => { setDraft(t); void saveTo({ botId: doc.botId, rel: doc.rel }, t) }} onOpenFile={(f) => docs.open(f)} raw={(f) => raw(f.replace(/^\.\//, ''))} readOnly={!!doc.truncated || ro} />
          </Suspense>
        </div>
      : doc.kind === 'image' ? <div className="dbody imgbody"><ImageView src={rawV(rel)} alt={name} onCopy={phone ? copyDoc : undefined} /></div>
      : doc.kind === 'html' ? <div className="dbody htmlv">
          {/* 🔴 **샌드박스 안에서 그린다.** 에이전트가 만든 리포트를 앱 안에서 그대로 보되,
              그 안의 스크립트가 볼트를 읽거나 우리 화면을 만지지 못하게 가둔다.
              ⛔ `allow-same-origin` 을 주지 않는다 — 주는 순간 샌드박스가 사실상 없는 것과 같다. */}
          <div className="hbar"><span className="dots"><i /><i /><i /></span><span className="addr mono">{rel.split('/').pop()}</span></div>
          <iframe ref={hRef} key={rel} className="hframe" sandbox="allow-scripts allow-popups" src={`${rawV(rel)}&nav=1`} title={rel} />
        </div>
      : doc.kind === 'pdf' ? <iframe className="dbody" style={{ padding: 0, border: 0, background: '#fff' }} src={`${rawV(rel)}#view=FitH`} />
      /* 영상·음성 (2026-11-12) — 종전에는 «미리보기 없음» 이었다. 원본 응답이 조각(Range)을 주므로 넘겨 보기가 된다 · 폰은 `playsInline` 이 없으면 전체 화면으로 튄다 */
      : doc.kind === 'video' ? <div className="dbody mediabody"><video key={raw(rel)} className="dvideo" src={raw(rel)} controls playsInline preload="metadata" /></div>
      : doc.kind === 'audio' ? <div className="dbody mediabody"><div className="daudio"><span className="nm">{name}</span><audio key={raw(rel)} src={raw(rel)} controls preload="metadata" /></div></div>
      : <div className="empty nopv">미리보기 없음 · {name} · {doc.size} bytes<button className="btn primary" onClick={openHere}>외부에서 열기 ↗</button><a href={raw(rel)} target="_blank" rel="noreferrer" className="btn">새 창에서 열기</a></div>}
    {phone && rel && !ovw ? <div className="dfoot">{sibs.length > 1 ? <><button className="rb" title="이전 문서" onClick={() => docs.replace(sibs[(idx - 1 + sibs.length) % sibs.length])}><Icon n="up" size={18} /></button><span className="pos">{idx + 1} / {sibs.length}</span><button className="rb" title="다음 문서" onClick={() => docs.replace(sibs[(idx + 1) % sibs.length])}><Icon n="chevd" size={18} /></button></> : null}<button className="talk" onPointerDown={() => { grabbed.current = pickedText(vkey) }} onClick={() => { if (!onTalk || doc?.kind === 'image') { onAttach(rel); return } talkAbout(vkey, pickedText(vkey) ?? grabbed.current); onTalk() }}>{hasPick ? '고른 글로 말하기' : '이 문서로 말하기'}</button></div> : null}
  </div>
}
