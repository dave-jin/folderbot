import { Fragment, createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useEsc } from './esc'
import { COL_MAX, COL_MIN, STRIP_W, colDivs, colKeys, fitCols, tabOrder, type ColKey } from '../core/columns'
import { gripLabel, keyCol, orderVars, startColDrag } from './colDrag'
import type { Bot, ChatItem, NotifyEvent, PermissionMode, PermissionRequest, RoutineDef, SessionInfo, SessionState, SlashCmd, TodoItem } from '../core/types'
import { api, setToken, token, uploadFile } from './api'
import { FILL_BLOCK, cleanAsk, joinFill } from '../core/deepAsk'
import { ClipGhost } from './ClipGhost'
import { cleanDraft, draftSid, fitDraft, isEmptyDraft, pickStart, sameDraft, shouldAdopt, type Draft, type DraftAtt } from '../core/draft'
import { FolderBot, Icon, Mid, moodOf } from './FolderBot'
import { holdHeader, holdLine, holderOf, type Holder } from '../core/waiting'
import { cliNeedsUpdate, cliVersionShort, cliUpdateLine } from '../core/cliUpdate'
import { docKey, pendingDoc } from '../core/docReq'
import { notePlain } from '../core/mdPlain'
import { AskHost, ConfirmHost, DiffHost, FolderPicker, Md, NotifyCenter, chipMark, Onboarding, Pairing, RoutineSheet, Settings, preloadDirIndex, askConfirm, showDiff, useToast, type Say } from './Sheets'
import { AgentPickHost, pickAgent } from './AgentPick'
import type { SecId } from './Settings'
import { VendorMark } from './Brand'
import { ColorHost, pickColor } from './ColorPick'
import { DueHost, editDue } from './DueEdit'
import { MacOthers, MacSwitcher } from './MacSwitcher'
import { Float, anchorOf, type Anchor } from './Float'
import { DocPane, preloadEditor, useDocs } from './Doc'
import { Search } from './Search'
import { Cleanup } from './Cleanup'
import { Routines, useRoutineCounts } from './Routines'
import { WaitBand, DoneBand, RunBand, ContextLine, ContextPage } from './Context'
import { FocusBar, FocusHost, FocusLeft, openFocusStart, useFocusIdle, useFocusMode } from './Focus'
import { ymd as dayOf } from '../core/due'
import { TodayRail, useToday } from './Today'
import { FolderTime, TaskHost, ctxOf, seedOf, useTodo, type TaskOpen } from './TaskKit'
import { usePasteTo } from './TaskDetail'
import { keyOf, useUndoKey } from './dayParts'
import { Planner } from './Planner'
import { todayLeft } from '../core/tasks'
import { useNote } from './Note'
import { FindPage, type OpenHit } from './Find'
import { askJump } from './jump'
import { INBOX_ID } from '../core/day'
import type { TaskRow } from '../core/tasks'
import { findFolders, pillEnter } from '../core/home'
import { FolderSheet } from './Manage'
import { CurFolder, FolderFind, Hit, RailSortBtn, findCands, useFolderFind } from './LeftRail'
import { Elapsed, Panel, RailFiles, type TodoLook } from './Panel'
import { answerAt, buildRows, markAt, rowId } from '../core/chatRows'
import { mediaKind } from '../core/media'
import { Asked, Made, Proc, Shots } from './Turn'
import { splitAttach } from '../core/attach'
import { attName, attachTail, dropChip, freeName, isPicAtt, mendDraft, pasteName, picNos, type Span } from '../core/attachPlace'
import { peelDocRef, refFits, withDocRef, type DocRef } from '../core/docRef'
import { absKey, CiteChip, Cited, citeLine, citeWords } from './Cite'
import { citeOf, keepViews, markAuto, moveOff, newSid, sentCite, touchDoc, viewKey, type CiteAt } from './docView'
import { chipParts } from '../core/chipName'
import { InlineInput, type InlineInputHandle } from './InlineInput'
import { norm, scoreName } from '../core/search'
import { fmtTime, useStore } from './store'
import { cacheWriter } from './cache'
import { ACT_ICON, FOLDER_SWIPE, type SwipeAct } from './swipe'
import { CopyProgressHost } from './fileCopy'
import { OpenSheetHost } from './openSheet'
import { attachRoom } from '../core/attach'
import { applyViewport, planViewport } from '../core/viewport'
import { canStartSwipe, dragProgress, fromLeftEdge, lockOf, scrollableEats, stageOf, swipeVerdict } from '../core/drawer'
import { curOf, dismiss, goTo, navInit, type Nav, type Page } from '../core/navstack'
import { botUnread, openAnchor, shouldMarkRead, unreadCount, MOOD_RANK, recentDone, type BotMood } from '../core/unread'
import { autoKind, openSessionOf, sessArea, takeoverMode } from '../core/autoArea'
import { askBadge } from '../core/askMark'
import { AskChip, AskStrip, askOpened } from './askUi'
import { watchPushOpen } from './pushOpen'
import { AlarmCard } from './AlarmCard'
import { chatPhase, nextPhaseIn, type ChatPhase } from '../core/loadPhase'
import { clampDockOffset, isDockDrag, readDockOffset } from '../core/dock'
import { tabActive } from '../core/tabbar'
import { activePreview, askReply, monoText, sameText, type AskQuestion, type PreviewBlock } from '../core/askPreview'
import { AskDone, askDoneOf } from './AskDone'
import { SwipeRow } from './SwipeRow'
import { botDueChip, byDue } from '../core/botName'
import { LocalOpenHost, localBridge, openOnThisDevice, useLocalSettings } from './localOpen'
import { BridgeRail, BridgeSide, BridgeThread } from './Bridges'
import type { PeerView } from '../core/bridgeView'
import { clock } from '../core/timeText'
import { OVERVIEW_REL, withAskRef, type AskRef } from '../core/overviewPage'
import { botRelOf } from '../core/paths'
import { relFrom } from '../core/outside'
import { ICON_PX, useIconSize, useTheme } from './theme'
import { UsageCard, colorLeft, useUsage } from './Usage'
import { PermGate, usePerms } from './Perms'
import { Palette } from './Palette'
import { startSession } from './newSession'
import { Dot, GiveCtx, useGiving } from './TaskSess'
import { SheetCtx } from './Sheet'
import { TIDY } from './PhoneTodo'
import { OrchMenu, SyncDot, firstSess } from './Sessions'
import { STATE_LABEL, stateOf } from '../core/taskSess'
import { ofOrch } from '../core/loose'
import { findChips } from '../core/chipFind'
import { MODES, effortLabel, effortsFor, fmtK, hardRefreshModels, modeLabel, modelLabel, modelsFor, moreModelsFor, onModels, refreshModels } from './consts'
import { rulesLabel } from '../core/permPolicy'
import { CODEX_SANDBOX, DEFAULT_EFFORT, DEFAULT_MODEL, sameModel} from '../core/agents'
import { cronFromText, routineName } from '../core/routineText'
import { BARE_URL_RE, faviconHost } from '../core/favicon'
import { workLabel, workMood } from '../core/work'
import { GLOBE, faviconNow, onFavicon } from './favicons'
import { hoverRef } from './previews'
import { copySay } from './clip'
import { SubDetail, TaskPop, TaskSheet, stopOneTask, subItemIds, useTasks } from './Tasks'
import { DeskNewTopic, PhoneNewBtn, SessionSheet, SessionStrip } from './SessionStrip'
import { CompactLine, GoCtx, PrevTopicLine, ReturnChip, TaskCard, setRet, useRetShown } from './OneThread'
import { isBotSend, isCompactLine, laterSends, prevTopic } from '../core/oneThread'
import { resultPreview } from '../core/bgTasks'
import { steerVerdict } from '../core/steer'
import { nextWaiting, waitingOrder } from '../core/sessionTabs'
import { errText } from './errText'
import { fitArea, revealAreaCaret } from './areaFit'
import { usePresent } from './present'
import { permLinePlain, presentOn, setPresent } from '../core/present'

type Tool = Extract<ChatItem, { kind: 'tool' }>
type Sub = Extract<ChatItem, { kind: 'subagent' }>
/**
 * AP2 · 이 창에서 시작한 올리기의 끝 — 올리는 동안 다른 세션으로 갔다 와도 결과를 잃지 않는다. 창을 새로 열면 비고, 그때 남아 있는 «올리는 중» 은 끝날 일이 없다.
 * `blobs` 는 이 창에서 만든 미리보기 주소 — 창이 바뀌면 죽은 주소라 초안에서 읽을 때 거른다(종전에는 깨진 그림이 섰다)
 */
const upJobs = new Map<string, Att | 'going' | null>(), blobs = new Set<string>()
const mendAtts = (text: string, list: Att[]) => mendDraft(text, list.map((a) => (a.thumb?.startsWith('blob:') && !blobs.has(a.thumb) ? { ...a, thumb: undefined } : a)), (k) => upJobs.get(k))
type Att = { rel: string; abs: string; dir?: boolean; uploaded?: boolean; name?: string; uploading?: boolean; /** N-3 · 올리는 진행(%) · 미리보기 · 크기 */ pct?: number; thumb?: string; size?: number }
/** 이 기기가 마지막에 보던 폴더·세션 — 앱을 다시 켤 때 그 자리로 돌아간다 */
const LAST_KEY = 'fb:last'
const stateDot = (st?: string) => (st === 'running' ? 'run' : st === 'awaiting_input' ? 'wait' : st === 'error' ? 'err' : 'none')

function useHash(): [Record<string, string>, (p: Record<string, string>) => void] {
  const parse = () => Object.fromEntries(new URLSearchParams(location.hash.slice(1)))
  const [h, setH] = useState<Record<string, string>>(parse)
  useEffect(() => { const f = () => setH(parse()); window.addEventListener('hashchange', f); return () => window.removeEventListener('hashchange', f) }, [])
  /**
   * ⛔ **AQ · 「뒤로가기를 가로채는 덫」은 놓지 않는다** (2026-09-24 실측으로 폐기).
   *    `popstate` 로 되돌리는 안전장치를 넣어 봤더니 **정상 이동까지 되돌렸다** — 같은 문서 안의 이동
   *    (알림 딥링크·`#` 링크·주소창 이동)도 `popstate` 를 쏘기 때문이다. 실측: `#bot=…` 로 들어가자마자
   *    덫이 주소를 지워 **봇 목록으로 튕겼다**(`view:list · hash:""`). 알림에서 그 대화로 가는 길이 깨질 자리였다.
   * ⇒ 막는 방식은 하나로 간다 — **기록을 아예 안 쌓는다**(`useHash` · 토큰 떼기 · 셸 딥링크 셋 다).
   *    쌓이는 곳이 없으면 뒤로 갈 곳도 없고, 덫이 필요 없다. 검사가 `history.length` 로 그것을 잠근다.
   */
  /**
   * 🔴 **AO · 화면을 옮겨도 «페이지 기록» 을 쌓지 않는다** (2026-09-24 Dave: *«왼쪽 혹은 오른쪽으로 쓸기에서
   *    이전 혹은 다음 페이지로 이동하는 기능이 여전히 남아 있어. 이거 없애기로 했는데»*).
   *
   * 앱 안의 가로 쓸기는 이미 **봇 목록 하나**로 줄였는데(AD·AH·AI) 데스크톱에서는 그게 아니었다 —
   * **맥 트랙패드의 두 손가락 쓸기는 시스템이 주는 «뒤로/앞으로»** 이고, 그건 우리 손짓 코드를 거치지 않는다.
   * 걷어 갈 것이 있었던 이유는 `location.hash = …` 가 **옮길 때마다 기록을 한 칸씩 쌓았기** 때문이다
   *    (실측: 봇 하나 옮기자 `history.length` 2 → 3).
   * ⇒ **쌓지 않는다.** 같은 자리에 덮어쓰면 걷어 갈 기록이 없어 쓸기가 아무 일도 못 한다 —
   *    손짓을 막는 것이 아니라 **갈 곳을 없애는** 쪽이라, 트랙패드·마우스·⌘[ 어디로 와도 똑같이 조용하다.
   * ⚠ `replaceState` 는 `hashchange` 를 **안 쏜다** — 그래서 상태를 여기서 직접 민다(안 그러면 화면이 안 바뀐다).
   * ⚠ 주소는 그대로 둔다 — 딥링크(알림 → 그 대화)와 «마지막에 보던 자리» 복원은 주소를 읽으므로 그대로 산다.
   */
  return [h, (p) => {
    const next = new URLSearchParams(p).toString()
    if (next === location.hash.replace(/^#/, '')) return
    history.replaceState(null, '', next ? `#${next}` : location.pathname + location.search)
    setH(parse())
  }]
}
function useMedia(q: string): boolean { const [m, setM] = useState(() => window.matchMedia(q).matches); useEffect(() => { const mq = window.matchMedia(q); const f = () => setM(mq.matches); mq.addEventListener('change', f); return () => mq.removeEventListener('change', f) }, [q]); return m }
/** 폰 키보드 — visualViewport 가 창보다 훨씬 낮아지면 열린 것 */
/**
 * 키보드 — 루트(#root)를 **시각 뷰포트**(visualViewport)에 맞춘다 (`--vvh`·`--vvt`, 폰 CSS 가 읽는다).
 * iOS 는 키보드가 뜨면 레이아웃 뷰포트를 줄이기도(브라우저), 안 줄이기도(홈화면 앱·iOS 26) 하고, 닫힌 뒤
 * 안 돌려주기도 한다(하단 띠). 종전의 «innerHeight − vv.height 만큼 컴포저를 올린다» 는 레이아웃 뷰포트가
 * 안 줄 때만 맞았고, v14 의 «100vh 고정» 은 반대로 키보드 아래에 컴포저를 묻었다(2026-09-13 Dave 스크린샷).
 * 시각 뷰포트만이 언제나 «지금 보이는 만큼» 이다 — 그 높이를 루트 높이로 쓰면 컴포저는 늘 키보드 바로 위다.
 * 열림 판정은 «입력칸에 포커스 + 최대 높이보다 140px 이상 줄었다» — 창 크기 조절·회전을 키보드로 착각하지 않는다.
 */
function useKeyboard(): boolean {
  const [kb, setKb] = useState(false)
  useEffect(() => {
    const vv = window.visualViewport; if (!vv) return
    /**
     * 키보드가 **열렸을 때만** 시각 뷰포트 높이를 쓴다(`--vvh`). 닫히면 값을 지워 CSS 의 `100dvh` 로 돌아간다.
     * 🔴 종전에는 «본 적 있는 최대 높이»를 기억해 썼는데, 한 번이라도 크게 잡히면(주소창·회전·부분 스크롤)
     *    루트가 화면보다 커져 **컴포저가 화면 밖으로 밀려났다**(2026-09-13 Dave 스크린샷). 최대값은 지어낸 숫자다 —
     *    닫힌 상태의 정답은 브라우저가 아는 `100dvh` 이고, 열린 상태의 정답만 시각 뷰포트다.
     */
    /**
     * 🔴 **누르는 동안에는 «닫힘» 을 미룬다** (2026-12-08 · TP 스모크가 잡았다 · 고치기 전 판에서도 재현).
     * 키보드가 떠 있을 때 대화 속 단추(미니 창 열기 등)를 누르면 누르는 순간 초점이 단추로 옮겨 `kb` 가 풀리고,
     * 숨어 있던 머리줄(44px)이 돌아오며 대화가 밀려 **손을 뗀 자리가 단추 밖**이 됐다 — 누름이 삼켜졌다.
     * 그래서 손가락(포인터)이 눌린 동안 들어온 «입력 중 아님» 판정은 손을 뗄 때 다시 잰다.
     */
    let down = false; let deferred = false
    const pd = () => { down = true }
    const pu = () => { down = false; if (deferred) { deferred = false; setTimeout(f, 0) } }
    const f = () => {
      const ae = document.activeElement as HTMLElement | null
      const editing = !!ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.isContentEditable)
      if (!editing && down) { deferred = true; return }
      /**
       * 🔴 **문턱으로 «열렸나» 를 판정하지 않는다** (2026-09-13, 3차 사고에서 배운 것).
       * 종전에는 «키보드가 N px 이상 먹었을 때만» 루트를 시각 뷰포트에 맞췄다. 그 판정이 두 번 틀렸다 —
       * ① offsetTop 을 빼던 식(2차) ② 레이아웃 뷰포트까지 함께 줄어드는 판(iOS 26 · Android)에서는
       *    innerHeight − vv.height 가 0 이라 «닫혔다» 로 떨어졌고, 그러면 루트가 100dvh 로 돌아가는데
       *    그 dvh 가 키보드를 반영하지 않아 **대화가 키보드 위로 안 올라왔다**(Dave 3차 스크린샷).
       *
       * 정답은 문턱이 아니라 **입력 중이냐** 하나다. 입력 중이면 보이는 영역이 곧 시각 뷰포트이고,
       * 키보드가 닫혀 있었다면 vv.height 가 곧 화면 높이라 100dvh 와 같은 값이 된다 — 해가 없다.
       * 입력 중이 아닐 때만 값을 지워 `100dvh` 로 돌아간다(iOS 가 높이를 덜 돌려줘도 아래 띠가 안 생긴다).
       */
      /**
       * 🔴 계산은 core/viewport.planViewport **한 함수** (I-2 · O · P-4). `position:fixed` 인 것들(시트·백드롭)은 레이아웃 뷰포트
       *    바닥에 붙으므로 키보드가 먹은 높이를 `--kbh` 로 내보낸다(스모크가 «저장 버튼이 키보드 밑에 묻힌다» 로 잡았다).
       * P-4 · 키보드가 열린 채 당겨 문서가 밀렸으면(scrollY > 0) 되돌린다 — 주 대책은 html/body overflow:hidden 이고 이건 보험
       */
      const plan = planViewport(editing, vv, window.innerHeight, window.scrollY)
      const open = plan.open
      applyViewport(plan, document.documentElement.style, (x, y) => window.scrollTo(x, y))
      /**
       * 🔴 **화장에도 문턱을 쓰지 않는다** (2026-09-13 Dave 4차 스크린샷 — 이 문턱의 네 번째 사고).
       * 종전엔 «키보드가 140px 이상 먹었을 때만» 머리·모델 칩을 접었다. 그런데 레이아웃 뷰포트까지 함께
       * 줄어드는 판(홈 화면 앱 · 타사 키보드)에서는 `innerHeight − vv.height` 가 **0** 이라 그 문턱이
       * «안 열렸다» 로 떨어진다. 그래서 칩이 그대로 남고 `.chat-foot` 이 `--sab`(홈 인디케이터 34pt)까지
       * 계속 비워 둬 **입력창과 키보드 사이가 통째로 떴다.** 그 34pt 는 이미 키보드가 덮은 자리다.
       * 판정은 레이아웃 때와 같은 하나뿐이다 — **입력 중이냐.**
       */
      setKb(open)
    }
    // 키보드가 내려가는 동안 값이 흔들린다 — 포커스가 빠진 뒤 세 번 다시 잰다
    const later = () => { setTimeout(f, 50); setTimeout(f, 300); setTimeout(f, 700) }
    f(); vv.addEventListener('resize', f); vv.addEventListener('scroll', f); window.addEventListener('resize', f); document.addEventListener('focusin', f); document.addEventListener('pointerdown', pd, true); document.addEventListener('pointerup', pu, true); document.addEventListener('pointercancel', pu, true); document.addEventListener('focusout', later); document.addEventListener('visibilitychange', later)
    return () => { document.removeEventListener('pointerdown', pd, true); document.removeEventListener('pointerup', pu, true); document.removeEventListener('pointercancel', pu, true); vv.removeEventListener('resize', f); vv.removeEventListener('scroll', f); window.removeEventListener('resize', f); document.removeEventListener('focusin', f); document.removeEventListener('focusout', later); document.removeEventListener('visibilitychange', later) }
  }, [])
  return kb
}

/** 핀치·더블탭·ctrl+휠 확대 차단 — iOS 는 user-scalable=no 를 무시하기도 한다 (elon-bookclub ViewportLock 승계) */
function useViewportLock(): void {
  useEffect(() => {
    const block = (e: Event) => e.preventDefault()
    const touch = (e: TouchEvent) => { if (e.touches.length > 1) e.preventDefault() }
    const wheel = (e: WheelEvent) => { if (e.ctrlKey) e.preventDefault() }
    for (const n of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(n, block, { passive: false })
    document.addEventListener('touchmove', touch, { passive: false }); document.addEventListener('wheel', wheel, { passive: false })
    return () => { for (const n of ['gesturestart', 'gesturechange', 'gestureend']) document.removeEventListener(n, block); document.removeEventListener('touchmove', touch); document.removeEventListener('wheel', wheel) }
  }, [])
}

export function App() {
  const { s } = useStore()
  useViewportLock()
  const [authed, setAuthed] = useState(() => { const h = new URLSearchParams(location.hash.slice(1)); const t = h.get('token'); if (t) { setToken(t); h.delete('token'); history.replaceState(null, '', h.toString() ? `#${h}` : location.pathname + location.search); location.reload() }   /* AQ · 여기서 `location.hash =` 를 쓰면 **첫 로드에 기록이 한 칸** 생긴다 — 사파리 뒤로 쓸기에는 그 한 칸이면 충분하다 */ return !!token() })
  useEffect(() => { const f = () => setAuthed(false); window.addEventListener('fb:authlost', f); return () => window.removeEventListener('fb:authlost', f) }, [])
  const perm = usePerms() // ⚠ 훅은 early return 앞에 — 뒤에 두면 React #310(훅 수 변동)
  /**
   * 🔴 **모델 목록을 기계에서 받아 온다** — 앱이 뜰 때 한 번(2026-09-13 Dave: «미리 설정에 fixed
   *    하지 말고»). 설정과 입력창이 **같은 목록**을 보도록 `consts` 한 곳에 둔다.
   * ⚠ 실패해도 그냥 넘어간다 — 못 받아 오면 빌트인 목록이 그대로 쓰인다.
   */
  useEffect(() => { void refreshModels() }, [])
  useTheme() // 저장된 테마를 부팅 즉시 적용
  if (!authed) return <div className="app"><Pairing onDone={() => location.reload()} /></div>
  if (!s.loaded) return <div className="app"><div className="empty"><FolderBot color="#e08850" size={40} mood="work" />메인에 연결하는 중…</div></div>
  if (perm.open && perm.items) return <div className="app"><PermGate items={perm.items} refresh={perm.refresh} onDone={() => perm.setOpen(false)} /></div>
  if (!s.rulesInstalled) return <div className="app"><Onboarding /></div>
  return <Main />
}

/** UN · 칸 폭과 접힘은 이 기기 것이다(순서만 메인에 산다). `chat` 은 문서가 열려 있을 때의 대화 폭 — 그때는 문서가 나머지를 채운다 */
interface Layout { sb: number; rp: number; chat: number; sbOpen: boolean; rpOpen: boolean; sbPin: boolean; rpPin: boolean }
/** EC · ⎋ 로 승인 카드를 거부한 뒤 이만큼은 ⎋ 를 버린다(연달아 누른 ⎋ 가 턴까지 멈추지 않게) */
const ESC_AFTER_DENY_MS = 700
function useWinW(): number { const [w, setW] = useState(() => (typeof window !== 'undefined' ? window.innerWidth : 1440)); useEffect(() => { const f = () => setW(window.innerWidth); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f) }, []); return w }
const DEF: Layout = { sb: 250, rp: 328, chat: 396, sbOpen: true, rpOpen: true, sbPin: false, rpPin: false }
interface UpdState { lastCheck: number; current: string; staged: { version: string; ready: boolean; progress: number; notes: string } | null; downloading: boolean; checking: boolean; lastError: string; deferred: boolean; busy: number; host: boolean; /** BX · «새벽 4시에 적용» 예약 — 시각 · 미룬 까닭 */ dawn?: { at: number; note: string } | null }
/**
 * 단축키 표 — 🔴 **여기가 정본이고 ⌘/ 가 이걸 그대로 보여 준다.**
 *    표를 따로 쓰면 실제 동작과 갈리고, 갈린 표는 없느니만 못하다.
 * ⚠ 맥 표기(⌘·⇧)로 적되, 윈도·리눅스에서도 같은 키가 ⌃ 로 돈다(핸들러가 둘 다 받는다).
 */
export const KEYS: { k: string; t: string; d?: string }[] = [
  { k: '⌘,', t: '설정' },
  { k: '⌘/', t: '단축키 보기' },
  { k: '⌘P', t: '명령 팔레트', d: '폴더 · 문서 · 세션 · 명령' },
  { k: '⌘K', t: '찾기', d: '폴더봇 · 세션 · 세션에 쓴 글' },
  { k: '⌘N', t: '새 세션', d: '지금 폴더' },
  { k: '⌘⇧N', t: '폴더 고르기 · 시작' },
  { k: '⌘E', t: '새 문서', d: '보던 문서와 같은 폴더에 만들고 제목부터 적어요' },
  { k: '⌘1…9', t: 'n번째 폴더로' },
  { k: '⌘[ ⌘]', t: '뒤로 · 앞으로', d: '방문한 폴더·세션 순서대로 — 알림·칩으로 뛴 뒤 돌아오기' },
  { k: '⌥⌘[ ⌥⌘]', t: '이전 · 다음 폴더', d: '왼쪽 목록 순서대로' },
  { k: '⌘B', t: '폴더 목록 접기' },
  { k: '⌘⇧B', t: '오른쪽 패널 접기' },
  { k: '⌘⇧D', t: '문서 열 접기' },
  { k: '⌘⇧P', t: '보여 주기 켜기 · 끄기', d: '다른 폴더와 작업 흔적을 숨기고 지금 세션의 말과 답만 크게 보여요' },
  { k: '⌘⇧U', t: '알림' },
  { k: '⌘J', t: '내 답을 기다리는 다음 세션으로', d: '승인·질문 카드가 걸린 세션을 차례로 돌아요 — 뛰면 그 카드에 초점이 가요' },
  { k: '⏎ · ⎋', t: '승인 카드 허용 · 거부', d: '⏎ 는 카드에 초점이 있을 때만 · ⎋ 는 카드가 걸려 있으면 거부 하나만 해요(턴은 안 멈춰요)' },
  { k: '⌘+ ⌘−', t: '화면 확대 · 축소', d: '글씨와 화면 전체 — 다시 켜도 그대로 · 이미지 뷰어에서는 그림 확대' },
  { k: '⌘0', t: '실제 크기' },
  { k: '⌘W', t: '문서 탭 닫기' },
  { k: '⏎', t: '보내기', d: '자판이 있는 기기에서 — 폰에서는 줄 바꾸기(보내기는 단추)' },
  { k: '⇧⏎', t: '줄 바꾸기' },
  { k: '⌘⏎', t: '보내기', d: '어디서나 — 폰에 외장 자판을 붙였을 때도' },
  { k: '⎋', t: '닫기 · 고치기 끝내기 · 멈추기', d: '열린 창·목록 → 걸린 승인 카드 거부 → 도는 턴 멈추기 순서로 하나만' },
  { k: '⌘Z', t: '실행 취소', d: '맥 기본 — 가로채지 않아요' },
  { k: '⌘F', t: '문서에서 찾기', d: '문서 창 기본' }
]

function KeysSheet({ onClose }: { onClose: () => void }) {
  useEsc(onClose)
  return <div className="modal-w" onClick={onClose}><div className="modal keys" onClick={(e) => e.stopPropagation()}>
    <div className="modal-h"><b>단축키</b><span className="sp" /><button className="ib" onClick={onClose}><Icon n="x" size={13} /></button></div>
    <div className="modal-b">{KEYS.map((x) => <div className="krow" key={x.k}><span className="kk mono">{x.k}</span><span className="kt">{x.t}</span>{x.d ? <span className="kd">{x.d}</span> : null}</div>)}</div>
  </div></div>
}

interface DesktopBridge { version?: string; onCmd?: (cb: (c: string) => void) => () => void; pathOf?: (f: File) => string; update?: { state: () => Promise<UpdState>; check: () => Promise<UpdState>; apply: () => void; dawn?: (on: boolean) => Promise<UpdState>; onChange: (cb: (st: UpdState) => void) => () => void } }
const desk = (window as unknown as { folderbotDesktop?: DesktopBridge }).folderbotDesktop
const isDesktop = typeof desk !== 'undefined'

/** 자기 업데이트 — 셸(Electron)이 받아 두고, 여기서는 상태를 보여 주고 «재시작» 만 누른다 */
/**
 * 🔴 **업데이트는 받아만 두고, 적용은 묻는다** (2026-09-15 Dave: *«자동업데이트 하지말고 다운로드가 끝난뒤에
 *    업데이트 여부를 물어보기만 해줘. 좌측하단에 버전메뉴에서 팝업으로»*).
 *    셸(updater.js)은 이제 어느 모드에서도 스스로 적용하지 않는다. 다 받으면 이 훅이 **버전 칩 위 팝업**을 한 번
 *    연다(`ask`) — 누르는 건 사람이다. 「나중에」 하면 칩만 초록으로 남고, 칩을 누르면 같은 팝업이 다시 뜬다.
 */
function useUpdate(say: Say): [UpdState | null, () => void, () => void, string, (v: string) => void, (on: boolean) => void] {
  const [st, setSt] = useState<UpdState | null>(null)
  const [ask, setAsk] = useState('')          // 팝업을 열어 둘 버전 — '' 이면 닫힘
  const readyRef = useRef('')
  useEffect(() => {
    const u = desk?.update; if (!u) return
    const seen = (n: UpdState) => { setSt(n); if (n.staged?.ready && readyRef.current !== n.staged.version) { readyRef.current = n.staged.version; setAsk(n.staged.version) } }
    void u.state().then(seen).catch(() => {})
    return u.onChange(seen)
  }, [])
  const check = () => {
    const u = desk?.update
    if (!u) { say('업데이트는 메인의 Mac 앱이 스스로 받아요 — 이 화면은 메인이 새 버전을 적용하면 함께 바뀌어요'); return }
    setSt((x) => (x ? { ...x, checking: true } : x)); say('업데이트 확인 중…')
    void u.check().then((n) => {
      setSt(n)
      say(n.lastError ? `업데이트를 못 확인했어요 — ${n.lastError}` : n.staged?.ready ? `v${n.staged.version} 준비됨 — 왼쪽 아래 버전을 눌러 재시작` : n.downloading || n.staged ? `v${n.staged?.version} 받는 중 — 다 받으면 알려 드려요` : `최신 버전이에요 (v${n.current})`)
    }).catch((e: unknown) => say(errText('업데이트를 못 확인했어요', e)))
  }
  const apply = () => { const u = desk?.update; if (!u || !st?.staged?.ready) return; setAsk(''); u.apply() }
  /** BX · 새벽 4시에 적용 걸기/풀기 — 적용 «시각» 만 옮긴다. 자동 적용은 여전히 없다(9/15) */
  const dawn = (on: boolean) => { const u = desk?.update; if (!u?.dawn) return; setAsk(''); void u.dawn(on).then((n) => { setSt(n); say(on ? (n.dawn ? `새벽 ${dawnText(n.dawn.at)} 에 적용해요 — 칩을 눌러 취소할 수 있어요` : '받아 둔 판이 없어 예약하지 못했어요') : '새벽 적용 예약을 풀었어요') }).catch((e: unknown) => say(errText('못 예약했어요', e))) }
  return [st, check, apply, ask, setAsk, dawn]
}
/** 버전 칩 위 팝업 — «받아 뒀어요, 적용할까요?» 한 장. 돌고 있는 세션 수는 여기서 말한다(적용하면 끊긴다) */
/** BX · «M/D 4:00» — 오늘 밤이면 «오늘», 내일이면 «내일» */
function dawnText(at: number): string { const d = new Date(at), now = new Date(); const day = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime(); const dd = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); const w = dd === day ? '오늘' : dd - day === 86400_000 ? '내일' : `${d.getMonth() + 1}/${d.getDate()}`; return `${w} ${clock(at)}` }
function UpdateAsk({ st, onApply, onLater, onDawn, anchor = '.sb-foot .bd.upd', who, mine }: { st: UpdState; onApply?: () => void; onLater: () => void; /** BX · 새벽 4시에 적용 걸기/풀기 — 없으면 단추를 안 그린다 */ onDawn?: (on: boolean) => void; /** 팝업을 띄울 칩 — 호스트 칩은 따로 */ anchor?: string; /** 다른 맥(호스트)의 받아 둔 판이면 그 맥 이름 — 두 맥 판을 나란히 쓴다(11/19 A안) */ who?: string; /** 이 맥 앱의 판 */ mine?: string }) {
  // ⚠ 레일은 overflow 로 잘린다 — 팝업은 칩 자리를 재서 **화면 좌표(fixed)** 로 띄운다 (오늘 아침 미리보기 카드와 같은 교훈)
  const [pos, setPos] = useState<{ left: number; bottom: number }>({ left: 12, bottom: 48 })
  useEffect(() => { const el = document.querySelector(anchor); if (el) { const r = el.getBoundingClientRect(); setPos({ left: Math.max(8, r.left), bottom: Math.max(8, window.innerHeight - r.top + 8) }) } }, [])
  if (!st.staged?.ready) return null
  return <div className="updask" role="dialog" style={{ position: 'fixed', left: pos.left, bottom: pos.bottom }}>
    {who ? <div className="t"><b>{who} 에 v{st.staged.version} 을 받아 두었어요</b><small>{who} 지금 판 v{st.current}{mine ? ` · 이 맥 판 v${mine}` : ''}</small></div>
      : <div className="t"><b>v{st.staged.version} 을 받아 두었어요</b><small>지금 v{st.current}</small></div>}
    {st.staged.notes ? <div className="notes">{st.staged.notes.split('\n').slice(0, 4).join('\n')}</div> : null}
    <div className="warn">{st.busy > 0 ? `적용하면 돌고 있는 세션 ${st.busy}개가 끊겨요 — 끝난 뒤에 하는 게 좋아요` : '지금 돌고 있는 세션은 없어요'}</div>
    {/* 🔴 BX (2026-10-19 Dave «A») — 결정은 사람이, 적용은 새벽에. 같은 자리를 다시 누르면 취소(목업 ③A). 켜지다 실패하면 옛 판으로 돌아온다(apply-script) */}
    {st.dawn ? <div className="dawn-on" data-dawn={st.dawn.at}><span className="dot hold" />새벽 {dawnText(st.dawn.at)} 에 적용 예약{st.dawn.note ? <small> · {st.dawn.note}</small> : null}</div> : null}
    <div className="btns"><button className="btn ghost" onClick={onLater}>나중에</button>
      {onDawn ? <button className="btn ghost dawn-b" onClick={() => onDawn(!st.dawn)} title="4시에 도는 세션·30분 안 루틴이 있으면 30분씩 미뤄요(5시 넘으면 다음 날)">{st.dawn ? '새벽 예약 취소' : '새벽 4시에 적용'}</button> : null}
      {onApply ? <button className="btn primary" onClick={onApply}>지금 재시작해서 적용</button> : null}</div>
  </div>
}
function UpdateChip({ version, st, onCheck, onApply }: { version: string; st: UpdState | null; onCheck: () => void; onApply: () => void }) {
  if (!isDesktop || !st) return <button className="bd mono upd" onClick={onCheck} title={isDesktop ? '업데이트 확인' : '메인 버전'}>v{version}</button>
  // ⚠ 준비된 칩을 누르면 **묻는 팝업**이 뜬다 — 바로 갈아끼우지 않는다 (2026-09-15 Dave)
  if (st.staged?.ready && st.dawn) return <button className="bd upd dawn" style={{ color: 'var(--hold)' }} onClick={onApply} title={`v${st.staged.version} — 새벽 ${dawnText(st.dawn.at)} 에 적용 예약 · 눌러서 취소하거나 지금 적용`}><span className="dot hold" style={{ width: 5, height: 5 }} />v{st.staged.version} · 새벽 적용 예약</button>
  if (st.staged?.ready) return <button className="bd upd" style={{ color: 'var(--done)' }} onClick={onApply} title={`v${st.staged.version} 준비됨 — 눌러서 적용할지 정하기`}><span className="dot done" style={{ width: 5, height: 5 }} />v{st.staged.version} · 적용</button>
  if (st.downloading) return <span className="bd" title="조용히 받는 중 — 다 받으면 알려 드려요">v{st.staged?.version} 받는 중 {Math.round((st.staged?.progress ?? 0) * 100)}%</span>
  return <button className="bd mono upd" onClick={onCheck} title={st.lastError ? `마지막 확인을 못 했어요 — ${st.lastError}` : st.lastCheck ? `업데이트 확인 · 마지막 ${fmtTime(st.lastCheck)}` : '업데이트 확인'} style={st.lastError ? { color: 'var(--wait)' } : undefined}><Icon n="undo" size={10} style={st.checking ? { animation: 'spin 1s linear infinite' } : undefined} />v{st.current}{st.checking ? ' · 확인 중…' : ''}</button>
}

/**
 * BX · 원격 화면(폰 아닌 브라우저 · 맥북 원격 앱)에서 **호스트 맥의** 받아 둔 업데이트 — «새벽 4시에 적용» 만 건다(목업 ③A «원격에서도 누를 수 있다»).
 * «지금 적용» 은 호스트 맥 화면에서만 — 원격에서 누르면 보고 있던 화면째 끊긴다. 셸 없는 호스트(터미널)는 404 라 아무것도 안 그린다.
 */
function HostUpdateChip({ say, hostName, mine }: { say: Say; hostName: string; mine?: string }) {
  const [st, setSt] = useState<UpdState | null>(null)
  const [open, setOpen] = useState(false)
  useEffect(() => {
    let dead = false
    const load = () => api<UpdState>('/update').then((n) => { if (!dead) setSt(n) }).catch(() => { if (!dead) setSt(null) })
    void load(); const iv = window.setInterval(() => { if (document.visibilityState === 'visible') void load() }, 60_000)
    window.addEventListener('fb:bridges', load)
    return () => { dead = true; window.clearInterval(iv); window.removeEventListener('fb:bridges', load) }
  }, [])
  if (!st?.staged?.ready) return null
  const dawn = (on: boolean) => { setOpen(false); void api<UpdState>('/update/dawn', { body: { on } }).then((n) => { setSt(n); say(on ? (n.dawn ? `${hostName} 이(가) ${dawnText(n.dawn.at)} 에 적용해요` : `${hostName} 에 받아 둔 판이 없어요`) : `${hostName} 의 새벽 적용 예약을 풀었어요`) }).catch((e: unknown) => say(errText('못 예약했어요', e))) }
  return <>
    {/* 🔴 11/19 A안(Dave) — 윗줄(맥 이름·이 맥 판)에 붙이면 좁은 사이드바에서 잘렸다. 받아 둔 판은 **아래 한 줄** · «메인» 대신 그 맥 이름(맥이 여럿이면 «메인» 이 어느 맥인지 모른다) */}
    <button className="r3 hostupd" style={{ color: st.dawn ? 'var(--hold)' : 'var(--done)' }} onClick={() => setOpen(!open)} title={`${hostName} 에 v${st.staged.version} 받아 둠 · 지금 v${st.current}${st.dawn ? ` · ${dawnText(st.dawn.at)} 적용 예약` : ''}`}><span className={`dot ${st.dawn ? 'hold' : 'done'}`} style={{ width: 5, height: 5 }} /><span className="tx">{hostName} 새 판 v{st.staged.version}{st.dawn ? ` · ${dawnText(st.dawn.at)} 적용` : ' 받아 둠'}</span></button>
    {open ? <UpdateAsk st={st} onLater={() => setOpen(false)} onDawn={dawn} anchor=".sb-foot .hostupd" who={hostName} mine={mine} /> : null}
  </>
}

function Main() {
  const { s, refresh, loadChat, ensureChat, loadTodo, prefetchAll, dispatch } = useStore()
  const [hash, setHash] = useHash()
  /**
   * 🔴 **AJ · 해시가 비어도 오케스트레이터로 떨어지지 않는다** (2026-09-24 Dave: *«CCAF 폴더를 보다가 폴더봇
   *    리스트를 잠깐 열었다 닫으면 CCAF 가 그대로 나와야 하는데 지금 오케스트레이터로 간다»*).
   *    `hash.bot` 이 비는 길은 여럿이다 — 브라우저 뒤로(가장자리 쓸기와 겹친다) · 해시 없는 링크 · 되살아난 탭.
   *    어느 길이든 **보던 봇이 있으면 그리로 돌아간다.** 오케스트레이터는 사람이 고를 때만 나온다.
   */
  const lastBot = useRef('')
  if (hash.bot) lastBot.current = hash.bot
  const botId = hash.bot || lastBot.current || 'orch'
  const bot = s.bots.find((b) => b.id === botId) ?? s.bots[0]
  /**
   * PO · **오케스트레이터는 플래너 안에 산다** (2026-12-26 Dave «플래너 안에 오케스트레이터를 넣고 싶어 … 같은 층위로 합치는게 맞는것 같아서»).
   * 데스크톱에서 `go('orch')` 는 플래너의 오케스트레이터 칸을 여는 일이고, 왼쪽의 «지금 폴더» 는 마지막으로 보던 **폴더**다(이 기기에 적어 둔다).
   * 볼트 파일 · 정리 대기 · 볼트 루틴처럼 오른쪽 패널까지 필요한 자리만 `full=1` 로 화면 전체를 쓴다. 폰은 늘 화면 전체다.
   */
  const lastDir = useRef<string | null>(null)
  if (lastDir.current === null) try { lastDir.current = localStorage.getItem('fb:last-folder') ?? '' } catch { lastDir.current = '' }
  if (bot && !bot.orchestrator && bot.id !== lastDir.current) { lastDir.current = bot.id; try { localStorage.setItem('fb:last-folder', bot.id) } catch { /* 꽉 찬 저장소 */ } }
  const orchBot = s.bots.find((b) => b.orchestrator), orchFull = !!bot?.orchestrator && hash.full === '1'
  const railBot = bot?.orchestrator && !orchFull ? s.bots.find((b) => b.id === lastDir.current) ?? bot : bot
  const dirId = railBot?.id ?? 'orch'
  /**
   * CC A안 · **채팅 세션이 먼저, 자동화 세션(소통·채널·루틴·봇끼리)은 뒤** (2026-10-12 Dave: *«내가 가급적 사용하지 않도록»* · 2026-10-19 A 확정).
   * 패널은 자동화 세션을 목록 끝의 접힌 «자동화» 줄 아래에 둔다. 열 세션은 아래 `openSessionOf`(CM)가 정한다 — 채팅이 없을 때만 자동화로 간다.
   */
  const sessions = useMemo(() => { const l = s.sessionsByBot[bot?.id ?? ''] ?? []; return [...l.filter((x) => sessArea(x) === 'chat'), ...l.filter((x) => sessArea(x) === 'auto')] }, [s.sessionsByBot, bot?.id])
  /**
   * 🔴 **CM · 열 세션은 `openSessionOf` 하나가 정한다** — 채팅이 없으면 소통 세션을 연다(빈 창은 세션이 아예 없을 때만).
   * ⚠ 주소에 세션이 없을 때 고른 것은 **그 봇에 머무는 동안 붙잡아 둔다**(`picked`). 안 그러면 읽음이 적히는 순간(CO 의 «안 읽은 채팅 우선» 이 풀려)
   *   또는 다른 채팅에 활동이 생기는 순간 보던 대화가 다른 세션으로 바뀐다. 폴더를 다시 누르면(`go`) 새로 고른다.
   */
  const picked = useRef<{ bot: string; sid?: string }>({ bot: '' })
  const sessionId = (() => {
    if (hash.s && sessions.some((x) => x.id === hash.s)) return hash.s
    if (picked.current.bot === bot?.id && picked.current.sid && sessions.some((x) => x.id === picked.current.sid)) return picked.current.sid
    const sid = openSessionOf(sessions, hash.s)
    picked.current = { bot: bot?.id ?? '', sid }
    return sid
  })()
  /**
   * DB · 다른 길(세션 줄·알림·검색)로 «답함» ask 세션에 들어와도 맨 위 줄을 내린다 — **사람이 그 세션을 골라 들어온 순간**에만.
   * ⚠ 폴더를 열 때 앱이 스스로 고른 세션(`openSessionOf` · 주소에 세션 없음)은 연 것으로 치지 않는다 —
   *   오케스트레이터에 채팅이 없으면 채널 세션이 저절로 서서, 아무도 안 연 «답함» 이 사라졌다(2026-10-25 캡처).
   */
  const askSeenFor = useRef('')
  useEffect(() => {
    if (!sessionId || hash.s !== sessionId || askSeenFor.current === sessionId) return
    askSeenFor.current = sessionId
    const cur = sessions.find((x) => x.id === sessionId)
    if (cur && askBadge(cur)?.state === 'answered') askOpened(sessionId)
  }, [sessionId, hash.s])
  /**
   * 🔴 **BH · 알림이 가리키는 세션이 화면 목록에 없으면 목록을 곧바로 새로 받는다** (2026-09-27 Dave · 스크린샷_1759:
   *    *«알림을 클릭하면 해당 폴더봇으로는 가는데, 세션이 여러 개 있을 때 특정 세션으로는 이동을 못해»* — 맥 배너).
   *    배너는 **셸**(메인 프로세스)의 이벤트 줄로 뜨는데, 화면(렌더러)의 줄은 맥이 자고 깨거나 창이 오래 숨어 있으면 늦는다.
   *    그래서 배너가 가리키는 새 세션이 화면 목록에 아직 없고, 위 줄이 **조용히 첫 세션으로** 떨어졌다 — 폴더는 맞고 세션은 틀리다.
   *    목록을 그 자리에서 받아 오면 `hash.s` 는 그대로라 곧바로 그 세션이 선다. 같은 id 로는 한 번만 묻는다(정말 지워진 세션이면 첫 세션에 남는다).
   * ⚠ 받아 오는 동안 «세션 없음» 으로 두지 않는다 — 그 틈에 치면 새 세션이 생긴다(`post` 는 `cur` 가 없으면 새로 연다).
   */
  const askedFor = useRef('')
  useEffect(() => {
    if (!hash.s || !s.loaded || sessions.some((x) => x.id === hash.s) || askedFor.current === hash.s) return
    askedFor.current = hash.s
    const w = window as unknown as { __fbNavVia?: number }; const via = w.__fbNavVia && Date.now() - w.__fbNavVia < 5000 ? '맥 배너' : '주소'; w.__fbNavVia = undefined
    const want = hash.s, bid = hash.bot
    void refresh().then(() => { void api('/client-log', { body: { msg: `${via} → ${bid}/${want} · 화면 목록에 없어 새로 받음` } }).catch(() => {}) })
  }, [hash.s, hash.bot, sessions, s.loaded])
  /** PO · 플래너의 두 칸 — 오케스트레이터가 보여 주는 주제와 세션 보기에서 고른 세션 */
  const [orchPick, setOrchPick] = useState(''), orchHeld = useRef<string | undefined>(undefined)
  const orchSessions = useMemo(() => { const l = (s.sessionsByBot[orchBot?.id ?? ''] ?? []).filter((x) => !x.loose); return [...l.filter((x) => sessArea(x) === 'chat'), ...l.filter((x) => sessArea(x) === 'auto')] }, [s.sessionsByBot, orchBot?.id])
  const orchHas = (id?: string) => !!id && orchSessions.some((x) => x.id === id)
  const orchSid = orchHas(orchPick) ? orchPick : orchHas(orchHeld.current) ? orchHeld.current : openSessionOf(orchSessions)
  orchHeld.current = orchSid
  useEffect(() => {   // 알림이나 주소가 가리킨 세션이 목록에 아직 없으면 한 번 새로 받는다(위 BH 와 같은 까닭)
    const id = [orchPick, hash.ss].find((v) => v && !Object.values(s.sessionsByBot).some((l) => l.some((x) => x.id === v)))
    if (!id || !s.loaded || askedFor.current === id) return
    askedFor.current = id; void refresh()
  }, [orchPick, hash.ss, s.sessionsByBot, s.loaded])
  /**
   * H · 어느 단계인지는 **창 폭으로만** 정한다(2026-09-19 Dave 시안 확정) — 넓음 ≥1200 · 중간 768–1199 · 좁음 <768. 「폰이냐」는 안 따진다.
   * 중간·좁음에서 양쪽 패널은 채팅을 **밀지 않고 덮는다**(overlay) — 밀면 글이 다시 흘러 B 같은 흔들림이 또 난다.
   */
  const winW = useWinW(); const stage = stageOf(winW); const narrow = stage !== 'wide'; const phone = stage === 'narrow'; const mid = stage === 'mid'; const kb = useKeyboard()
  const [iconSz] = useIconSize() // 레일 폴더봇 크기 — 설정에서 고른다(--fbi 도 함께 나간다)
  /**
   * Z-2 · **화면은 칸이 아니라 «온 길»(스택)이다** (2026-09-22 Dave 확정 · A Safari 모델). 지금 보는 쪽은 `view`
   * 하나로 읽고, 옮길 때는 `setView`(그 쪽으로) 와 `toList`(봇 목록으로) 둘만 쓴다.
   * 🔴 **AD(2026-09-23)** — 폰에서는 **👉 쓸기·모든 좌상단 버튼이 전부 `toList` 하나**다. 앞으로 가는 길은 하단 탭이 맡는다.
   *    Z-2 의 «온 길 되짚기»(back/forward)는 길이 둘이 되는 걸 막으려고 **걷어냈다** — 스택은 `dismiss` 가 쓰는 기록으로만 남는다.
   */
  const [nav, setNav] = useState<Nav>(() => navInit(!!hash.bot || stageOf(window.innerWidth) !== 'narrow'))
  const view = curOf(nav)
  const setView = (p: Page) => setNav((n) => goTo(n, p))
  /** AD · **모든 화면의 좌상단·👉 = 봇 목록** (2026-09-23 Dave: *«무조건 폴더 리스트로 가도록 통일»*) */
  const toList = () => setView('list')
  /**
   * 🔴 **AG · 봇 목록은 «있던 화면» 위로 미끄러진다** (2026-09-24 Dave: *«왼쪽 슬라이딩 메뉴는 그 위치에서 나와야 하는데
   *    지금은 채팅창에서 슬라이딩이 나온다»*). `view` 가 하나뿐이라 목록으로 가는 순간 문서·폴더 서랍이 **먼저 사라지고**
   *    그 밑의 채팅이 드러난 뒤 목록이 덮였다 — 눈에는 «엉뚱한 화면으로 한 번 갔다 오는» 것으로 보인다.
   *    그래서 **밑에 깔린 화면**(`under`)을 따로 들고 있다가 목록이 열려도 그대로 둔다.
   */
  const underRef = useRef<'chat' | 'panel' | 'doc'>('chat')
  if (view !== 'list') underRef.current = view
  const under = view === 'list' ? underRef.current : view
  /** 어두워진 채팅 탭 · Esc · [접기] — «채팅으로 돌아가기». 「뒤로」와 갈라 둔다(봇 목록은 뒤로 열고 폴더·문서는 앞으로 열기 때문) */
  const navDismiss = () => setNav(dismiss)
  /**
   * AH · **목록을 도로 넣으면 «있던 화면» 으로 돌아간다** (2026-09-24 Dave: *«할 일 화면에서 집어넣으면 할 일 상태가
   *    그대로 유지되어야 하는데 항상 채팅 화면으로 가더라»*). 목록은 덮개일 뿐이라 걷으면 밑에 있던 것이 나와야 한다.
   */
  const navClose = () => { if (view === 'list') setView(underRef.current); else setNav(dismiss) }
  /**
   * DT · **채팅 탭을 두 번 연달아 누르면 봇 목록(사이드 메뉴)이 열린다** (2026-11-04 Dave: *«채팅 버튼 연속 두번 누르면 사이드 메뉴가 나오게 해줘»*).
   *    첫 누름은 지금처럼 채팅으로 가고, 0.35초 안의 두 번째 누름이 좌상단 ☰ 와 같은 `toList` 를 부른다.
   *    ⚠ `dblclick` 에 기대지 않는다 — iOS 는 `touch-action:manipulation` 아래 버튼에서 dblclick 을 믿을 수 없게 낸다. 누른 시각을 직접 잰다.
   */
  const chatTapAt = useRef(0)
  const chatTab = () => {
    const now = Date.now()
    if (now - chatTapAt.current < 350) { chatTapAt.current = 0; toList(); return }
    chatTapAt.current = now; setView('chat')
  }
  const [lay, setLay] = useState<Layout>(() => { try { return { ...DEF, ...JSON.parse(localStorage.getItem('fb:layout') ?? '') } } catch { return DEF } })
  useEffect(() => { localStorage.setItem('fb:layout', JSON.stringify(lay)) }, [lay])
  const [docOpen, setDocOpen] = useState<Record<string, boolean>>(() => { try { return JSON.parse(localStorage.getItem('fb:docopen') ?? '{}') } catch { return {} } })
  useEffect(() => { localStorage.setItem('fb:docopen', JSON.stringify(docOpen)) }, [docOpen])
  const [wide, setWide] = useState(false)
  const [modal, setModal] = useState<ModalKey | null>(null)
  // 맥락 상황판 — 띠의 [이어서 하기] 는 그 목표·작업을 펼친 채로 연다 · 이야기의 파일 근거는 그 봇으로 가서 문서 창에 연다
  const [ctxAt, setCtxAt] = useState<{ bot: string; task?: string } | undefined>(undefined)
  const openCtx = (g?: { bot: string; task?: string }) => { setCtxAt(g); setModal('context') }
  const [ctxDoc, setCtxDoc] = useState<{ botId: string; rel: string } | null>(null)
  // «설정의 그 칸을 열어 줘» — 에이전트 고르기 화면의 «바꾸기» 가 이걸 쏜다 (V24)
  const [setSec, setSetSec] = useState<SecId | undefined>(undefined)
  useEffect(() => { const f = (e: Event) => { setSetSec((e as CustomEvent).detail as SecId); setModal('settings') }; window.addEventListener('fb:settings', f); return () => window.removeEventListener('fb:settings', f) }, [])
  const [drag, setDrag] = useState<'' | 'x'>('')
  const [toast, say, clearToast] = useToast()
  /** DY · «오늘» 자료 — 레일 숫자와 화면이 같은 것을 본다 */
  const todayRaw = useToday(say)
  const present = usePresent()   // 보여 주기 보기 — 기억하지 않는다(다시 열면 꺼져 있다)
  const [prefill, setPrefill] = useState('')
  /** TP-5 · 패널의 «맡기기» 가 고른 할 일 — 채팅 칸이 받아 칩·사진·프롬프트로 채운다 */
  const [todoReq, setTodoReq] = useState<{ botId: string; item: TodoItem; n: number } | null>(null)
  /** CJ · 폰 알약에서 «오케스트레이터에게 보내기» — 그 봇의 대화가 화면에 선 뒤 한 번 보낸다(Chat 이 `botId` 를 맞춰 보고 보낸다) */
  const [sendReq, setSendReq] = useState<{ botId: string; text: string; n: number } | null>(null)
  const [attachReq, setAttachReq] = useState<Att[]>([])
  const [focusReq, setFocusReq] = useState(0)
  /** 폴더 개요 한 장의 [이 부분 묻기] — 입력칸 위에 붙은 덩이(봇마다 하나 · 보내면 걷힌다) */
  const [oref, setOref] = useState<{ botId: string; ref: AskRef } | null>(null)
  /** EC · «내 답을 기다리는 다음 세션» 으로 뛴 뒤 그 세션의 카드에 초점을 두라는 요청(세션 id + 번호) */
  const [cardFocusReq, setCardFocusReq] = useState<{ sid: string; n: number } | null>(null)
  const [focusSec, setFocusSec] = useState<{ sec: string; n: number } | null>(null)
  const [look, setLookS] = useState<TodoLook>(() => { const v = localStorage.getItem('fb:todo-look'); return v === 'cal' || v === 'both' ? v : 'list' })
  const [upd, updCheck, updApply, updAsk, setUpdAsk, updDawn] = useUpdate(say)
  /**
   * 🔴 **파일을 엉뚱한 데 놓아도 앱이 그 파일로 떠나지 않는다** (2026-09-15 Dave: «finder 에서 파일 드래그 & 드롭도
   *    되어야 하는데 지금 기능이 안되는것 같더라고»). 크롬은 놓을 자리가 아닌 곳에 파일을 놓으면 창을 통째로
   *    그 파일(file://)로 옮긴다 — Folder Bot 이 그 자리에서 사라지는 것이 «안 된다» 의 정체였다.
   *    창 전체에서 기본 동작을 막고, 놓을 자리(채팅 열)는 Chat 이 따로 받는다.
   */
  useEffect(() => {
    const stop = (e: DragEvent) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault() }
    window.addEventListener('dragover', stop); window.addEventListener('drop', stop)
    return () => { window.removeEventListener('dragover', stop); window.removeEventListener('drop', stop) }
  }, [])
  const docs = useDocs(bot?.id ?? '', !phone)   // DA · 데스크톱은 누를 때마다 새 탭 · 폰은 한 장(탭 줄이 없다)
  // DA · 디스크에서 꺼내기만 한 대화는 먼저 보이고, 판을 내밀어 맞춘다(`ensureChat`)
  // CF ② · 받기가 실패하면 간격을 늘려 다시 받는다 — 회색 줄은 «곧 온다» 는 약속이라 실패한 채로 남기지 않는다. 세션을 떠나면 멈춘다
  useEffect(() => { if (!sessionId) return; let alive = true; keepTrying(() => ensureChat(sessionId), () => alive); return () => { alive = false } }, [sessionId])
  /**
   * CF-1 · 대화 미리 받기 (2026-10-12 퍼포먼스 실측 A4). 처음 여는 봇은 원격에서 0.3초(나쁜 망 0.8초) 빈 칸이었다 — 다시 열 때는 0.04초.
   *   ① 레일·목록 줄에 손(포인터·터치)이 닿으면 그 봇이 열 세션을 받는다 ② 첫 화면이 선 뒤 한가할 때 최근 봇 3개를 받는다.
   * ⚠ 열 세션은 위 `sessionId` 와 같은 규칙(채팅 세션 중 첫 것)이다 — 다른 걸 받으면 헛걸음이다.
   */
  const prefetch = (bid: string) => {
    const sid = openSessionOf((s.sessionsByBot[bid] ?? []).filter((x) => !x.loose))
    if (sid && !s.chats[sid]) void loadChat(sid).catch(() => {})
    if (!s.todos[bid]) void loadTodo(bid).catch(() => {})
  }
  const warmed = useRef(false)
  useEffect(() => {
    if (warmed.current || !s.loaded || !s.bots.length) return
    warmed.current = true
    const idle = (window as unknown as { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number }).requestIdleCallback ?? ((f: () => void) => window.setTimeout(f, 600))
    idle(() => {
      // DA · 원격 데스크톱은 **모든 봇의 모든 세션**을 받아 디스크에 둔다(2026-10-17 Dave «전부 미리 받기») — 지금 보는 세션 먼저
      if (cacheWriter(s.device.main)) void prefetchAll(sessionId ?? undefined)
      else {
        const last = (bid: string) => Math.max(0, ...(s.sessionsByBot[bid] ?? []).map((x) => x.lastActivity))
        for (const b of [...s.bots].filter((b) => b.id !== bot?.id).sort((a, c) => last(c.id) - last(a.id)).slice(0, 3)) prefetch(b.id)
      }
      // 데스크톱만 — 문서 편집기 조각과 폴더 색인. 폰은 데이터·배터리를 아낀다(번들 계약)
      if (!matchMedia('(max-width: 760px)').matches) { preloadEditor(); preloadDirIndex() }
    }, { timeout: 2500 })
  }, [s.loaded, s.bots.length])
  useEffect(() => { if (!bot) return; let alive = true; keepTrying(() => loadTodo(bot.id), () => alive); return () => { alive = false } }, [bot?.id, s.filesTick[bot?.id ?? '']])   // CF ③ · 실패하면 다시
  /** 내가 놓은 해시인가 — 밖(셸의 알림 배너)에서 온 해시와 가르는 표식 (S-2). 내 걸음은 화면(칸)을 이미 스스로 챙긴다 */
  const navSelf = useRef(false)
  const setHashSelf = (p: Record<string, string>) => { navSelf.current = true; setHash(p) }
  /** FM · 포커스 모드의 문지기 — 집중하는 동안 다른 폴더로 가려 하면 지금 하는 일을 먼저 보여 준다. 폴더로 가는 길은 모두 `go` 하나라 여기서만 묻는다. 플래너는 묻지 않는다(할 일을 보는 자리다) */
  const focusAt = hash.peer ? '' : (hash.today === '1' || hash.todo) && !phone ? 'orch' : bot?.id ?? ''
  const fm = useFocusMode({ at: focusAt, go: (b, sid) => goNow(b, sid), phone, drop: () => { setCtxDoc(null); setTodoReq(null); setSendReq(null) } })
  const go = (b: string, sid?: string) => fm.gate(b, () => goNow(b, sid))
  const goNow = (b: string, sid?: string) => {
    if (b === orchBot?.id && !phone) { if (orchFull && !dayOn && !peerId) goFull(sid); else openOrch(sid); return }
    picked.current = { bot: '' }; setHashSelf(sid ? { bot: b, s: sid } : { bot: b }); setView('chat'); setWide(false)
  }
  /** PO · 오케스트레이터 화면 전체 — 볼트 파일 · 정리 대기 · 볼트 루틴처럼 오른쪽 패널이 있어야 하는 자리만 */
  const goFull = (sid?: string) => { picked.current = { bot: '' }; setHashSelf({ bot: orchBot?.id ?? 'orch', ...(phone ? {} : { full: '1' }), ...(sid ? { s: sid } : {}) }); setView('chat') }
  /** PO · 플래너의 오케스트레이터 칸을 연다. 플래너에 있으면 보던 보기 그대로, 아니면 «오늘» 로 */
  const [orchReq, setOrchReq] = useState(0)
  const openOrch = (sid?: string) => {
    if (sid) { setOrchPick(sid); const x = orchSessions.find((v) => v.id === sid); if (x && askBadge(x)?.state === 'answered') askOpened(sid) }
    setOrchReq(Date.now()); setView('chat')
    if (!dayOn || peerId) { picked.current = { bot: '' }; setHashSelf({ bot: dirId, today: '1' }) }
  }
  /** DK · 폰 푸시를 누르면 그 세션으로 — 워커가 적어 둔 칸을 앞에 나올 때마다 꺼낸다(`pushOpen.ts` 머리말) */
  const goRef = useRef((b: string, sid?: string, al?: string) => { if (al) setAlId(al); else go(b, sid) }); goRef.current = (b, sid, al) => { if (al) setAlId(al); else go(b, sid) }
  /** AL · 눌러서 연 일정 · 할 일 알림 — 배너 · 폰 푸시 · 알림 목록이 모두 여기로 온다. 뒤에는 플래너를 깐다 */
  const [alId, setAlId] = useState('')
  const alarm = alId ? s.notifications.find((n) => n.id === alId) : undefined
  useEffect(() => { if (hash.al) setAlId(hash.al) }, [hash.al])
  useEffect(() => {
    if (!alId || !s.loaded) return
    if (!alarm) { void refresh().catch(() => undefined); const t = window.setTimeout(() => { setAlId(''); say('지난 알림이라 찾지 못했어요') }, 8000); return () => window.clearTimeout(t) }   // 자던 폰은 목록이 아직 옛것이다 — 한 번 받아 본다
    openToday(); if (!alarm.read) void api('/notifications/read', { body: { ids: [alarm.id] } }).then(refresh).catch(() => undefined)
    if (!alarm.ref) setAlId('')
  }, [alId, s.loaded, !!alarm])
  useEffect(() => watchPushOpen(() => goRef.current), [])
  /** BQ-9 · 연결 상대의 편지 스레드 — 가운데 칸에 연다. 받는 봇(보통 오케스트레이터)으로 옮겨 오른쪽 패널에 그 채널 세션이 보이게 */
  const peerId = hash.peer ?? ''
  const openPeer = (p: PeerView) => { picked.current = { bot: '' }; setHashSelf({ bot: p.deliverBot, peer: p.id }); setView('chat') }
  /**
   * PL · **플래너** — 편지 창처럼 가운데를 바꿔 그린다. 보던 폴더는 주소에 남겨 두어 돌아갈 자리를 잃지 않는다.
   * 주소는 옛 두 화면의 것을 그대로 쓴다(알림 · 즐겨찾기가 안 깨지게): `today=1` 과 `todo=today` 는 «오늘» 보기, `todo=hab` 은 «습관», 나머지 `todo=…` 는 «계획» 보기이고
   * 값이 폴더 id 나 묶음 이름이면 그 묶음을 펴서 보여 준다. `tm=1` 은 폰의 하루 시간표 한 장
   */
  const dayOn = (hash.today === '1' || !!hash.todo) && !peerId, sessOn = dayOn && hash.today !== '1' && hash.todo === 'sess', habOn = dayOn && hash.today !== '1' && hash.todo === 'hab', planOn = dayOn && hash.today !== '1' && hash.todo !== 'today' && !sessOn && !habOn, todayOn = dayOn && !planOn && !sessOn && !habOn
  /** 폰의 오케스트레이터에서 «‹» 를 누르면 보던 플래너로 돌아간다 */
  const planBack = useRef<Record<string, string>>({ today: '1' })
  if (dayOn) planBack.current = { ...(hash.today ? { today: hash.today } : {}), ...(hash.todo ? { todo: hash.todo } : {}), ...(hash.tm ? { tm: hash.tm } : {}) }
  /**
   * PT · 폰에서 할 일이 다른 화면으로 건너간 자리 (2026-12-28) — 첨부 문서와 맡긴 대화는 폴더 화면이라, 거기서 «뒤로» 를 누르면
   * 플래너가 아니라 폴더 목록이 나왔다. 떠난 화면(주소)과 열려 있던 할 일을 적어 두고 «‹» · 왼쪽 끝 쓸기 · 플래너 탭이 모두 거기로 돌아간다.
   * `hash` 가 없으면 폴더의 할 일 칸에서 떠난 것이다. 다른 폴더나 세션으로 옮겨 가면 저절로 잊는다.
   */
  const [ret, setRet] = useState<{ bot: string; sid?: string; hash: Record<string, string> | null; key?: string; gave?: boolean; name: string } | null>(null), [again, setAgain] = useState<{ key: string; n: number } | null>(null)
  const retOn = phone && !!ret && !dayOn && !peerId && bot?.id === ret.bot && (!ret.sid || hash.s === ret.sid) ? ret : null, retDoc = !!retOn && !retOn.sid && view === 'doc', retTalk = !!retOn?.sid && view === 'chat'
  const leaveTodo = (to: { bot: string; sid?: string; key?: string; gave?: boolean }) => {
    if (!phone || sessOn || habOn || (!dayOn && view !== 'panel')) return
    setRet({ ...to, bot: to.bot === INBOX_ID ? 'orch' : to.bot, hash: dayOn ? { bot: hash.bot || dirId, ...planBack.current } : null, name: !dayOn ? '할 일' : planOn ? '계획' : hash.tm === '1' ? '캘린더' : '오늘' }); if (!dayOn) setTk(null)
  }
  const backToTodo = () => {
    if (!ret) return
    const open = ret.key ? { key: ret.key, n: Date.now() } : null; setRet(null)
    if (ret.hash) { picked.current = { bot: '' }; setHashSelf(ret.hash); setAgain(open); setView('chat'); return }
    setPanelTab('todo'); setView('panel')
    const t = open ? tasks.d?.todos.find((v) => keyOf(v) === open.key) : undefined; if (t && open) setTk({ ...open, by: null, seed: t })
  }
  useEffect(() => { if (ret && !retOn) setRet(null) }, [hash.bot, hash.s, dayOn])   // eslint-disable-line react-hooks/exhaustive-deps
  /** 세션 보기 — `ss` 는 가운데 칸에 세울 세션이다(`s` 는 폴더 화면의 것이라 안 쓴다) */
  const openSess = (id?: string) => { picked.current = { bot: '' }; setHashSelf({ bot: dirId, todo: 'sess', ...(id ? { ss: id } : {}) }); setModal(null); setView('chat') }
  /** 세션 보기를 그냥 열면 내 답을 기다리는 것(없으면 일하는 것)을 세운다. 연 순간에 한 번만 — 보는 동안 저절로 갈리지 않는다 */
  const autoSs = useRef<string | undefined>(undefined)
  if (!sessOn) autoSs.current = undefined; else if (!phone && !hash.ss && autoSs.current === undefined && s.loaded) autoSs.current = firstSess(Object.values(s.sessionsByBot).flat().filter((x) => s.bots.some((b) => b.id === x.botId)), orchBot?.id ?? 'orch')?.id ?? ''
  const ssId = sessOn ? hash.ss || autoSs.current || undefined : undefined
  /** 세션 하나를 본다 — 할 일의 상태 줄 · 작업 카드 · ⌘J 가 모두 이 길이다. 보던 폴더의 것이면 그 폴더에서, 아니면 플래너의 세션 보기에서 */
  const see = (x: Pick<SessionInfo, 'id' | 'botId'>) => fm.gate(x.botId, () => seeIt(x))
  const seeIt = (x: Pick<SessionInfo, 'id' | 'botId'>) => {
    setModal(null)
    if (x.botId === orchBot?.id && !phone) openOrch(x.id); else if (phone || (!dayOn && !peerId && x.botId === bot?.id)) go(x.botId, x.id)
    else { const v = (s.sessionsByBot[x.botId] ?? []).find((y) => y.id === x.id); if (v && askBadge(v)?.state === 'answered') askOpened(x.id); openSess(x.id) }
  }
  // 옛 주소 `#bot=orch` · 알림 배너 · 바깥 링크 — 데스크톱에서는 플래너의 오케스트레이터 칸으로 바꾼다. 목록이 오기 전에는 기다린다(모르는 봇이 잠깐 오케스트레이터로 보인다)
  const toPlanner = s.loaded && !!bot?.orchestrator && !!hash.bot && !phone && !peerId && !dayOn && !orchFull && hash.ask == null
  useLayoutEffect(() => { if (toPlanner) openOrch(hash.s) }, [toPlanner, hash.s])   // eslint-disable-line react-hooks/exhaustive-deps
  /** TD · 폴더의 할 일 칸에서 연 상세 창과 고른 줄 — 자료와 되돌리기는 플래너와 같은 것을 쓴다 */
  const [tk, setTk] = useState<TaskOpen | null>(null), [tkSel, setTkSel] = useState<TaskRow | null>(null)
  const tasks = useTodo(say, dayOn || !!tk || !!tkSel, todayRaw.add, todayRaw)
  useEffect(() => { setTk(null); setTkSel(null) }, [hash.bot, dayOn])
  useUndoKey(() => (dayOn || !tkSel ? false : tasks.undo()), say, tasks.id)
  usePasteTo(!dayOn && tkSel && !tk && tasks.d ? ctxOf(tasks, tasks.d, 0, go, say, false, (b, rel) => openDocAt(b, rel)) : null, () => tasks.d?.todos.find((t) => keyOf(t) === keyOf(tkSel!)) ?? tkSel ?? undefined)
  const openTask = (t: TodoItem, el: HTMLElement | null, pick?: boolean) => { const seed = seedOf(t, bot.id, bot.displayName || bot.name); setTkSel(seed); if (!pick) setTk({ key: keyOf(seed), n: Date.now(), by: el, seed }) }
  // NT · 하루 노트는 «오늘» 보기의 오른쪽 칸에 산다
  const note = useNote(say, todayOn, todayRaw.d?.day ?? dayOf(new Date()), (rel) => openDocAt('orch', rel))
  const today = todayRaw
  /** NT · 찾은 글을 누르면 그 글의 그 줄로 — 하루 노트면 «오늘» 에서 그날 노트로 */
  const openHit: OpenHit = (h, words) => {
    setModal(null)
    if (h.day) { openToday(); note.open(h.day, h.line, words); return }
    askJump(`${h.botId}\u0000${h.rel}`, h.line, words); openDocAt(h.botId, h.rel)
  }
  const [findQ, setFindQ] = useState('')
  const openFind = (q = '') => { setFindQ(q); setModal('find') }
  const openTodo = (list = 'all', time = false) => { picked.current = { bot: '' }; setHashSelf({ bot: dirId, todo: list, ...(time ? { tm: '1' } : {}) }); setModal(null); setView('chat') }
  /** 하던 세션의 입력칸에 할 일을 채운다 — «하던 세션에 이어서 넘기기». 새 세션으로 넘기는 길은 `useGiving` 이다 */
  const giveTodo = (t: Pick<TaskRow, 'botId' | 'title' | 'nth' | 'line'> & Partial<TaskRow>) => { const b = t.botId === INBOX_ID ? 'orch' : t.botId; go(b); setTodoReq({ botId: b, item: (s.todos[b] ?? []).find((x) => x.title === t.title && !x.done && x.nth === t.nth) ?? (s.todos[b] ?? []).find((x) => x.title === t.title && !x.done) ?? { line: t.line, done: false, title: t.title, desc: t.desc ?? '', by: 'me', section: '', ...(t.due ? { due: t.due } : {}), ...(t.sched ? { sched: t.sched } : {}) }, n: Date.now() }) }
  const openToday = () => { note.setScreen(false); picked.current = { bot: '' }; setHashSelf({ bot: dirId, today: '1' }); setModal(null); setView('chat') }
  /**
   * 🔴 **대기 메시지는 «그 세션의 것»이다** (2026-09-15 Dave: *«que 메시지를 보내놓은 상태에서 다른
   *    폴더를 띄우면 거기에 큐 메시지가 전달되는 버그»*).
   *
   * 종전에는 대기열이 대화 화면(`Chat`)의 지역 상태였다. 폴더를 바꿔도 그 컴포넌트는 그대로 살아 있고
   * 세션만 갈리는데, 「세션이 바뀌면 비운다」 는 이펙트와 「한가해지면 보낸다」 는 이펙트가 **같은 commit
   * 에서** 돈다 — 비우기는 다음 렌더에나 반영되므로, 그사이 **옛 대기열이 새 폴더의 세션으로 나갔다.**
   *
   * 그래서 대기열을 여기(부모)로 올리고 **세션 id 를 열쇠로** 담는다. 보내는 일도 여기서 한다:
   * 세션이 한가해지면 **보고 있지 않아도** 그 세션으로 나간다(대기열의 존재 이유가 그것이다).
   * ⚠ 한 세션에 **한 번에 하나만** 내보낸다(`flushing`) — 두 개가 겹치면 순서가 뒤집힌다.
   * ⚠ 세션이 사라졌으면 조용히 버린다 — 지운 대화로는 보낼 곳이 없다.
   */
  const [queues, setQueues] = useState<Record<string, string[]>>({})
  const flushing = useRef<Set<string>>(new Set())
  const allSessions = useMemo(() => Object.values(s.sessionsByBot).flat(), [s.sessionsByBot])
  useEffect(() => {
    for (const [sid, list] of Object.entries(queues)) {
      if (!list.length || flushing.current.has(sid)) continue
      const info = allSessions.find((x) => x.id === sid)
      if (!info) { setQueues((q) => { const { [sid]: _gone, ...rest } = q; return rest }); continue }
      if (info.state === 'running' || info.state === 'awaiting_input') continue
      if (info.held) continue   // CL-1 · 사람이 멈췄다 — [이어 보내기] 나 새 말이 풀 때까지 붙잡아 둔다
      flushing.current.add(sid)
      const [next, ...rest] = list
      setQueues((q) => ({ ...q, [sid]: rest }))
      void api(`/sessions/${sid}/send`, { body: { text: next } })
        .catch((e) => say(errText('못 보냈어요', e)))
        .finally(() => flushing.current.delete(sid))
    }
  }, [queues, allSessions])
  const queueFor = (sid?: string): string[] => (sid ? queues[sid] ?? [] : [])
  const onQueue = (sid: string, f: (q: string[]) => string[]) => setQueues((qs) => ({ ...qs, [sid]: f(qs[sid] ?? []) }))
  /**
   * 🔴 **껐다 켜면 마지막에 보던 폴더에서 시작한다** (2026-09-15 Dave: «마지막으로 작업했던 프로젝트도
   *    기억하고 그 창에서 시작되면 좋겠어»). 셸은 창을 띄울 때 주소를 **해시 없이** 연다 —
   *    그래서 매번 오케스트레이터로 떨어졌다. 어디에 있었는지는 **기기마다** 다르므로 이 기기에 적어 둔다
   *    (호스트에 두면 폰에서 연 폴더가 맥의 첫 화면을 바꾼다).
   * ⚠ 되돌리기는 **앱을 연 직후 한 번**뿐이다(`restored`) — 나중에도 계속 끌어당기면 사람이 나가려는
   *   화면을 앱이 붙잡는다.
   * ⚠ 그때 없어진 폴더(덜어내기·은퇴)면 **아무 일도 안 한다** — 비어 있는 대화로 들어가느니 기본 화면이 낫다.
   * ⚠ 폰은 첫 화면(Home)에 그대로 머문다 — `view` 는 해시가 아니라 `go()` 가 옮기고, 여기서는 해시만 놓는다.
   */
  /**
   * 🔴 **셸이 보내는 `#notify=1` 로도 알림 센터가 열린다** (2026-09-15 — 실측으로 드러난 구멍).
   *    트레이의 「알림 센터」와 옛 메뉴는 `location.hash = 'notify=1'` 을 쓰는데 **화면이 그 열쇠를
   *    아예 안 읽고 있었다** — 아무 일도 안 일어나고, 게다가 해시가 통째로 갈려 **보던 폴더까지 잃었다.**
   * ⚠ 그래서 열면서 **마지막 폴더로 되돌려 놓는다**(이 기기가 적어 둔 그 자리 · `LAST_KEY`).
   */
  useEffect(() => {
    if (!hash.notify) return
    setModal('notify')
    let back: Record<string, string> = {}
    try { const l = JSON.parse(localStorage.getItem(LAST_KEY) ?? '') as { bot?: string; s?: string }; if (l?.bot) back = l.s ? { bot: l.bot, s: l.s } : { bot: l.bot }; if (l?.bot && dayOn) back = { bot: l.bot, today: '1' } } catch { /* 처음 켠 기기 */ }
    setHashSelf(back)
  }, [hash.notify])
  /**
   * 🔴 **뒤로/앞으로 = 방문 히스토리** (루프 2/10 · 2026-09-15). 종전의 `⌘[ ⌘]` 는 «레일의 이전·다음 폴더»
   *    였다 — 알림·칩으로 여기저기 뛴 뒤 «아까 거기» 로 돌아올 길이 없었다. 브라우저의 뒤로 가기와 같은 뜻으로
   *    고치고, 폴더 순환은 `⌥⌘[ ⌥⌘]` 로 물린다.
   * ⚠ 한 항목은 «폴더+세션» 이다 — 같은 폴더의 다른 세션도 한 걸음이다.
   * ⚠ 뒤로 갔다가 새로 다른 곳으로 가면 앞쪽 가지는 버린다(브라우저와 같다). 같은 곳을 연달아 밟으면 안 쌓는다.
   */
  const hist = useRef<{ list: string[]; i: number; nav: boolean }>({ list: [], i: -1, nav: false })
  useEffect(() => {
    if (!hash.bot) return
    const key = `${hash.bot}|${hash.s ?? ''}${hash.today ? '|t' : hash.todo ? `|d:${hash.todo}${hash.ss ? `~${hash.ss}` : ''}` : hash.full ? '|f' : ''}`
    const h = hist.current
    if (h.nav) { h.nav = false; return }                       // 히스토리로 옮긴 걸음은 다시 안 쌓는다
    if (h.list[h.i] === key) return
    h.list = h.list.slice(0, h.i + 1); h.list.push(key); if (h.list.length > 100) h.list.shift(); h.i = h.list.length - 1
  }, [hash.bot, hash.s, hash.today, hash.todo, hash.ss, hash.full])
  /**
   * S-2 · **밖에서 해시만 갈아끼워도 화면이 따라간다** (2026-09-21 Dave: «알림 버튼을 클릭했을 때 해당 세션으로 이동하는 문제»).
   * 🔴 실측 원인: 앱 **안**의 벨은 `go()` 라 보이는 칸까지 바꾸지만, **맥 알림 배너**는 셸이 `location.hash` 만 놓는다
   *    (`desktop/main.js` 의 `navigate`). 좁음·중간에서는 서랍·홈이 덮인 채라 **뒤에서 폴더만 바뀌고 화면은 그대로** —
   *    누른 사람 눈에는 «아무 일도 안 일어남» 이다. H 의 서랍이 생기면서 더 잘 드러났다.
   * ⚠ 내가 옮긴 걸음(`go`)은 이미 `setView('chat')` 을 한다 — 여기서는 **값이 실제로 바뀐 해시**만 받는다(첫 렌더 포함).
   */
  const seenHash = useRef('')
  useEffect(() => {
    const key = `${hash.bot ?? ''}|${hash.s ?? ''}`
    if (seenHash.current === key) return
    const first = !seenHash.current, self = navSelf.current
    seenHash.current = key; navSelf.current = false
    if (!first && !self && hash.bot && narrow) setView('chat')
  }, [hash.bot, hash.s, narrow])
  const histGo = (dir: -1 | 1) => {
    const h = hist.current; const j = h.i + dir
    if (j < 0 || j >= h.list.length) return
    h.i = j; h.nav = true
    const [b, sid, t] = h.list[j].split('|')
    const [td, ss] = t?.startsWith('d:') ? t.slice(2).split('~') : []
    setHashSelf(td ? { bot: b, todo: td, ...(ss ? { ss } : {}) } : t === 't' ? { bot: b, today: '1' } : { bot: b, ...(sid ? { s: sid } : {}), ...(t === 'f' ? { full: '1' } : {}) }); setView('chat')
  }
  /** AJ · 해시가 비었는데 보던 봇이 있으면 **주소도 도로 채운다** — 화면과 주소가 갈리면 다음 되돌리기가 또 튄다 */
  useEffect(() => { if (!hash.bot && lastBot.current) setHashSelf({ bot: lastBot.current }) }, [hash.bot])
  const restored = useRef(false)
  useEffect(() => {
    if (restored.current || !s.bots.length) return
    restored.current = true
    if (hash.bot) return
    // DY · 맥은 켜면 «오늘» 부터 연다(12/16 Dave 카드 «맨 위 줄»). 보던 폴더는 레일과 주소에 남는다. 폰은 종전대로 마지막 화면으로
    if (!phone) setHashSelf({ bot: dirId, today: '1' })
    try {
      const l = JSON.parse(localStorage.getItem(LAST_KEY) ?? '') as { bot?: string; s?: string; view?: string; today?: boolean }
      if (l?.bot && (l.bot === 'orch' || s.bots.some((b) => b.id === l.bot))) {
        setHashSelf(!phone || l.today ? { bot: l.bot === 'orch' ? dirId : l.bot, today: '1' } : l.s ? { bot: l.bot, s: l.s } : { bot: l.bot })
        /**
         * 🔴 **폰은 화면도 되돌린다** (2026-09-17 Dave: «모바일에서 화면으로 들어가면 마지막 화면이 저장이 안되네»).
         *    `view` 의 초기값은 첫 렌더의 해시로 정해지는데, 해시는 **이 효과가 뒤늦게** 넣는다 — 그래서 폴더는 돌아와도
         *    화면은 «목록» 에 남았다. 마지막에 보던 화면(대화·문서)으로 함께 되돌린다.
         */
        // H · 마지막 화면을 기기별로 기억한다. Z-2 · 그 쪽 하나가 아니라 **거기까지의 온 길**을 세운다 — 되돌아와도 👉 가 제 길로 간다
        if (phone) { const p = (l.view === 'doc' || l.view === 'panel' || l.view === 'list' ? l.view : 'chat') as Page; setNav(goTo(navInit(true), p)) }
      }
    } catch { /* 처음 켠 기기 */ }
  }, [s.bots.length])
  useEffect(() => { if (hash.bot) try { localStorage.setItem(LAST_KEY, JSON.stringify({ bot: hash.bot, s: sessionId ?? '', view, ...(hash.today || hash.todo ? { today: true } : {}) })) } catch { /* */ } }, [hash.bot, hash.today, hash.todo, sessionId, view])
  const unread = s.notifications.filter((n) => !n.read).length
  const waiting = s.notifications.filter((n) => n.kind === 'awaiting' && !n.read).length
  const showDoc = !!bot && (narrow || !!docOpen[bot.id]) && docs.tabs.length > 0   // 넓음은 열 접기(docOpen) · 중간·좁음은 서랍이 열림/닫힘을 맡는다
  /**
   * UN · **폴더를 고르면 할 일 · 문서 · 봇이 함께 선다** (정책 `2026-12-26_정책_통합-화면` 첫 문장 · docs/PRD.md §4.9) — 문서 칸을 아직 여닫은 적
   * 없는 폴더를 넓은 화면에서 고르면 그 폴더의 안내문(readme.md)이 선다. 자판은 안 빼앗는다. 안내문이 없으면 종전대로 두 칸이다.
   * 🔴 한 번 닫은 폴더는 닫힌 채로 둔다 — 고를 때마다 다시 서면 닫는 일이 일이 된다. 탭이 하나도 없을 때 여닫기(⌘⇧D · 머리줄 · ⌘K)는 안내문을 편다.
   */
  const homeDoc = async (id: string) => (await api<{ name: string; rel: string; dir: boolean }[]>(`/bots/${id}/ls?dir=`)).find((x) => !x.dir && /^readme\.md$/i.test(x.name))?.rel ?? null
  const untouched = stage === 'wide' && !!bot && !bot.orchestrator && !dayOn && !peerId && !docs.tabs.length && docOpen[bot.id] === undefined
  useEffect(() => {
    if (!untouched || !bot) return
    let live = true; const id = bot.id
    void homeDoc(id).then((rel) => { if (!live || !rel) return; markAuto(viewKey(id, rel)); docs.open(rel, true); setDocOpen((d) => (d[id] === undefined ? { ...d, [id]: true } : d)) }).catch(() => { /* 못 읽으면 두 칸 그대로 — 다음에 고를 때 다시 본다 */ })
    return () => { live = false }
  }, [untouched, bot?.id])
  const toggleDoc = () => {
    if (!bot) return
    if (docs.tabs.length || narrow) { setDocOpen((d) => ({ ...d, [bot.id]: !d[bot.id] })); return }
    void homeDoc(bot.id).catch(() => null).then((rel) => { const r = rel ?? (bot.orchestrator ? null : OVERVIEW_REL); if (r) { openDoc(r, true); if (rel) markAuto(viewKey(bot.id, rel)) } })
  }
  useEffect(() => { if (bot) keepViews(bot.id, docs.tabs.map((t) => t.rel)) }, [bot?.id, docs.tabs])   // VD · 닫은 문서는 따라오지 않는다
  const toggleDocRef = useRef(toggleDoc); toggleDocRef.current = toggleDoc
  const openDoc = (rel: string, pin = false) => { if (!bot) return; touchDoc(viewKey(bot.id, rel)); docs.open(rel, pin); setDocOpen((d) => ({ ...d, [bot.id]: true })); if (narrow) setView('doc') }
  /**
   * 🔴 **문서 창으로 가는 문은 하나다** — `openInDocPane` (C · 2026-09-19 Dave: «채팅에서 문서를 클릭했는데 문서 창이 닫혀 있으면
   *    열리지 않는다»). 실측 원인은 창이 아니라 **경로**였다: 답변 속 칩은 봇 기준 rel 을 주는데 받는 쪽이 절대경로만 받아
   *    `relOf()` 가 null 을 돌려주고 클릭이 조용히 죽었다(pdf·md·png·폴더 밖 전부, 창 열림/닫힘 무관). 그래서 절대경로든
   *    rel 이든 여기서 한 번 풀고(볼트 안·폴더 밖은 `../` 로 — D), 창이 닫혀 있으면 연다. 볼트 밖은 «루트 밖» 으로 연다(RO · 2026-12-12).
   *  - 사용자 클릭은 언제나 연다. 에이전트(rondo_open)는 **한 턴에 한 번**만 — 방금 손으로 닫은 창을 연달아 다시 여는
   *    짜증을 막는다(같은 세션·같은 턴이면 두 번째부터 무시).
   */
  const agentOpenRef = useRef<string | null>(null)
  const openInDocPane = (p: string, o: { pin?: boolean; source?: 'user' | 'agent'; turnKey?: string } = {}) => {
    if (!bot) return
    let rel = p
    if (p.startsWith('/')) {
      // RO · 볼트 밖도 연다 — 봇 폴더 기준 `../` 사슬로(문서 창이 «루트 밖» 표시를 단다 · 비밀 자리는 호스트가 «열지 않는 파일» 로 답한다)
      const r = botRelOf(bot.abs, s.root, p) ?? relFrom(bot.abs, p)
      if (r === '') return
      rel = r
    }
    if (o.source === 'agent' && o.turnKey) { if (agentOpenRef.current === o.turnKey) return; agentOpenRef.current = o.turnKey }
    openDoc(rel, o.pin)
    // 시안 C · 같은 문서를 다시 골라도(탭이 안 바뀌어도) 트리에 자리를 다시 짚는다 — 탭이 바뀌면 트리가 스스로 짚는다
    if (rel !== OVERVIEW_REL) window.dispatchEvent(new CustomEvent('fb:reveal', { detail: { rel, file: true } }))   // 개요 한 장은 파일이 아니라 트리에 짚을 자리가 없다
  }
  /**
   * UN · 새 문서 (2026-12-26 Dave «손쉽게 새 문서를 만들수도 있어야 해. Obsidian 처럼» · docs/PRD.md §4.9) — 이름을 먼저 묻지 않는다.
   * 보던 문서와 같은 폴더에 «제목 없음» 으로 만들어 열고, 제목 칸에서 적은 말이 파일 이름이 된다. 파일 칸의 폴더 줄 ＋ 는 그 폴더에 만든다.
   */
  const [fresh, setFresh] = useState<{ botId: string; rel: string } | null>(null)
  const newDoc = async (dir?: string) => {
    if (!bot) return
    const a = docs.active; const here = a && showDoc && !a.startsWith('../') && !a.startsWith('/') && a !== OVERVIEW_REL && a.includes('/') ? a.slice(0, a.lastIndexOf('/')) : ''
    try {
      const r = await api<{ rel: string }>(`/bots/${bot.id}/new`, { body: { dir: dir ?? here, name: '제목 없음.md' } })
      setFresh({ botId: bot.id, rel: r.rel }); openInDocPane(r.rel, { pin: true })
    } catch (e) { say(errText('문서를 못 만들었어요', e)) }
  }
  const newDocRef = useRef(newDoc); newDocRef.current = newDoc
  useEffect(() => { const f = (e: Event) => void newDocRef.current((e as CustomEvent<string>).detail); window.addEventListener('fb:newdoc', f); return () => window.removeEventListener('fb:newdoc', f) }, [])
  // 맥락 상황판 이야기의 파일 근거 — 그 봇으로 옮겨 간 뒤에 그 봇 기준 경로로 연다
  useEffect(() => { if (ctxDoc && bot?.id === ctxDoc.botId) { openInDocPane(ctxDoc.rel); setCtxDoc(null) } }, [ctxDoc, bot?.id])   // eslint-disable-line react-hooks/exhaustive-deps
  // 파일명만 적힌 칩이 여러 곳에 있을 때 — 고르기 (G)
  const [pickFile, setPickFile] = useState<{ name: string; rels: string[] } | null>(null)
  useEsc(() => setPickFile(null), !!pickFile)
  useEffect(() => { const f = (e: Event) => setPickFile((e as CustomEvent).detail as { name: string; rels: string[] }); window.addEventListener('fb:pickfile', f); return () => window.removeEventListener('fb:pickfile', f) }, [])
  // 에이전트의 rondo_reveal — 지금 보고 있는 봇의 것만 · J-3 · 요청이 온 기기만(호스트는 'host', 원격은 그 기기 이름)
  const meDevice = s.device.main ? 'host' : s.device.name
  useEffect(() => {
    const r = s.docReq; const rb = s.bots.find((b) => b.id === r?.botId); if (!r || r.action !== 'reveal' || !rb || !(r.botId === bot?.id || (dayOn && !phone && (r.botId === orchBot?.id || (sessOn && (s.sessionsByBot[r.botId] ?? []).some((x) => x.id === ssId)))))) return
    if (r.device && r.device !== meDevice) return
    void openOnThisDevice(rb, r.rel, 'reveal', { main: s.device.main, hostName: s.hostName, phone, say })
  }, [s.docReq?.n])
  /**
   * 🔴 J-4 · 에이전트의 rondo_open — 세션에 남은 요청을 이 기기가 아직 안 열었으면 연다 (2026-10-21 Dave: «띄웠다는데 안 떠 있어»).
   * 신호가 온 순간 다른 봇을 보고 있었거나 연결이 끊겼어도, 그 봇으로 돌아오면 연다. 한 기기에서 한 번만(`fb:docseen`).
   */
  const docSeen = useRef<string[] | null>(null)
  const botSess = bot ? s.sessionsByBot[bot.id] : undefined
  const docSig = `${bot?.id ?? ''}|${meDevice}|${(botSess ?? []).map((x) => x.docReq?.at ?? 0).join(',')}`
  useEffect(() => {
    if (!bot || !botSess || !s.loaded) return
    const p = takeDoc(botSess); if (p) openInDocPane(p.req.rel, { source: 'agent', turnKey: `${p.sid}:${p.req.turn}` })
  }, [docSig, s.loaded])
  /** PO · 플래너에서는 보이는 두 칸의 세션이 부른 것만 연다 — 그 파일을 가진 폴더로 간다 */
  const cellSess = dayOn && !phone && !peerId ? allSessions.filter((x) => x.id === orchSid || x.id === ssId) : []
  useEffect(() => {
    if (!s.loaded || !cellSess.length) return
    const p = takeDoc(cellSess), x = p && cellSess.find((v) => v.id === p.sid); if (p && x) openDocAt(x.botId, p.req.rel, x.id)
  }, [cellSess.map((x) => `${x.id}:${x.docReq?.at ?? 0}`).join(','), s.loaded])
  /** 이 기기가 아직 안 연 요청 하나를 꺼낸다 — 폴더 화면과 플래너의 두 칸이 같이 쓴다 */
  function takeDoc(list: SessionInfo[]) {
    if (!docSeen.current) { try { docSeen.current = JSON.parse(localStorage.getItem('fb:docseen') ?? '[]') } catch { docSeen.current = [] } }
    const seen = docSeen.current ?? []
    const p = pendingDoc(list, meDevice, (k) => seen.includes(k))
    if (!p) return null
    docSeen.current = [...seen, docKey(p.sid, p.req)].slice(-50)
    try { localStorage.setItem('fb:docseen', JSON.stringify(docSeen.current)) } catch { /* 저장 못 해도 이번엔 연다 */ }
    return p
  }
  const addAttach = (a: Att) => {
    // PO · 플래너에서 왼쪽 파일을 첨부하면 오케스트레이터에게 간다 — 그 봇은 볼트 기준 경로로 읽는다
    const abs = a.abs || `${railBot?.abs}/${a.rel}`, day = dayOn && !phone
    setAttachReq((q) => [...q, { ...a, abs, ...(day && orchBot ? { rel: botRelOf(orchBot.abs, s.root, abs) ?? a.rel } : {}) }]); if (day) openOrch(); if (narrow) setView('chat')
  }
  // 열 드래그 — 선이 핸들. 더블클릭은 기본값
  const LAYK = { f: 'sb', t: 'rp', c: 'chat', d: 'chat' } as const
  /** 폭 하나를 정한다 — 늘어나는 칸이 최소 폭 아래로 밀리지 않을 만큼만. 폴더 · 할 일은 150 아래로 끌면 접힌다 */
  const setColW = (k: ColKey, w: number, cap: number) => {
    if (k !== 'c' && w < 150) { setLay((l) => (k === 'f' ? { ...l, sbOpen: false } : { ...l, rpOpen: false })); return }
    const v = Math.round(Math.max(COL_MIN[k], Math.min(COL_MAX[k], cap, w)))
    setLay((l) => ({ ...l, [LAYK[k]]: v, ...(k === 'f' ? { sbOpen: true } : k === 't' ? { rpOpen: true } : {}) }))
  }
  const dragX = (k: ColKey, dir: 1 | -1) => (e: React.PointerEvent) => {
    e.preventDefault(); setDrag('x'); const x0 = e.clientX; const w0 = fit[k]; const cap = w0 + Math.max(0, fit[flexK] - COL_MIN[flexK])
    const mv = (ev: PointerEvent) => setColW(k, w0 + (ev.clientX - x0) * dir, cap)
    const up = () => { setDrag(''); window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up) }
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up)
  }
  /**
   * 레일 정렬 갈래 — 이 기기에만 남는다(어떤 차례로 **보고 싶은지**는 사람마다·기기마다 다르다).
   * ⚠ «직접» 차례 자체는 기기에 안 남는다 — 그건 볼트에 있다(`POST /bots/reorder`).
   */
  // «이름» 갈래는 2026-10-01 에 «마감일» 로 바뀌었다 — 옛 값('name')·모르는 값은 마감일로 읽는다
  const [railSort, setRailSort] = useState<RailSort>(() => { try { const v = localStorage.getItem(RAIL_SORT_KEY); return v && v in RAIL_SORT_LABEL ? (v as RailSort) : 'due' } catch { return 'due' } })
  useEffect(() => { try { localStorage.setItem(RAIL_SORT_KEY, railSort) } catch { /* */ } }, [railSort])
  // A · 오케스트레이터가 `bots_reorder` 로 순서를 바꾸면 **이 기기의 정렬을 «직접» 으로 자동 전환**한다 (2026-09-19 Dave 추천안 승인).
  //   안 그러면 기본값 «이름» 인 기기에서는 도구가 바꾼 차례가 **아예 안 보인다** — 도구는 성공했다는데 화면은 그대로.
  const railReorderSeen = useRef(0)
  useEffect(() => { if (s.railReorder > railReorderSeen.current) { const first = railReorderSeen.current === 0; railReorderSeen.current = s.railReorder; if (!first || railSort !== 'manual') { setRailSort('manual'); say('오케스트레이터가 왼쪽 목록 순서를 바꿨어요 — 정렬을 «사용자» 로 두었어요') } } }, [s.railReorder]) // eslint-disable-line react-hooks/exhaustive-deps
  const [dragBot, setDragBot] = useState<string | null>(null)
  const [overBot, setOverBot] = useState<string | null>(null)
  /**
   * 끌어다 놓기 — **지금 보이는 차례**를 그대로 집어 그 안에서 한 칸을 옮긴다.
   * 🔴 이름 차례로 보다가 끌면 **그 화면 그대로가 시작점**이 된다 — 호스트 목록 순서를 시작점으로
   *    삼으면 놓는 순간 목록이 통째로 뒤바뀐다(«내가 옮긴 건 하나인데 왜 다 움직이지»).
   * ⚠ 옮기고 나면 갈래는 자동으로 «직접» 이 된다 — 안 그러면 이름 차례가 다음 렌더에 도로 덮는다.
   */
  const dropBot = async (targetId: string) => {
    const from = dragBot
    setDragBot(null); setOverBot(null)
    if (!from || from === targetId) return
    const flat = rows.flatMap(([, l]) => l).filter((x) => !x.b.orchestrator).map((x) => x.b.id)
    const i = flat.indexOf(from); const j = flat.indexOf(targetId)
    if (i < 0 || j < 0) return
    flat.splice(i, 1)
    flat.splice(flat.indexOf(targetId) + (j > i ? 1 : 0), 0, from)
    setRailSort('manual')
    try { await api('/bots/reorder', { body: { ids: flat, moved: from } }); await refresh() } catch (e) { say(errText('순서를 못 바꿨어요', e)) }
  }
  /**
   * 레일 차례 — **섹션(PARA)은 그대로 두고 그 안에서만** 정한다 (2026-09-13 Dave:
   * *«각 폴더가 위아래로 드래그 드롭으로 소팅이 안돼. 그리고 상태별로도 소팅되면 좋겠어.
   * (상위 폴더 PARA는 유지)»*).
   *
   * 세 갈래뿐이다 — **마감일**(기본 · 2026-10-01 Dave 지시로 «이름» 을 대체) · **직접**(끌어 놓은 차례) · **상태**.
   * 🔴 **«상태» 도 스스로 자리를 바꾸지 않는다.** 종전 규칙(«활동·상태로 자리를 바꾸지 않는다 —
   *    자리가 흔들리면 눈이 못 따라간다»)은 살아 있다. 다른 점은 **사람이 그 갈래를 고를 때만**
   *    상태가 차례를 정한다는 것이다. 고르지 않으면 마감일 차례 그대로다.
   * ⚠ **직접** 차례는 볼트에 남는다(`POST /bots/reorder`) — 맥에서 맞춘 차례가 폰에서 딴판이면
   *    «내가 옮긴 게 어디 갔지» 가 된다. 그래서 이 갈래만 호스트 목록 순서를 그대로 쓴다.
   * ⚠ 관제는 늘 맨 위이고 끌 수 없다.
   */
  /** BH · «2시간 안» 이 저절로 지나가게 — 1분마다 레일을 다시 매긴다(다른 상태가 안 바뀌어도 초록이 꺼진다) */
  const [minute, setMinute] = useState(0)
  useEffect(() => { const t = window.setInterval(() => setMinute((m) => m + 1), 60_000); return () => window.clearInterval(t) }, [])
  const rows = useMemo(() => {
    const items = s.bots.map((b, i) => ({ b, i, sum: botSummary(b, b.orchestrator ? (s.sessionsByBot[b.id] ?? []).filter(ofOrch) : s.sessionsByBot[b.id] ?? [], s.notifications) }))
    // BH · «방금 끝난 최신 3(2시간 안)» — 봇 사이에서 겨루므로 여기서 한 번에 매긴다(레일·띠·폰 홈이 같은 값을 쓴다)
    const fresh = recentDone(items.map(({ b, sum }) => ({ id: b.id, mood: sum.mood as BotMood, doneAt: sum.doneAt })), Date.now())
    for (const it of items) it.sum.recent = fresh.has(it.b.id)
    // 섹션: 관제 → PARA 번호 오름차순(2 → 3 → 4)
    const cmp = (a: string, b: string) => a.localeCompare(b, 'ko', { numeric: true, sensitivity: 'base' })
    const m = new Map<string, typeof items>()
    // 🔴 고정한 봇은 제 섹션이 아니라 맨 위 「고정」 칸에 선다 (루프 3/10) — 정렬 갈래와 무관하다
    for (const it of items) { const k = it.b.pinned ? '고정' : it.b.section; (m.get(k) ?? m.set(k, []).get(k)!).push(it) }
    const top = (a: string) => (a === '관제' ? 0 : a === '고정' ? 1 : 2)
    const secs = [...m.entries()].sort(([a], [b]) => top(a) - top(b) || cmp(a, b))
    const rank = (x: typeof items[0]) => MOOD_RANK[x.sum.mood as BotMood] ?? 9
    for (const [, list] of secs) {
      list.sort((a, c) => {
        if (a.b.orchestrator !== c.b.orchestrator) return a.b.orchestrator ? -1 : 1
        if (railSort === 'manual') return a.i - c.i           // 호스트가 쥔 차례 그대로
        if (railSort === 'state') { const d = rank(a) - rank(c); if (d) return d }
        return byDue(a.b, c.b)                                  // 마감이 가까운 것부터 · 날짜 없는 폴더는 뒤에 이름순
      })
    }
    return secs
  }, [s.bots, s.sessionsByBot, s.notifications, railSort, minute])
  /**
   * PL · **폴더 찾기** (2026-12-26 Dave: *«거기서 바로 폴더 검색도 할 수 있고 네비게이션 할 수 있게»*) — 12/4 의 거르기 칸(RB)이 늘 보이는 입력칸이 됐다.
   *    판정은 폰과 같은 `core/home.findFolders`(표시 이름 · 경로 · 칸 · 조합 중인 한글). ⚠ ⌘1..9 같은 단축키는 찾기와 무관하게 전체 차례(`rows`)를 쓴다.
   */
  const [railQ, setRailQ] = useState('')
  const found = useFolderFind(rows, s.bots, s.candidates, railQ)
  /** 지금 폴더의 파일을 폈나 — 폴더마다가 아니라 기기마다 하나다. 폴더마다 다르면 옮길 때마다 아래 목록이 오르내린다 */
  const [filesOpen, setFilesOpenS] = useState(() => localStorage.getItem('fb:rfiles') !== '0')
  const setFilesOpen = (v: boolean) => { setFilesOpenS(v); localStorage.setItem('fb:rfiles', v ? '1' : '0') }
  /** LF · 아래 폴더 목록을 접었나 (2026-12-28 Dave: *«PARA 폴더 리스트도 접어서 줄일 수 있어서 파일 리스트를 더 넓게»*) — 파일처럼 기기마다 하나 */
  const [listFold, setListFoldS] = useState(() => localStorage.getItem('fb:rlist') === '0')
  const setListFold = (v: boolean) => { setListFoldS(v); localStorage.setItem('fb:rlist', v ? '0' : '1') }
  /**
   * 🔴 **CF ②·④ · 대화를 받는 동안** (2026-10-19 Dave «전부 A» · 목업 `03_디자인/2026-10-12_로딩-전환-목업`).
   *    종전에는 대화가 오기 전에 칸이 한 번 비었다가(16~44 프레임) 새 대화가 떴다. 이제 머리줄은 곧바로 새 봇·세션이고,
   *    아래는 **옛 대화를 흐리게 남겼다가** 새 대화로 바꾼다(④ A). 0.4초를 넘기면 말풍선 모양 회색 줄(② A),
   *    옛 대화가 없으면(처음 여는 대화) 0.15초 안에는 아무것도 안 띄우고 그 뒤에 회색 줄. 문턱은 `core/loadPhase` 하나.
   * ⚠ 흐린 옛 대화는 **그리기만** 한다 — 눌러도 안 되고(`inert`), 마지막 질문·다시 시도 같은 것은 지금 세션의 대화로만 센다.
   */
  const chatLoading = !!sessionId && !s.chats[sessionId]
  const shownRef = useRef<{ sid: string; items: ChatItem[]; bot: Bot } | null>(null)
  if (sessionId && s.chats[sessionId] && bot) shownRef.current = { sid: sessionId, items: s.chats[sessionId], bot }
  const ghost = chatLoading && shownRef.current && shownRef.current.sid !== sessionId && shownRef.current.items.length ? shownRef.current : null
  const phase = useChatPhase(chatLoading ? sessionId! : '', !!ghost)
  // PO · 할 일을 새 세션으로 넘기는 길 — 할 일 줄 · 상세 창 · 폴더의 할 일 칸이 함께 쓴다
  const giving = useGiving({ say, see: (x, key) => { leaveTodo({ bot: x.botId, sid: x.id, key }); see(x) }, cont: giveTodo, open: (x) => { setWide(false); leaveTodo({ bot: x.botId, sid: x.id, gave: true, key: document.querySelector('.pt-tidy') ? TIDY : undefined }); see(x) } })
  /** 폴더마다 지금 상태 하나 — 왼쪽 줄의 점. 내 답을 기다리는 것이 일하는 것보다 앞이다 */
  const { waitN, botK } = useMemo(() => { const known = new Set(s.bots.map((b) => b.id)), m = new Map<string, 'wait' | 'run'>(); let n = 0; for (const x of allSessions) { if (!known.has(x.botId)) continue; const k = stateOf(x); if (k === 'wait') { n++; m.set(x.botId, 'wait') } else if (k === 'run' && !m.has(x.botId)) m.set(x.botId, 'run') } return { waitN: n, botK: m } }, [allSessions, s.bots, minute])
  if (!bot || !railBot) return <div className="app"><div className="empty">봇이 없어요</div></div>
  const items = sessionId ? (s.chats[sessionId] ?? []) : []
  const pending = sessionId ? (s.pending[sessionId] ?? []) : []
  const cur = sessions.find((x) => x.id === sessionId)
  const touched = useMemo(() => { for (let i = items.length - 1; i >= 0; i--) { const it = items[i]; if (it.kind === 'files') return it.paths } return [] as string[] }, [items])
  // 좁은 창에서는 접힌 게 기본이고, 아이콘 열을 누르면 그 패널만 핀으로 편다
  const sbOpen = !narrow && lay.sbOpen; const rpOpen = !narrow && lay.rpOpen   // 중간·좁음은 흐름 안 패널이 없다 — 서랍(view)뿐
  // UN · 네 칸의 자리와 폭 (`core/columns` · docs/PRD.md §4.9). 저장값은 그대로 두고 그리는 값만 창에 맞춰 줄인다
  const docOn = showDoc && !peerId && !dayOn; const flexK: ColKey = docOn ? 'd' : 'c'
  /**
   * DW · **«넓게» = 대화만 접는다** (2026-12-27 Dave 결정). 폴더 · 할 일 칸은 그대로 두고 대화를 44px 띠로 줄인다. 중간 폭(문서가 서랍)에서는 서랍이 왼쪽 띠만 남기고 창을 채운다.
   * 문서를 닫거나 다른 화면으로 가면 저절로 풀린다 — 대화를 찾는 사람이 띠를 먼저 펴야 하는 일이 없게. ⎋ · 같은 단추 · 띠의 단추로도 돌아온다
   */
  const wideOn = wide && docOn && !phone && (stage === 'wide' || view === 'doc'), wideC = wideOn && stage === 'wide'
  useEffect(() => { if (wide && !wideOn) setWide(false) }, [wide, wideOn])
  useEffect(() => { if (prefill || todoReq || sendReq || attachReq.length || focusReq) setWide(false) }, [prefill, todoReq, sendReq, attachReq, focusReq])   // 대화 칸에 무언가를 보냈다 — 펴서 보여 준다
  useEsc(() => setWide(false), wideOn)
  const fit = useMemo(() => fitCols(winW, { f: lay.sb, t: lay.rp, c: wideC ? STRIP_W : lay.chat }, { f: sbOpen, t: dayOn ? null : rpOpen, d: docOn }), [lay.sb, lay.rp, lay.chat, sbOpen, rpOpen, docOn, dayOn, wideC, winW])
  const shownCols = colKeys(s.cols).filter((k) => (k === 't' ? !dayOn : k === 'd' ? docOn : true))
  const firstOpen = shownCols[0] === 'f' ? sbOpen : shownCols[0] === 't' ? rpOpen : true
  const colX = (k: ColKey) => { let x = 0; for (const c of shownCols) { if (c === k) return x; x += fit[c] + 1 } return x }
  /** 순서는 메인에 하나 — 먼저 화면을 옮기고 저장한다. 저장이 안 되면 제자리로 돌리고 알린다 */
  const saveCols = (cols: string) => { const was = s.cols; dispatch({ type: 'frame', f: { ev: 'cols', cols } }); api('/cols', { body: { cols } }).catch((e) => { dispatch({ type: 'frame', f: { ev: 'cols', cols: was } }); say(errText('칸 순서를 못 바꿨어요', e)) }) }
  /** UN · 할 일 칸을 어떻게 볼까 — 기기마다 */
  const setLook = (k: TodoLook) => { setLookS(k); try { localStorage.setItem('fb:todo-look', k) } catch { /* 꽉 찬 저장소 */ } }
  /** UN · 파일은 왼쪽 폴더 아래에 있다 — 폰은 「폴더」 탭 */
  const openFiles = () => { setFocusSec({ sec: 'files', n: Date.now() }); if (phone) { setPanelTab('files'); setView('panel') } else if (narrow) setView('list'); else setLay((l) => ({ ...l, sbOpen: true, sbPin: true })) }
  const openRp = (sec?: string) => { if (narrow) setView('panel'); else setLay((l) => ({ ...l, rpOpen: true, rpPin: true })); if (sec) setFocusSec({ sec, n: Date.now() }) }
  // EA · 진행 줄의 «뒤에서 도는 일» 단추 → 오른쪽 패널의 그 절을 편다 · 패널에서 [열기] 를 누르면(좁은 화면) 대화로 돌아온다
  const openRpRef = useRef(openRp); openRpRef.current = openRp
  const narrowRef = useRef(narrow); narrowRef.current = narrow
  useEffect(() => {
    const d = () => { if (narrowRef.current) setView('chat') }
    window.addEventListener('fb:drill', d)
    return () => { window.removeEventListener('fb:drill', d) }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  /**
   * 폴더 칩 → **트리에서 그 폴더를 편다** (2026-09-15 Dave: «채팅 본문에서 폴더 및 파일 칩»). 폴더는 읽을 글이
   * 없으니 문서 탭이 아니라 파일 칸이다. `../` 로 봇 폴더 밖(볼트 안)이면 오케스트레이터의 트리로 간다.
   * ⚠ 트리는 `fb:reveal` 이벤트로 듣는다(Panel.tsx) — 화면을 바꾼 직후에는 트리가 아직 없으므로 한 박자 뒤에 쏜다.
   */
  const reveal = (rel: string) => {
    const fire = (r: string) => window.dispatchEvent(new CustomEvent('fb:reveal', { detail: r }))
    if (!rel.startsWith('..')) { openFiles(); fire(rel); return }
    const parts = [...(bot?.rel ? bot.rel.split('/') : [])]
    for (const seg of rel.split('/')) { if (seg === '..') parts.pop(); else if (seg && seg !== '.') parts.push(seg) }
    revealV(parts.join('/'))
  }
  /** 볼트 기준 경로가 어느 폴더 봇의 것인가 — 가장 안쪽 폴더. 없으면 볼트(오케스트레이터) */
  const ownerOf = (vrel: string) => { const b = s.bots.filter((x) => !x.orchestrator && x.rel && (vrel === x.rel || vrel.startsWith(`${x.rel}/`))).sort((a, c) => c.rel.length - a.rel.length)[0]; return b ? { id: b.id, rel: vrel.slice(b.rel.length + 1) } : null }
  /** 칸 안의 말풍선이 가리킨 자리 — 그 봇의 폴더 기준 경로를 볼트 기준으로 바꿔 연다 */
  const revealIn = (b: Bot, rel: string) => revealV(b.orchestrator || !b.rel ? rel : `${b.rel}/${rel}`)
  const face = (size: number) => <FolderBot color={orchBot?.color ?? '#e08850'} size={size} mood={rows.flatMap(([, l]) => l).find((x) => x.b.orchestrator)?.sum.mood ?? 'idle'} mono />
  const orchActs = { files: () => { goFull(orchSid); openFiles() }, inbox: () => { goFull(orchSid); openRp('todo') }, routines: () => { goFull(orchSid); openRp('routines') } }
  const revealV = (vrel: string) => {
    const fire = (r: string) => window.dispatchEvent(new CustomEvent('fb:reveal', { detail: r })), o = ownerOf(vrel)
    if (o && o.id === railBot.id) { openFiles(); if (o.rel) fire(o.rel); return }
    if (o) go(o.id); else goFull()
    window.setTimeout(() => { openFiles(); if (!o || o.rel) fire(o ? o.rel : vrel) }, 450)
  }
  /** 할 일 칸 → 그 폴더의 「할 일」 로. 폰은 패널 화면으로 넘어가고, 맥은 오른쪽 패널을 편다 */
  const goTodo = (botId: string) => { if (botId === orchBot?.id) goFull(); else go(botId); setFocusSec({ sec: 'todo', n: Date.now() }); if (narrow) setView('panel'); else setLay((l) => ({ ...l, rpOpen: true, rpPin: true })) }
  const closeRp = () => { if (narrow) navDismiss(); else setLay((l) => ({ ...l, rpOpen: false, rpPin: false })) }
  const openSb = () => { if (narrow) setView('list'); else setLay((l) => ({ ...l, sbOpen: true, sbPin: true })) }; const closeSb = () => { if (narrow) navDismiss(); else setLay((l) => ({ ...l, sbOpen: false, sbPin: false })) }
  /**
   * H-2 · 쓸기 — 「세 칸 띠」. 판정은 전부 `core/drawer`(순수 · 유닛). 여기서는 손가락이 어디서 시작했는지와 서랍을 손가락에 붙이는 일만.
   * ⛔ 터치 지점이 있는 기기에서만(트랙패드 두 손가락은 wheel 이라 애초에 여기 안 온다) · 글 고르는 중 아님 · 입력칸·칩·발판·메뉴·쓸리는 행 위 아님.
   * ⛔ 코드 블록·표·확대 이미지(`data-consume-x`) 위에서 시작한 가로 끌기는 그 요소가 먹는다 — 끝까지 스크롤한 뒤에야 서랍.
   * ⛔ 첫 10px 이 세로면 끝까지 스크롤이다(|dx| > 2|dy| 일 때만 쓸기).
   */
  const coarse = useMedia('(pointer: coarse)') || (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0) || isDesktop
  /**
   * V · **독을 잡아 위아래로 옮긴다** (2026-09-22 Dave). 자리는 «가운데에서 얼마나» 로 기기에 남고, 그릴 때마다 화면 안으로 가둔다(`core/dock`).
   * ⚠ 탭과 갈라야 한다 — 6px 를 안 넘긴 끌기는 «누른 것» 이라 단추가 제 일을 한다(`isDockDrag`).
   * ⚠ 독의 포인터는 서랍 쓸기로 새면 안 된다(`stopPropagation`) — 독을 잡고 세로로 끄는 동안 채팅이 넘어가면 안 된다.
   */
  /**
   * Z·AD · 폰 **하단 탭**. 2026-09-22 에 「내리면 숨음」으로 만들었다가 2026-09-23 Dave 지시로 **고정**했다 —
   * *«사라지더라도 실제 채팅창이 고정되어 있으니까 의미가 없어»*. 숨어서 버는 자리가 없으면 깜빡임만 남는다.
   * 탭이 없는 때는 둘뿐이다 — **봇 목록**(갈 곳이 목록 자체다)과 **키보드**(입력칸을 가린다).
   */
  /** AD · 폰의 「할 일」과 「폴더」는 **다른 화면**이다 (2026-09-23 Dave) — 같은 서랍을 쓰되 보여 주는 절이 다르다 */
  const [panelTab, setPanelTab] = useState<'todo' | 'files'>('files')
  /**
   * 🔴 **AE (2026-09-23 Dave) — 탭은 채팅·문서·폴더 어디서도 사라지면 안 된다.**
   *    종전 조건이 `!kb` 였는데, `kb` 는 «입력 중이냐» **하나로** 정해진다(그 판정은 사고 4건이 걸린 자리라 안 건드린다).
   *    그런데 **문서를 열면 CodeMirror 가 스스로 초점을 가져간다**(Y 라운드에서 본 그 버릇) — 사람은 아무것도 안 쳤고
   *    키보드도 안 올라왔는데(`--kbh: 0px`) 앱은 «입력 중» 으로 읽어 **문서 화면의 탭이 통째로 사라졌다.**
   *    탭이 숨을 이유는 하나뿐이다 — **키보드가 입력칸을 가리는 채팅 화면**. 문서·폴더에는 입력칸이 없으므로 숨을 이유가 없다.
   */
  const tabsHere = phone && view !== 'list' && !(kb && view === 'chat') && !peerId && !present && !(bot.orchestrator && !dayOn && view === 'chat')   // 편지 창은 제 머리줄에 목록·편지함 단추가 있다
  const dockRef = useRef<HTMLDivElement>(null)
  const [dockY, setDockY] = useState(() => { try { return readDockOffset(localStorage.getItem('fb:docky')) } catch { return 0 } })
  const [dockDrag, setDockDrag] = useState(false)
  const dockG = useRef<{ id: number; y0: number; base: number; moved: boolean } | null>(null)
  const dockFit = (v: number) => clampDockOffset(v, window.innerHeight, dockRef.current?.getBoundingClientRect().height ?? 160)
  useEffect(() => { const f = () => setDockY((v) => dockFit(v)); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f) }, [])
  /* 🔴 **끌기는 창에서 듣는다.** 손잡이는 독의 **맨 위**라 위로 조금만 끌면 손가락이 곧바로 독 밖으로 나간다 —
     요소에 건 `onPointerMove` 는 그 순간 끊겨 **독이 아예 안 움직인다**(실측).
     ⛔ 대신 `setPointerCapture` 를 누르자마자 걸지 마라 — 그러면 독 **단추의 클릭이 사라진다**(실측: H 중간 판 «독 📁» 가 안 열렸다).
     그래서 창(window)에 듣고, 6px 문턱을 넘은 뒤에만 자리를 옮긴다. */
  const dockOff = useRef<(() => void) | null>(null)
  useEffect(() => () => dockOff.current?.(), [])
  const dockDown = (e: React.PointerEvent) => {
    if (e.button !== 0 || dockG.current) return
    e.stopPropagation()
    const g = { id: e.pointerId, y0: e.clientY, base: dockY, moved: false }
    dockG.current = g
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== g.id) return
      const dy = ev.clientY - g.y0
      if (!g.moved && !isDockDrag(dy)) return
      if (!g.moved) { g.moved = true; setDockDrag(true) }
      ev.preventDefault(); setDockY(dockFit(g.base + dy))
    }
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== g.id) return
      dockOff.current?.(); dockG.current = null
      if (!g.moved) return
      setDockDrag(false)
      setDockY((v) => { const f = dockFit(v); try { localStorage.setItem('fb:docky', String(Math.round(f))) } catch { /* */ } return f })
    }
    const off = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); dockOff.current = null }
    dockOff.current = off
    window.addEventListener('pointermove', move, { passive: false }); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up)
  }
  const gref = useRef<{ id: number; x0: number; y0: number; t0: number; lock: '' | 'h' | 'v'; side: 'left' | 'right' | null; dir: 'r' | 'l'; mode: 'open' | 'close' | 'swap'; next: Nav | null; target: HTMLElement; dead: boolean; back?: boolean } | null>(null)
  const [dragSide, setDragSide] = useState<'' | 'left' | 'right'>('')
  const leftRef = useRef<HTMLDivElement>(null); const rightRef = useRef<HTMLDivElement>(null); const scrimRef = useRef<HTMLDivElement>(null); const colsRef = useRef<HTMLDivElement>(null)
  const drawerEl = (side: 'left' | 'right') => (side === 'left' ? leftRef.current : rightRef.current)
  const paintDrag = (side: 'left' | 'right', dx: number, opening: boolean) => { const el = drawerEl(side); if (!el) return; const p = dragProgress(opening, side, dx, el.clientWidth || window.innerWidth * (phone ? 1 : 0.85)); el.style.transition = 'none'; el.style.transform = `translateX(${side === 'left' ? -(1 - p) * 100 : (1 - p) * 100}%)`; if (scrimRef.current) { scrimRef.current.style.transition = 'none'; scrimRef.current.style.opacity = String(p) } }
  const settle = (side: 'left' | 'right') => { requestAnimationFrame(() => { const el = drawerEl(side); if (el) { el.style.transition = ''; el.style.transform = '' } if (scrimRef.current) { scrimRef.current.style.transition = ''; scrimRef.current.style.opacity = '' } }); window.setTimeout(() => setDragSide(''), 260) }
  const swDown = (e: React.PointerEvent) => {
    if (!phone || e.button !== 0 || gref.current || presentOn()) return   // 보여 주는 동안에는 쓸어도 봇 목록이 안 나온다
    const t = e.target as HTMLElement
    if (t.closest?.('.ph-layer, .ev-find, .backdrop, .topw')) return   // PT · 화면을 덮은 층의 손가락은 그 층의 것이다(`swipeClose.ts`)
    const inInput = !!t.closest?.('textarea, input, select, [contenteditable="true"], .cchips, .chat-foot, .composer, .menu, .cpop, .modal, .modal-w, .tsheet, .swwrap:not(.pt-sw), .dock, .zbar')
    const sel = window.getSelection(); const selecting = !!sel && !sel.isCollapsed
    // AH · 🔴 **맨 왼쪽 가장자리에서 잡았을 때만** — 안쪽에서 잡히면 쓸리는 행(할 일·폴더)과 손가락을 두고 다툰다
    if (!fromLeftEdge(e.clientX)) return
    /**
     * 🔴 **가장자리에서 시작하면 남아 있던 글 선택은 치운다** (AH · 실측). 가장자리 밖에서 글 위를 끌면
     *    브라우저가 선택을 남기는데, 그 선택 때문에 **바로 다음 가장자리 쓸기가 통째로 막혔다**
     *    (Z-2 에서 본 것과 같은 부류다). 가장자리를 잡는 것은 «이제 목록을 보겠다» 는 분명한 뜻이라
     *    남은 선택보다 이쪽이 이긴다 — 가장자리 24px 에는 고를 글도 거의 없다.
     */
    if (selecting) { try { window.getSelection()?.removeAllRanges() } catch { /* */ } }
    /**
     * AJ · **목록을 끌어 오면 키보드는 내려간다** (2026-09-24 Dave). 목록을 보겠다는 것은 «지금 쓰던 글은 잠시 두겠다»
     * 는 뜻이라, 키보드가 반쯤 화면을 덮은 채 목록이 열리면 볼 수 있는 폴더가 절반으로 준다.
     */
    try { (document.activeElement as HTMLElement | null)?.blur?.() } catch { /* */ }
    if (!canStartSwipe({ coarse, selecting: false, inInput, consumeX: false })) return
    gref.current = { id: e.pointerId, x0: e.clientX, y0: e.clientY, t0: performance.now(), lock: '', side: null, dir: 'r', mode: 'open', next: null, target: t, dead: false }
  }
  const swMove = (e: React.PointerEvent) => {
    const g = gref.current; if (!g || g.id !== e.pointerId || g.dead || g.lock === 'v') return
    const dx = e.clientX - g.x0, dy = e.clientY - g.y0
    if (!g.lock) {
      const lk = lockOf(dx, dy); if (!lk) return
      if (lk === 'v') { g.lock = 'v'; return }
      const dir = dx > 0 ? 'r' : 'l'
      // 가로로 움직이는 요소가 그 방향으로 더 갈 수 있으면 그 요소가 먹는다 (H-3 ①)
      for (let el: HTMLElement | null = g.target; el && el !== colsRef.current; el = el.parentElement) {
        if (el.dataset.consumeX) { g.dead = true; return }
        if (el.matches('pre, table, .tblwrap, .achips, .cchips, .chat-scroll, .md') && scrollableEats(el, dir)) { g.dead = true; return }
      }
      /**
       * 🔴 **AD (2026-09-23 Dave) — 쓸기는 👉 하나뿐이고 «어디서든 봇 목록» 이다.**
       *    *«왼쪽으로 쓸기 기능은 아예 삭제(탭으로 다 해결됨) · 오른쪽으로 쓸기만 남겨서 어디서든 바로 폴더 리스트»*.
       *    Z-2 의 온 길(스택) 되짚기는 **하단 탭이 대신**한다 — 길이 둘이면 또 «두 가지 뜻» 이 생긴다.
       * 🔴 **갈 데가 없어도 «가로 쓸기» 로는 잡는다**(`next=null`). 안 잡으면 손가락이 글 위를 지나며 **선택을 남기고**,
       *    그 선택 때문에 다음 쓸기가 «글 고르는 중» 으로 막힌다 — 실측으로 한 번 막혔다.
       */
      // PT · 할 일에서 건너온 문서 · 대화면 «‹» 와 같은 뜻이다 — 떠난 화면으로 돌아간다(폴더 목록이 아니다)
      if (dir === 'r' && (retDoc || retTalk)) { g.lock = 'h'; g.back = true; try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId) } catch { /* 합성 이벤트 */ } return }
      const goList = dir === 'r' && view !== 'list'
      g.lock = 'h'; g.dir = dir; g.side = goList ? 'left' : null; g.mode = 'open'; g.next = goList ? goTo(nav, 'list') : null
      if (goList) setDragSide('left')
      try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId) } catch { /* 합성 이벤트 */ }
    }
    if (g.lock === 'h' && g.side) paintDrag(g.side, dx, true)
  }
  const swUp = (e: React.PointerEvent) => {
    const g = gref.current; if (!g || g.id !== e.pointerId) return
    gref.current = null
    if (g.lock !== 'h') return
    try { window.getSelection()?.removeAllRanges() } catch { /* */ }   // 쓸면서 글 위를 지나간 선택은 쓰레기다 — 남기면 다음 쓸기가 «글 고르는 중» 으로 막힌다
    if (g.back) { const dx = e.clientX - g.x0; if (dx > 0 && swipeVerdict(dx, performance.now() - g.t0, window.innerWidth)) backToTodo(); return }
    if (!g.next) { setDragSide(''); return }                            // 갈 데가 없던 쓸기 — 선택만 치우고 끝낸다
    const dx = e.clientX - g.x0, dt = performance.now() - g.t0
    let ok = swipeVerdict(dx, dt, window.innerWidth)
    /**
     * 🔴 **AI · 오른쪽 쓸기는 «봇 목록 보기» 하나뿐이다** (2026-09-24 Dave: *«뒤로 가기 같은 것도 되던데,
     *    그 액션에서 뒤로 가기는 완전히 없애 주면 좋겠습니다 · 단일 용도로만»*).
     *    종전에는 드릴인(서브에이전트) 안에서 👉 가 «드릴에서 나오기» 로 먼저 먹혔다 — 같은 손짓이 자리에 따라
     *    다른 뜻이 되면 못 배운다. 드릴에서 나오는 길은 헤더의 ‹ 하나다.
     */
    if (ok && g.next) setNav(g.next)
    if (g.side) settle(g.side)
    else setDragSide('')
  }
  const swCancel = () => { const g = gref.current; gref.current = null; if (g?.side) settle(g.side) }
  useEffect(() => { if (!narrow) return; const f = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented && view !== 'chat' && !modal && !document.querySelector('.modal-w, .tsheet, .menu')) navClose() }; window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f) }, [narrow, view, modal])
  const stripBots = rows.flatMap(([, it]) => it)
  // 펼친 목록의 행 호버 → 상세 카드 (접힌 스트립의 .fly 와 같은 정보 + 세션·할 일·마지막 메시지)
  const [hov, setHov] = useState<{ id: string; top: number } | null>(null); const hovT = useRef<number | undefined>(undefined)
  const hovIn = (id: string, el: HTMLElement) => { const r = el.getBoundingClientRect(); window.clearTimeout(hovT.current); hovT.current = window.setTimeout(() => setHov({ id, top: r.top }), 300) }
  const hovOut = () => { window.clearTimeout(hovT.current); setHov(null) }
  /** 레일 우클릭 메뉴 — 폴더 줄에서 지우기(연결 해지)·은퇴 */
  const [railCtx, setRailCtx] = useState<{ x: number; y: number; id: string; name: string } | null>(null)
  const [footRef2, footTight] = useTightRow()

  const hovRow = hov ? stripBots.find((x) => x.b.id === hov.id) : undefined
  // 트리 우클릭 «여기서 에이전트 시작» · «새 폴더 만들기 → 시작» — 볼트 상대 경로로
  const startAt = async (rel: string, botId?: string) => { if (botId) { go(botId); return } if (!bot.orchestrator && rel.startsWith(`${bot.rel}/`) && !(await askConfirm({ title: '폴더가 겹쳐요', body: `상위 봇 ${bot.name} 와 폴더가 겹쳐요. 그래도 여기서 시작할까요?`, ok: '여기서 시작' }))) return; const provider = await pickAgent(rel); if (!provider) return; try { const b = await api<Bot>('/bots/start', { body: { rel, provider } }); await refresh(); go(b.id); say(`${b.name} 에서 시작했어요`) } catch (e) { say(errText('못 시작했어요', e)) } }
  // BO · 누르는 순간 그 세션으로 간다 — 만들기는 뒤에서(`newSession.ts`). ⛔ 여기서 호스트 답이나 /state 를 기다리지 않는다
  const newSession = async () => { const o = dayOn && !phone && orchBot ? orchBot : null, l = o ? orchSessions : sessions; startSession({ bot: o ?? bot, name: `${(o ?? bot).orchestrator ? '주제' : '세션'} ${l.filter((x) => sessArea(x) === 'chat').length + 1}`, defaults: s.defaults, dispatch, go, prev: o ? orchSid : sessionId, say, after: () => void refreshModels() }) }
  /**
   * DQ · 딥링크 `?ask=` — 그 봇 입력칸에 채우기만 한다(보내지 않음 · `core/deepAsk`). `s` 가 있고 목록에 있으면 그 세션,
   *   없으면 새 세션을 열어 채운다(보던 대화에 바깥 질문이 끼지 않게). 쓰다 만 글은 덮지 않고 빈 줄 하나 뒤에.
   * ⚠ `ask` 는 주소에서 곧바로 뗀다 — 남겨 두면 새로고침·다시 켤 때마다 또 채운다. 같은 주소는 한 번만 쓴다(`askTook`).
   * ⚠ 봇 목록이 오기 전에는 기다린다 — 모르는 봇이면 채우지 않는다(엉뚱한 봇의 입력칸에 들어가지 않게).
   */
  const askTook = useRef('')
  useEffect(() => {
    if (hash.ask == null || !s.loaded) return
    const key = `${hash.bot ?? ''}|${hash.s ?? ''}|${hash.ask}`
    if (askTook.current === key) return
    askTook.current = key
    const text = cleanAsk(hash.ask)
    const target = hash.bot && s.bots.some((b) => b.id === hash.bot) ? hash.bot : ''
    const keep = hash.s && sessions.some((x) => x.id === hash.s) ? hash.s : ''
    setHash({ ...(hash.bot ? { bot: hash.bot } : {}), ...(keep ? { s: keep } : {}) })
    if (!text || !target || bot?.id !== target) { if (hash.ask && !text) say('바깥에서 온 글이 비었거나 4,000자를 넘어 채우지 않았어요'); return }
    if (!keep) void newSession()
    else if (target === orchBot?.id && !phone) openOrch(keep)
    setPrefill(FILL_BLOCK + text)
    if (phone) setView('chat')
  }, [hash.ask, hash.bot, hash.s, s.loaded, s.bots]) // eslint-disable-line react-hooks/exhaustive-deps
  /**
   * 전역 단축키 — **맥 앱의 상식대로** (2026-09-13 Dave: «맥 기본 단축키로»).
   *
   * 🔴 **전부 ⌘(⌃) 를 낀다.** 맨 글자 단축키를 두면 **입력칸에 글자를 치는 순간 명령이 돈다** —
   *    채팅·문서·이름 바꾸기가 전부 글 쓰는 화면이라 여기서는 맨 글자를 절대 쓰지 않는다.
   * ⛔ **텍스트 편집 단축키(⌘Z·⌘C·⌘V·⌘A·⌘F)는 우리가 가로채지 않는다** — 맥의 기본 동작과
   *    편집기(CodeMirror)의 것이 이긴다. 가로채는 순간 «실행 취소가 안 되는 앱» 이 된다.
   * ⚠ 목록은 `KEYS` 한 곳에 있고 ⌘/ 가 그 목록을 그대로 보여 준다 — 표와 동작이 갈리지 않게.
   */
  // 보여 주기 보기 켜기 · 끄기 — ⌘⇧P 와 명령 팔레트가 같이 쓴다. ⚠ 편지 창에서는 켜지 않는다(끝내는 단추가 채팅 머리줄에만 있다)
  const togglePresent = () => { if (presentOn()) { setPresent(false); return } if (peerId || dayOn) { say('보여 주기는 세션 화면에서 켤 수 있어요'); return } setModal(null); setPresent(true) }
  const togglePresentRef = useRef(togglePresent); togglePresentRef.current = togglePresent
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey)) return
      const key = e.key.toLowerCase()
      const hit = (want: string, shift = false) => key === want && e.shiftKey === shift && !e.altKey
      // ⌘P — 명령 팔레트. ⚠ 브라우저의 «인쇄» 를 덮으므로 반드시 막는다
      if (hit('p')) { e.preventDefault(); setModal((m) => (m === 'palette' ? null : 'palette')); return }
      // ⌘⇧P — 보여 주기 보기. 같은 키로 끈다. ⎋ 로는 끄지 않는다(보여 주다가 ⎋ 를 눌렀는데 봇 목록이 드러나면 곤란하다)
      if (hit('p', true)) { e.preventDefault(); togglePresentRef.current(); return }
      if (hit('b')) { e.preventDefault(); setLay((l) => ({ ...l, sbOpen: !l.sbOpen })); return }
      if (hit('b', true)) { e.preventDefault(); if (planOn || sessOn || habOn) window.dispatchEvent(new Event('fb:orch')); else setLay((l) => ({ ...l, rpOpen: !l.rpOpen })); return }
      if (hit('d', true) && bot) { e.preventDefault(); toggleDocRef.current(); return }
      if (hit('e') && (e.metaKey || !/Mac/.test(navigator.platform)) && bot && !dayOn && !peerId) { e.preventDefault(); void newDocRef.current(); return }   // ⚠ 맥의 ⌃E 는 «줄 끝으로» 다 — 가로채지 않는다
      if (hit(',')) { e.preventDefault(); setModal('settings'); return }
      if (hit('/') || key === '?') { e.preventDefault(); setModal((m) => (m === 'keys' ? null : 'keys')); return }
      // ⌘K — 검색 (2026-10-02 Dave · 시안 A). 폴더 고르기는 ⌘⇧N 에 남는다
      if (hit('k')) { e.preventDefault(); setModal((m) => (m === 'search' ? null : 'search')); return }
      if (hit('n')) { e.preventDefault(); void newSession(); return }
      if (hit('n', true)) { e.preventDefault(); setModal('picker'); return }
      if (hit('u', true)) { e.preventDefault(); setModal('notify'); return }
      // EC · ⌘J — 내 답을 기다리는 다음 세션으로(Jump). ⚠ 브라우저의 «다운로드»(⌃J)를 덮으므로 반드시 막는다
      if (hit('j')) { e.preventDefault(); jumpWaitRef.current(); return }
      // ⌘1..9 · ⌘[ ⌘] — 폴더 사이를 옮긴다 (레일 순서 그대로)
      const flat = rows.flatMap(([, l]) => l.filter((x) => !x.b.orchestrator).map((x) => x.b.id))   // PO · 오케스트레이터는 플래너 안에 있다
      if (/^[1-9]$/.test(key)) { const t = flat[Number(key) - 1]; if (t) { e.preventDefault(); go(t) } return }
      if (key === '[' || key === ']') {
        e.preventDefault()
        // ⌥ 를 누르면 «레일의 이전·다음 폴더» · 아니면 «방문 히스토리 뒤로·앞으로» (루프 2/10)
        if (e.altKey) { const i = flat.indexOf(railBot?.id ?? ''); if (i < 0 || flat.length < 2) return; go(flat[(i + (key === ']' ? 1 : -1) + flat.length) % flat.length]); return }
        histGo(key === ']' ? 1 : -1)
      }
    }
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k)
  }, [bot?.id, rows, sessions.length, dayOn, planOn, sessOn, habOn, peerId, orchSid, orchSessions.length])
  /**
   * 🔴 **EC · ⌘J — «내 답을 기다리는» 다음 세션으로 뛴다** (2026-11-11). 승인·질문 카드가 걸린 세션을 최근에 움직인 것부터 차례로 돈다.
   *    목록은 상황판 띠 «내 답을 기다림» 과 **같은 원천**이다(`core/sessionTabs.waitingOrder` — 띠의 `useLocalWaiting` 도 이것을 쓴다 · 따로 세지 않는다).
   *    지금 세션이 그 목록에 있으면 그다음 것으로(끝이면 처음으로), 없으면 맨 앞으로. 뛴 뒤에는 그 세션의 카드에 초점을 둔다 — ↩ 허용 · ⎋ 거부.
   *    폰에는 키가 없다 — 띠의 [답하기] 가 같은 목록의 세션으로 간다.
   */
  const jumpAt = useRef('')
  const jumpWait = () => {
    const order = waitingOrder(Object.values(s.sessionsByBot).flat(), (id) => s.bots.some((b) => b.id === id))
    const day = dayOn && !phone, at = day ? (order.some((x) => x.id === jumpAt.current) ? jumpAt.current : ssId) : sessionId   // 플래너에는 대화가 둘 서 있다 — 마지막으로 뛴 자리에서 센다
    const next = nextWaiting(order.map((x) => x.id), at)
    const x = order.find((o) => o.id === next)
    if (!x) { say('기다리는 세션이 없어요'); return }
    setModal(null)
    jumpAt.current = x.id
    if (day) see(x); else if (x.id !== sessionId) go(x.botId, x.id)
    setWide(false); setCardFocusReq({ sid: x.id, n: Date.now() })
  }
  const jumpWaitRef = useRef(jumpWait); jumpWaitRef.current = jumpWait
  /** 맥 메뉴바에서 온 명령 — 같은 일을 하는 문이 둘이어도 **동작은 한 곳**이다 */
  useEffect(() => {
    const off = desk?.onCmd?.((c: string) => {
      if (c === 'settings') setModal('settings')
      else if (c === 'keys') setModal('keys')
      else if (c === 'palette') setModal('palette')
      else if (c === 'picker') setModal('picker')
      else if (c === 'search') setModal('search')
      else if (c === 'cleanup') setModal('cleanup')
      else if (c === 'routines') setModal('routines')
      else if (c === 'notify') setModal('notify')
      else if (c === 'new-session') void newSession()
      // ⚠ 보내기는 **입력칸이 쥐고 있다** — 메뉴는 그 자리에 신호만 보낸다(같은 길을 두 벌 만들지 않는다)
      else if (c === 'send') window.dispatchEvent(new Event('fb:send'))
      // BP · 셸이 배율을 바꿨다 — 지금 몇 % 인지 잠깐 보여 준다(⌘0 이 되돌리는 길이라는 것까지)
      // 여러 맥 — 셸이 맥을 바꾸는 중이다(화면을 다시 읽기 직전 1~2초)
      else if (c.startsWith('moving:')) say(`${c.slice(7)}로 옮기는 중…`)
      else if (c.startsWith('zoom:')) say(c === 'zoom:100' ? '화면 크기 100% (실제 크기)' : `화면 크기 ${c.slice(5)}% · ⌘0 으로 되돌리기`)
    })
    return off
  }, [bot?.id, sessions.length, dayOn, orchSid, orchSessions.length])
  // H · 같은 부품을 세 단계가 나눠 쓴다 — 넓음은 흐름 안, 중간·좁음은 서랍 안. 데이터(순서·표시 이름·확인 대기 점)는 한 곳(rows)
  /** DY · 다른 폴더의 문서 — 그 폴더로 간 다음 문서 칸에 연다(맥락 상황판과 같은 길) */
  const openDocAt = (b: string, rel: string, sid?: string) => {
    const o = b === orchBot?.id && !phone ? ownerOf(rel) : null   // 볼트 기준 경로면 그 파일을 가진 폴더로 간다 — 오케스트레이터 화면으로 넘어가지 않는다
    if (o?.rel) { go(o.id); setCtxDoc({ botId: o.id, rel: o.rel }) } else { if (b === orchBot?.id) goFull(sid); else go(b, sid); setCtxDoc({ botId: b, rel }) }
  }
  const homeEl = <Home onStart={(rel) => void startAt(rel)} onFind={openFind} onToday={openToday} todayN={today.d ? todayLeft(today.d) : 0} openCtx={openCtx} onPeer={openPeer} rows={rows} bot={railBot} go={go} setModal={setModal} onSess={() => openSess()} waiting={waiting} onAsk={(text) => { go('orch'); if (text) setSendReq({ botId: 'orch', text, n: Date.now() }); else setFocusReq(Date.now()) }} say={say} railSort={railSort} setRailSort={setRailSort} prefetch={prefetch} />
  const railFilesEl = <RailFiles bot={railBot} open={filesOpen} setOpen={setFilesOpen} focusSec={focusSec} onOpen={(rel, pin) => (dayOn || railBot.id !== bot.id ? openDocAt(railBot.id, rel) : openInDocPane(rel, { pin }))} onAttach={(rel, dir) => addAttach({ rel, abs: `${railBot.abs}/${rel}`, dir })} onStartAt={startAt} touched={touched} tick={s.filesTick[railBot.id]} say={say} active={showDoc ? docs.active : null} />
  /** PL · 폴더 줄 하나 — «지금 폴더» 칸과 아래 목록이 같은 것을 쓴다(끌어 놓기 · 우클릭 · 마감 바꾸기까지) */
  const railRow = ({ b, sum }: Row[1][number], where: 'cur' | 'list') => { const here = b.id === bot.id && view !== 'list' && !peerId && !dayOn, dot = botK.get(b.id)
    return <button key={b.id} data-id={b.id} className={`brow ${where === 'cur' ? 'cur' : ''} ${here ? 'on' : ''} ${railQ.trim() && where === 'list' && found.at === b.id ? 'kb' : ''} ${sum.unread ? 'unread' : ''} ${overBot === b.id ? 'dover' : ''} ${dragBot === b.id ? 'dsrc' : ''} ${fm.home === b.id ? 'fhome' : ''}`} aria-current={here ? 'page' : undefined}
      draggable={!b.orchestrator}
      onDragStart={(e) => { setDragBot(b.id); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/x-fb-bot', b.id) }}
      onDragEnd={() => { setDragBot(null); setOverBot(null) }}
      onDragOver={(e) => { if (!dragBot || b.orchestrator || dragBot === b.id || where === 'cur') return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; setOverBot(b.id) }}
      onDragLeave={() => setOverBot((x) => (x === b.id ? null : x))}
      onDrop={(e) => { if (where === 'cur') return; e.preventDefault(); void dropBot(b.id) }}
      onContextMenu={(e) => { e.preventDefault(); hovOut(); if (!b.orchestrator) setRailCtx({ x: e.clientX, y: e.clientY, id: b.id, name: b.name }) }} onClick={() => { hovOut(); railGo(b.id) }} onMouseEnter={(e) => hovIn(b.id, e.currentTarget)} onMouseLeave={hovOut}><FolderBot color={b.color} size={ICON_PX[iconSz]} mood={sum.mood} unread={sum.unread} recent={sum.recent} mono /><span className="n"><BotName b={b} q={where === 'list' ? railQ : ''} chip={!dot} onDue={b.due && !b.orchestrator ? (el) => editDue(b, anchorOf(el)) : undefined} />{b.rel.split('/').length > 2 ? <small>{b.rel.slice(0, b.rel.lastIndexOf('/'))}</small> : null}</span>{fm.home === b.id && s.focus?.phase === 'focus' ? <FocusLeft /> : null}{dot ? <Dot k={dot} title={STATE_LABEL[dot]} /> : b.due || b.todoDue || (fm.home === b.id && s.focus?.phase === 'focus') ? null : <time>{fmtTime(sum.t)}</time>}</button> }
  /** 폴더로 가면 찾기는 비운다 — 다음에 볼 때 목록이 걸러진 채면 폴더가 없어진 것처럼 보인다 */
  const railGo = (id: string) => { setRailQ(''); go(id) }
  const curRow = stripBots.find((x) => x.b.id === railBot.id && (!x.b.orchestrator || orchFull))
  const planOrder = stripBots.map((x) => x.b.id).join('|')
  const idle = s.candidates.filter((c) => !c.active).length, searching = !!railQ.trim()
  /** LF · 접는 까닭이 «파일을 넓게» 라서 파일이 펴져 있을 때만 접힌다 — 파일까지 닫으면 왼쪽이 통째로 빈다. 찾는 동안에는 결과를 보여야 하니 잠깐 펴진다 */
  const canFold = !!curRow && filesOpen, folded = canFold && listFold && !searching
  const sortOpts = (Object.keys(RAIL_SORT_LABEL) as RailSort[]).map((k) => ({ k, label: RAIL_SORT_LABEL[k], hint: RAIL_SORT_HINT[k] }))
  const sidebarEl = <div className={`col side left ${folded ? 'lfolded' : ''}`} style={{ width: stage === 'wide' ? fit.f : undefined }}>
        <div className="hdr"><FolderBot color="#e08850" size={16} mood={waiting ? 'wait' : 'idle'} mono /><span className="ttl">Folder Bot</span><span className="sp" /><AskChip go={go} /><div className="acts"><button className="ib" onClick={closeSb} title="목록 접기 (⌘B)"><Icon n="panel" size={14} /></button></div></div>
        <div className="td-top">
          {/* PL · 맨 위 두 줄 — 플래너(모든 할 일 · 오늘) · 찾기(⌘K). «폴더 선택 · 시작» 은 폴더 찾기 옆의 + 가 됐다. 같은 입구를 두 번 두지 않는다 */}
          <TodayRail on={dayOn && view !== 'list'} open={openToday} left={today.d ? todayLeft(today.d) : 0} wait={waitN} />
          <button className="nav nsearch" onClick={() => setModal('search')}><Icon n="search" size={14} /><span>찾기</span><span className="bd kb">⌘K</span></button>
        </div>
        {/* 띠는 있을 때만 — 내 답을 기다림 · 끝남 · 도는 일 · 집중 */}
        <WaitBand go={go} open={openCtx} compact />
        <DoneBand go={go} compact />
        <RunBand go={go} compact />
        {/* 🔴 PL · **지금 폴더는 늘 여기** (2026-12-26 Dave) — 플래너를 볼 때도, 목록을 굴려도 그 자리다. 한 번 누르면 하던 폴더로 돌아간다 */}
        {curRow ? <CurFolder open={filesOpen} fill={folded} row={railRow(curRow, 'cur')} files={railFilesEl} /> : null}
        <FolderFind f={found} set={setRailQ} onGo={railGo} onStart={(rel) => { setRailQ(''); void startAt(rel) }} onAdd={() => setModal('picker')} addTip={`폴더 선택 · 시작${idle ? ` — 후보 ${idle}` : ''}`}
          sort={<RailSortBtn opts={sortOpts} cur={railSort} set={(k) => setRailSort(k as RailSort)} n={s.bots.filter((b) => !b.orchestrator).length} onFolders={() => setModal('folders')} />}
          fold={canFold ? { on: folded, set: (v) => { setRailQ(''); setListFold(v) } } : undefined} />
        <div className="sb-list">
          {searching && !found.keys.length ? <div className="kv rnohit">«{railQ.trim()}» 이 든 폴더가 없어요</div> : null}
          {/* DB · 바깥 상대(할일이)가 묻는 중·방금 답한 세션 — 봇 섹션보다 위에 한 번만 보면 찾게 */}
          {searching ? null : <AskStrip go={go} />}
          {found.rows.map(([sec, all]) => { const list = searching ? all : all.filter((x) => !x.b.orchestrator);   // PO · 오케스트레이터는 플래너 안에 있다 · 🔴 LS · 지금 폴더도 빼지 않는다 — 누른 줄이 사라지면 어디에 있던 폴더인지 잃는다
            return <div key={sec}>
            {list.length ? <div className="secl">{sec === '관제' ? '볼트' : sec}</div> : null}
            {list.map((x) => railRow(x, 'list'))}
            {/* BQ-9 · 「연결」 절 — 관제 바로 아래(목업 ①A). 상대가 없으면 안 그린다 */}
            {sec === '관제' && !searching ? <BridgeRail active={peerId} onOpen={openPeer} /> : null}
          </div> })}
          {found.cands.length ? <div className="rcand"><div className="secl">아직 시작 안 한 폴더</div>
            {found.cands.map((c) => <button key={c.rel} data-rel={c.rel} className={`brow ${found.at === c.rel ? 'kb' : ''}`} title={c.rel} onClick={() => { setRailQ(''); void startAt(c.rel) }}><Icon n="folder" size={16} /><span className="n"><span className="bname"><b className="dn"><Hit q={railQ} name={c.name} /></b></span></span><span className="go">시작</span></button>)}</div> : null}
        </div>
        {hovRow ? <HoverCard b={hovRow.b} sum={hovRow.sum} top={hov!.top} left={s.cols.indexOf('f') < 2 ? colX('f') + fit.f + 6 : colX('f') - 306} /> : null}
        {/* 레일 우클릭 — **지우기 · 은퇴** (2026-09-13 Dave 정정).
            🔴 **«지우기» 는 폴더를 지우지 않는다 — 에이전트 연결을 끊어 레일에서 덜어낼 뿐이다**
               (Dave: *«실제 폴더를 삭제하는게 아니라 에이전트 연동 삭제라는 뜻이야. 즉 좌측에서 덜어내는거지»*).
               폴더·문서·세션 기록은 디스크에 그대로 있고, 같은 폴더를 다시 고르면 그 자리에서 이어진다.
            ⛔ **폴더를 실제로 옮기는 «폴더 삭제» 는 뺐다** — 한 번의 우클릭 뒤에 되돌리기 어려운 일을
               두지 않는다. 파일을 치우는 건 파인더(또는 트리의 휴지통)의 몫이다.
            ⚠ 은퇴는 남아 있다 — 그건 «끝난 일» 을 Archive 로 옮겨 **볼트의 일부로 남기는** 다른 일이다. */}
        {railCtx ? <Float at={{ x: railCtx.x, y: railCtx.y }} onClose={() => setRailCtx(null)} className="menu ctx"><div style={{ display: 'contents' }} onClick={() => setRailCtx(null)}>
          <div className="h">{railCtx.name}</div>
          <button onClick={async () => { const b = s.bots.find((x) => x.id === railCtx.id); try { await api('/bots/pin', { body: { id: railCtx.id, on: !b?.pinned } }); say(b?.pinned ? '고정을 풀었어요' : '맨 위에 고정했어요'); await refresh() } catch (e) { say(errText('고정을 못 바꿨어요', e)) } }}><Icon n="pin" size={13} /><span style={{ flex: 1 }}>{s.bots.find((x) => x.id === railCtx.id)?.pinned ? '고정 풀기' : '맨 위에 고정'}</span><span className="k">3개까지</span></button>
          {s.bots.find((x) => x.id === railCtx.id)?.orderedBy === 'user' ? <button className="unfix" onClick={async () => { try { await api('/bots/unfix', { body: { id: railCtx.id } }); say('순서 고정을 풀었어요 — 오케스트레이터가 옮길 수 있어요'); await refresh() } catch (e) { say(errText('순서 고정을 못 풀었어요', e)) } }}><Icon n="sort" size={13} /><span style={{ flex: 1 }}>순서 고정 해제</span><span className="k">끌어 놓은 자리</span></button> : null}
          <button onClick={() => { const b = s.bots.find((x) => x.id === railCtx.id); if (b) pickColor(b) }}><span className="csdot" style={{ background: s.bots.find((x) => x.id === railCtx.id)?.color }} /><span style={{ flex: 1 }}>색 바꾸기</span></button>
          <button onClick={async () => { try { await api(`/bots/${railCtx.id}/stop`, { body: {} }); say(`${railCtx.name} 을 목록에서 뺐어요 — 폴더는 그대로예요`); await refresh(); go('orch') } catch (e) { say(errText('목록에서 못 뺐어요', e)) } }}><Icon n="x" size={13} /><span style={{ flex: 1 }}>목록에서 빼기</span><span className="k">폴더 유지</span></button>
          <button onClick={async () => { const c = railCtx; if (!(await askConfirm({ title: `${c.name} 봇을 은퇴시킬까요?`, body: '폴더를 Archive 로 옮기고 봇을 쉬게 해요. 세션 기록은 보관돼요.', ok: '은퇴', danger: true }))) return; try { const r = await api<{ to: string }>(`/bots/${c.id}/retire`, { body: {} }); say(`${r.to} 로 은퇴`); await refresh(); go('orch') } catch (e) { say(errText('못 은퇴시켰어요', e)) } }}><Icon n="archive" size={13} /><span style={{ flex: 1 }}>은퇴 (Archive 로)</span></button>
        </div></Float> : null}
        {/* ⛔ 맥에서는 사용량을 앱 안에 안 그린다 — **메뉴바에서만** 본다 (2026-09-13 Dave: «맥에서는 그냥 메뉴바 안에서만 이게 보이면 좋겠어»).
            폰은 첫 화면 위 스트립 하나로 남는다. 두 표면 다 있으면 같은 숫자가 두 번 보이고 아래 줄이 또 비좁아진다. */}
        <div className="sbtiles"><ContextLine open={openCtx} /><NumRow setModal={setModal} /></div>
        <div className="sb-foot two">
          <div className={`r2${footTight ? ' tight' : ''}`} ref={footRef2}><MacSwitcher hostName={s.hostName} online={s.online === 'on'} /><MrBadge />{s.inbox ? <span className="bd">Inbox {s.inbox}</span> : null}<UpdateChip version={s.version} st={upd} onCheck={updCheck} onApply={() => { if (upd?.staged?.ready) setUpdAsk(upd.staged.version) }} />{updAsk && upd ? <UpdateAsk st={upd} onApply={updApply} onLater={() => setUpdAsk('')} onDawn={desk?.update?.dawn ? updDawn : undefined} /> : null}</div>
          {!s.device.main ? <HostUpdateChip say={say} hostName={s.hostName} mine={upd?.current} /> : null}
          <MacOthers />
        </div>
      </div>
  const stripEl = <div className="strip left" onClick={(e) => { if (mid && e.target === e.currentTarget) setView('list') }}><button className="ib" onClick={openSb} title={mid ? '봇 목록 (덮여서 열림)' : '목록 펼치기 (⌘B)'}><Icon n="panel" size={14} /></button><div className="gap" />
        <button className={`ib ${dayOn ? 'on' : ''}`} onClick={openToday} aria-label="플래너"><Icon n="plan" size={14} />{today.d && todayLeft(today.d) ? <span className="bd">{todayLeft(today.d)}</span> : null}<span className="fly"><b>플래너</b><span>{today.d ? `오늘 남은 일 ${todayLeft(today.d)}` : ''}</span></span></button>
        <button className="ib" onClick={() => setModal('picker')}><Icon n="fplus" size={14} /><span className="fly"><b>폴더 선택 · 시작</b><span>후보 {s.candidates.filter((c) => !c.active).length}</span></span></button>
        <button className="ib" onClick={openFiles} aria-label="파일"><Icon n="folder" size={14} /><span className="fly"><b>파일</b><span>{railBot.rel || '볼트'}</span></span></button>
        <button className="ib" onClick={() => setModal('notify')}><Icon n="bell" size={14} />{unread ? <span className="bd">{unread}</span> : null}<span className="fly"><b>알림</b><span>{unread ? `읽지 않음 ${unread}` : '없음'}</span></span></button>
        <div className="gap" />
        {/* PL · 띠에서도 지금 폴더가 먼저, 선 하나 아래 모든 폴더(LS · 지금 폴더도 제자리에) */}
        {[...(curRow ? [curRow] : []), ...stripBots.filter((x) => !x.b.orchestrator)].map(({ b, sum }, i) => <button key={curRow && !i ? 'cur' : b.id} className={`bot ${b.id === fm.home && s.focus?.phase === 'focus' ? 'fhome' : ''} ${curRow && !i ? 'cur' : ''} ${b.id === bot.id && !dayOn ? 'on' : ''} ${sum.unread ? 'unread' : ''}`} onPointerEnter={() => prefetch(b.id)} onPointerDown={() => prefetch(b.id)} onClick={() => go(b.id)}><FolderBot color={b.color} size={17} mood={sum.mood} unread={sum.unread} recent={sum.recent} mono /><span className="fly"><b><Mid s={b.displayName} /></b><span><span className={`dot ${stateDot(sum.state ?? undefined)}`} style={{ marginRight: 5 }} />{sum.text}</span><span className="t3">{b.section} · {fmtTime(sum.t)}</span></span></button>)}
      </div>
  const docwrapEl = showDoc ? <div className="docwrap" style={{ flex: 1, display: 'flex', minWidth: 0 }}><DocPane fresh={fresh && fresh.botId === bot.id ? fresh.rel : null} onFresh={(rel) => setFresh(rel ? { botId: bot.id, rel } : null)} onNew={() => void newDoc()} bot={bot} docs={docs} filesTick={s.filesTick[bot.id]} ov={bot.orchestrator ? undefined : { tick: `${s.filesTick[bot.id] ?? 0}|${sessions.map((x) => (x.state === 'awaiting_input' ? x.id : '')).join('')}|${(s.todos[bot.id] ?? []).map((t) => `${t.line}${t.done ? 1 : 0}${t.proposed ? 1 : 0}${t.due ?? ''}`).join(',')}`, askOn: oref && oref.botId === bot.id ? oref.ref.title : '', onAsk: (r) => { setOref({ botId: bot.id, ref: r }); setFocusReq((n) => n + 1); if (phone) setView('chat') }, onSay: (t) => { setPrefill(t); if (phone) setView('chat') }, go }} onHide={() => setDocOpen((d) => ({ ...d, [bot.id]: false }))} wide={wideOn} onWide={() => setWide(!wideOn)} onAttach={(rel) => addAttach({ rel, abs: `${bot.abs}/${rel}` })} onTalk={() => { setFocusReq((n) => n + 1); setView('chat') }} say={say} phone={phone} onBack={retDoc ? backToTodo : toList} backTo={retDoc ? '할 일' : undefined} /></div> : null
  /**
   * AD · **문서 탭은 비어 있어도 눌린다** (2026-09-23 Dave: *«문서가 없을 때 누르면 그냥 빈 문서 보여 주면 돼»*).
   *    종전에는 `disabled` 라 손가락이 아무 반응도 못 받았다 — 흐린 단추는 «고장» 으로 읽힌다.
   */
  const docEmptyEl = <div className="docwrap" style={{ display: 'flex', minWidth: 0, flex: 1 }}>
    <div className="pane" style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
      <div className="hdr">{retDoc ? <button className="tk-back pt-back" onClick={backToTodo}><Icon n="back" size={18} /><span className="el">할 일</span></button> : phone ? <button className="rb glassb" onClick={toList} title="봇 목록"><Icon n="list" size={20} /></button> : null}<span className="ttl">문서</span><span className="sp" /></div>
      <div className="empty" style={{ flex: 1 }}><FolderBot color={bot.color} size={40} mood="idle" /><div>연 문서가 없어요.<br /><span style={{ color: 'var(--t3)' }}>아래 <b>폴더</b> 탭에서 파일을 누르면 여기에 열려요.</span></div>
        <button className="btn" data-newdoc onClick={() => void newDoc()}>새 문서</button>
        <button className="btn" onClick={() => { setPanelTab('files'); setView('panel') }}>폴더 열기</button></div>
    </div>
  </div>
  const rpwrapEl = <div className="rpwrap" style={{ width: narrow ? '100%' : fit.t, flex: 'none', display: 'flex', minWidth: 0 }}>{peerId ? <BridgeSide peerId={peerId} go={go} phone={phone} onBack={() => setView('chat')} onCollapse={closeRp} /> : <Panel look={look} setLook={phone ? undefined : setLook} onAll={() => openTodo(bot.orchestrator ? 'all' : bot.id)} time={() => <FolderTime key={bot.id} botId={bot.id} go={go} say={say} add={todayRaw.add} openDoc={openDocAt} />} onTask={openTask} bot={bot} sessions={sessions} sessionId={sessionId} go={go} onOverview={() => openDoc(OVERVIEW_REL, true)} onOpenFile={(rel, pin) => openInDocPane(rel, { pin })} onTalk={(t) => { setPrefill(t); if (phone) setView('chat') }} onTodo={(t) => { if (bot.orchestrator) { setTodoReq({ botId: bot.id, item: t, n: Date.now() }); if (phone) setView('chat') } else giving.api.give({ ...t, botId: bot.id, nth: t.nth ?? 0 }, null) }} onAttach={(rel, dir) => addAttach({ rel, abs: `${bot.abs}/${rel}`, dir })} onStartAt={startAt} touched={touched} filesTick={s.filesTick[bot.id]} onCollapse={closeRp} focusSec={focusSec} say={say} refresh={refresh} activeDoc={showDoc ? docs.active : null} phone={phone} onBack={toList} only={phone ? panelTab : undefined} />}</div>
  const stripRightEl = peerId ? <div className="strip right"><button className="ib" onClick={() => openRp()} title="세션 · 편지함 펼치기 (⌘⇧B)"><Icon n="panelr" size={14} /></button></div> : <div className="strip right"><button className="ib" onClick={() => openRp()} title="패널 펼치기 (⌘⇧B)"><Icon n="panelr" size={14} /></button>
    {/* S-3 · 패널을 접어 둬도 **새 세션 +** 는 우측 상단에 남는다 (2026-09-21 Dave: «상시 노출») — 펼친 패널 「세션」 줄의 + 와 같은 일 */}
    <button className="ib nsb" onClick={() => void newSession()} title="새 세션 (⌘N)"><Icon n="plus" size={14} /><span className="fly"><b>새 세션</b><span>이 폴더에서</span></span></button><div className="gap" />
        <button className="ib" onClick={() => openRp('todo')}><Icon n="list" size={14} />{(s.todos[bot.id] ?? []).filter((t) => !t.done).length ? <span className="bd">{(s.todos[bot.id] ?? []).filter((t) => !t.done).length}</span> : null}<span className="fly"><b>{bot.orchestrator ? 'Inbox' : '할 일'}</b><span>{bot.orchestrator ? `${s.inbox}개` : `미완료 ${(s.todos[bot.id] ?? []).filter((t) => !t.done).length}`}</span></span></button>
        <button className="ib" onClick={() => openRp('routines')}><Icon n="cal" size={14} /><span className="fly"><b>루틴</b><span>{bot.routines.length}개</span></span></button>
      </div>
  return <SheetCtx.Provider value={phone}><GiveCtx.Provider value={giving.api}><div className={`app ${isDesktop ? 'desktop' : ''} ${phone ? 'phone' : ''} ${mid ? 'smid' : ''} ${wideOn && mid ? 'docwide' : ''} ${kb ? 'kb' : ''} ${drag === 'x' ? 'dragx' : ''} ${phone && !tabsHere ? 'notabs' : ''} ${present ? 'present' : ''} ${s.focus && !present ? 'has-fbar' : ''} ${s.focus?.phase === 'focus' ? 'focusing' : ''}`} data-view={view === 'doc' && !showDoc && !phone ? 'panel' : view} data-nav={`${nav.stack.join('>')}${nav.fwd.length ? ' |' + [...nav.fwd].reverse().join('>') : ''}`}>
    {s.online === 'off' ? <div className="offline">{s.hostName || '메인'} 와 다시 연결하는 중…</div> : null}
    {s.auth.verdict === 'unreadable' || s.auth.verdict === 'loggedout' ? <div className="banner"><span className="dot wait" /><span><b>{s.hostName} 에서 Claude 로그인이 필요해요.</b> 메인에서 <span className="mono">claude</span> → <span className="mono">/login</span>, 또는 설정 › Claude 토큰. 보낸 지시는 대기열에 두었다가 복구되면 이어서 해요.</span><span style={{ marginLeft: 'auto' }} /><button className="btn" onClick={() => api('/auth/refresh', { body: {} }).then(refresh)}>다시 확인</button></div> : null}
    {present ? null : <FocusBar m={fm} phone={phone} />}
    <div className={`cols ${dragSide ? 'dragging' : ''} ${stage === 'wide' ? 'ord' : ''}`} data-cols={s.cols} data-flex={stage === 'wide' ? flexK : undefined} data-lit={stage === 'wide' && firstOpen ? shownCols[0] : undefined} data-lit2={stage === 'wide' && !firstOpen ? shownCols[1] : undefined} data-tside={shownCols.indexOf('t') < shownCols.indexOf('c') ? 'l' : 'r'} data-fside={shownCols.indexOf('f') < shownCols.indexOf('c') ? 'l' : 'r'} style={stage === 'wide' ? { ...orderVars(s.cols), '--cw': `${fit.c}px`, '--cwf': `${lay.chat}px` } as React.CSSProperties : undefined} ref={colsRef} onPointerDown={swDown} onPointerMove={swMove} onPointerUp={swUp} onPointerCancel={swCancel}>
      {/* ── 왼쪽 (폰은 홈 화면) ── */}
      {/* H-1 · 넓음: 이름 있는 레일 또는 아이콘 띠(접었을 때) · 중간: 아이콘 띠(52px)만, 레일은 서랍으로 · 좁음: 아무것도 없음(☰ · 쓸기) */}
      {stage === 'wide' ? (sbOpen ? sidebarEl : stripEl) : mid ? stripEl : null}

      {/* ── 채팅 ── */}
      {peerId ? <BridgeThread peerId={peerId} go={go} say={say} phone={phone} onBack={toList} onSide={narrow || !rpOpen ? () => openRp() : undefined} /> : dayOn ? <Planner c={tasks} t={today} n={note} waitN={waitN} view={habOn ? 'hab' : sessOn ? 'sess' : planOn ? 'plan' : 'today'} focus={planOn ? hash.todo ?? '' : ''} whole={hash.tm === '1'} open={(l, tm) => (l === 'sess' ? openSess() : l === 'today' && !tm ? openToday() : openTodo(l, tm))} side={lay.rpOpen} setSide={(on) => setLay((l) => ({ ...l, rpOpen: on, rpPin: on }))} order={planOrder} go={go} say={say} phone={phone} onList={narrow ? toList : undefined} onFind={() => openFind()} openDoc={(b, rel, key) => { leaveTodo({ bot: b, key }); openDocAt(b, rel) }} again={again} onAgain={() => setAgain(null)} see={see} ss={ssId} picked={!!hash.ss} unpick={() => openSess()} onClean={() => setModal('sessions')} face={face} orchReq={orchReq} onOrchReq={() => setOrchReq(0)}
          orchMenu={orchBot ? <OrchMenu bot={orchBot} sid={orchSid} open={openOrch} say={say} acts={orchActs} /> : null}
          orchCell={(head) => (orchBot ? <ChatCell key="orch" bot={orchBot} sid={orchSid} head={head} say={say} see={see} go={go} openFile={openDocAt} reveal={revealIn} queue={queueFor(orchSid)} onQueue={(f) => { if (orchSid) onQueue(orchSid, f) }} cardFocusReq={cardFocusReq} newSession={newSession} refreshAll={refresh}
            req={{ prefill, onPrefilled: () => setPrefill(''), todoReq, onTodoReq: () => setTodoReq(null), sendReq, onSendReq: () => setSendReq(null), attachReq, onAttached: () => setAttachReq([]), focusReq }} /> : null)}
          sessCell={(sid, head, sub) => { const x = allSessions.find((v) => v.id === sid), b = s.bots.find((v) => v.id === x?.botId); return x && b ? <ChatCell key="sess" bot={b} sid={sid} head={head} sub={sub} say={say} see={see} go={go} openFile={openDocAt} reveal={revealIn} queue={queueFor(sid)} onQueue={(f) => onQueue(sid, f)} cardFocusReq={cardFocusReq} newSession={newSession} refreshAll={refresh} /> : null }} /> : <Chat bot={bot} go={go} oref={oref && oref.botId === bot.id ? oref.ref : null} onOref={(r) => setOref(r ? { botId: bot.id, ref: r } : null)} sessions={sessions} cur={cur} items={items} loaded={!!sessionId && !!s.chats[sessionId]} phase={phase} ghost={phase === 'fade' ? ghost ?? undefined : undefined} pending={pending} prefill={prefill} onPrefilled={() => setPrefill('')} todoReq={todoReq} onTodoReq={() => setTodoReq(null)} sendReq={sendReq} onSendReq={() => setSendReq(null)} attachReq={attachReq} onAttached={() => setAttachReq([])} focusReq={focusReq} cardFocusReq={cardFocusReq} onSession={(sid) => go(bot.id, sid)} onFile={(rel, pin) => openInDocPane(rel, { pin })} docBadge={docs.tabs.length} docTabs={docs.tabs.map((t) => t.rel)} docOn={showDoc} near={narrow} onDocToggle={toggleDoc} say={say} refreshAll={refresh} collapsed={wideC} onUncollapse={() => setWide(false)} phone={phone} onBack={toList} onPanel={() => setView('panel')} newSession={newSession} filesTick={s.filesTick[bot.id]} queue={queueFor(sessionId)} onQueue={(f) => { if (sessionId) onQueue(sessionId, f) }} onReveal={reveal} backTo={retOn?.sid ? { name: retOn.name, gave: !!retOn.gave } : undefined} onPlan={retOn?.sid ? backToTodo : phone && bot.orchestrator ? () => { setHashSelf({ bot: bot.id, ...planBack.current }); setView('chat') } : undefined} orchMenu={phone && bot.orchestrator ? (present) => <OrchMenu phone bot={bot} sid={sessionId} open={(id) => go(bot.id, id)} say={say} acts={{ ...orchActs, present }} /> : undefined} />}

      {/* ── 문서 열 (넓음만 흐름 안 · 중간·좁음은 오른쪽 서랍) ── */}
      {stage === 'wide' && docOn ? docwrapEl : null}

      {/* ── 오른쪽 (넓음만 흐름 안) ── */}
      {stage === 'wide' && !dayOn ? (rpOpen ? rpwrapEl : stripRightEl) : null}

      {/* ── UN · 칸 사이 선과 손잡이 — 칸의 DOM 차례는 늘 같고 `order` 로만 자리를 바꾼다(칸이 다시 만들어지지 않는다) ── */}
      {stage === 'wide' ? colDivs(s.cols, shownCols.join(''), flexK).map((d) => {
        const shut = (d.k === 'f' && !sbOpen) || (d.k === 't' && !rpOpen) || (d.k === 'c' && wideC); const cap = fit[d.k] + Math.max(0, fit[flexK] - COL_MIN[flexK])
        return <div key={d.id} className="divx" data-div={d.id} role="separator" aria-orientation="vertical" aria-label="칸 폭 바꾸기 — ← → 키" tabIndex={shut ? -1 : 0} style={{ order: d.order }} onPointerDown={shut ? undefined : dragX(d.k, d.dir)}
          onKeyDown={shut ? undefined : (e) => { if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return; e.preventDefault(); setColW(d.k, Math.max(COL_MIN[d.k], fit[d.k] + (e.key === 'ArrowLeft' ? -24 : 24) * d.dir), cap) }}
          onDoubleClick={() => setLay((l) => ({ ...l, [LAYK[d.k]]: DEF[LAYK[d.k]], ...(d.k === 'f' ? { sbOpen: true, sbPin: true } : d.k === 't' ? { rpOpen: true, rpPin: true } : {}) }))} />
      }) : null}
      {stage === 'wide' && !present ? shownCols.map((k) => <div key={`g${k}`} className="cgrip" data-k={k} style={{ order: s.cols.indexOf(k) * 2 }}>
        <button style={{ right: fit[k] / 2 }} title="끌어서 옮기기" aria-label={gripLabel(k)} onPointerDown={(e) => { if (colsRef.current) startColDrag(e, colsRef.current, k, s.cols, saveCols) }} onKeyDown={(e) => keyCol(e, k, s.cols, saveCols)} /></div>) : null}

      {/* ── H · 중간·좁음의 서랍 — 채팅을 밀지 않고 덮는다. 끌리는 동안(dragSide) 미리 붙여 손가락을 따라온다 ── */}
      {narrow && (view !== 'chat' || dragSide) ? <div className={`scrim ${view === 'list' ? 'over' : ''}`} ref={scrimRef} onClick={navClose} /> : null}
      {narrow && (view === 'list' || dragSide === 'left') ? <div className={`drawer left ${view === 'list' ? 'open' : ''}`} ref={leftRef}>{phone ? homeEl : sidebarEl}</div> : null}
      {narrow && (under === 'panel' || under === 'doc' || dragSide === 'right') ? <div className={`drawer right ${under === 'panel' || under === 'doc' ? 'open' : ''}`} ref={rightRef}>{under === 'doc' ? (showDoc ? docwrapEl : docEmptyEl) : rpwrapEl}</div> : null}
      {/* H-4 · 알약 독 — 채팅 오른쪽 가장자리에 세로로. 📄 문서(없으면 흐리게) · ☑ 할 일 · 📁 파일 · ↗ 외부에서 열기(문서가 열려 있을 때). 이모지 대신 앱 아이콘 */}
      {mid && view === 'chat' && !kb && !peerId && !dayOn ? <div className={`dock ${dockDrag ? 'dragging' : ''}`} ref={dockRef} style={{ translate: `0 ${dockY}px` }}
        onPointerDown={dockDown}>
        <span className="grip" title="잡아서 위아래로 옮기기"><i /></span>
        <button className={`db ${docs.tabs.length ? '' : 'dim'}`} title="문서" disabled={!docs.tabs.length} onClick={() => setView('doc')}><Icon n="doc" size={16} />{docs.tabs.length ? <span className="bd">{docs.tabs.length}</span> : null}</button>
        <button className="db" title={bot.orchestrator ? 'Inbox' : '할 일'} onClick={() => { setFocusSec({ sec: 'todo', n: Date.now() }); setView('panel') }}><Icon n="check" size={16} />{(s.todos[bot.id] ?? []).filter((t) => !t.done).length ? <span className="bd">{(s.todos[bot.id] ?? []).filter((t) => !t.done).length}</span> : null}</button>
        <button className="db" title="파일" onClick={openFiles}><Icon n="folder" size={16} /></button>
        <button className={`db ${docs.active ? '' : 'dim'}`} title="외부에서 열기" disabled={!docs.active} onClick={() => { if (docs.active) void openOnThisDevice(bot, docs.active, 'open', { main: s.device.main, hostName: s.hostName, phone, say }) }}><Icon n="open" size={16} /></button>
      </div> : null}

      {/* ── Z · 폰 하단 탭 (2026-09-22 Dave 확정 「B」) — 봇 목록만 빼고 늘 있고, 읽어 내려가면 비킨다 ── */}
      {tabsHere && (dayOn || (retDoc && ret?.hash)) ? <nav className="tabbar day">
        <button className={`tb ${sessOn ? 'on' : ''}`} data-tab="sessions" aria-current={sessOn ? 'page' : undefined} onClick={() => openSess()}><Icon n="chat" size={19} />{waitN ? <span className="bd">{waitN}</span> : null}<span>세션</span></button>
        <button className="tb" data-tab="notify" onClick={() => setModal('notify')}><Icon n="bell" size={19} />{unread ? <span className="bd">{unread}</span> : null}<span>알림</span></button>
        <button className={`tb ${sessOn ? '' : 'on'}`} data-tab="today" onClick={() => { if (retDoc) backToTodo(); else if (sessOn) openToday(); else { note.setScreen(false); setView('chat') } }} aria-current={sessOn ? undefined : 'page'}><Icon n="plan" size={19} /><span>플래너</span></button>
        <button className="tb" data-tab="routines" onClick={() => setModal('routines')}><Icon n="cal" size={19} /><span>루틴</span></button>
      </nav> : tabsHere ? (() => {
        const on = tabActive(view, panelTab)
        const todoN = (s.todos[bot.id] ?? []).filter((t) => !t.done).length
        // UN · 탭 차례 = 칸 순서(설정 › 일반 › 칸 순서)
        const tabs = {
          chat: <button key="chat" className={`tb ${on === 'chat' ? 'on' : ''}`} data-tab="chat" onClick={chatTab}><Icon n="chat" size={19} /><span>채팅</span></button>,
          doc: <button key="doc" className={`tb ${on === 'doc' ? 'on' : ''} ${docs.tabs.length ? '' : 'dim'}`} data-tab="doc" onClick={() => setView('doc')}><Icon n="doc" size={19} />{docs.tabs.length ? <span className="bd">{docs.tabs.length}</span> : null}<span>문서</span></button>,
          todo: <button key="todo" className={`tb ${on === 'todo' ? 'on' : ''}`} data-tab="todo" onClick={() => { setPanelTab('todo'); setView('panel') }}><Icon n="check" size={19} />{todoN ? <span className="bd">{todoN}</span> : null}<span>{bot.orchestrator ? 'Inbox' : '할 일'}</span></button>,
          files: <button key="files" className={`tb ${on === 'files' ? 'on' : ''}`} data-tab="files" onClick={() => { setPanelTab('files'); setView('panel') }}><Icon n="folder" size={19} /><span>폴더</span></button>
        }
        return <nav className="tabbar">
          {tabOrder(s.cols).map((t) => tabs[t])}
        </nav>
      })() : null}
    </div>
    {modal === 'picker' ? <FolderPicker onClose={() => setModal(null)} onStarted={(b) => { setModal(null); go(b.id); say(`${b.name} 에서 시작했어요`) }} /> : null}
    {modal === 'notify' ? <NotifyCenter onClose={() => setModal(null)} onJump={(n) => { setModal(null); if (n.ref) { setAlId(n.id); return } api('/notifications/read', { body: { ids: [n.id] } }).then(refresh); go(n.botId, n.sessionId) }} /> : null}
    {alarm?.ref && !modal ? <AlarmCard key={alarm.id} phone={phone} go={(b) => goNow(b)} n={{ ...alarm, ref: alarm.ref }} onClose={() => setAlId('')} onPlan={(week) => (week ? openTodo('all', true) : openToday())} say={say} /> : null}
    {modal === 'settings' ? <Settings onClose={() => { setModal(null); setSetSec(undefined) }} start={setSec} /> : null}
    {modal === 'keys' ? <KeysSheet onClose={() => setModal(null)} /> : null}
    {modal === 'search' ? <Search go={(b, sid) => go(b, sid)} onClose={() => setModal(null)} openHit={openHit} /> : null}
    {modal === 'find' ? <FindPage q0={findQ} onClose={() => setModal(null)} openHit={openHit} /> : null}
    {modal === 'cleanup' ? <Cleanup onClose={() => setModal(null)} say={say} /> : null}
    {/* RB-6 · 루틴 관리 페이지 — 네 칸 아래 «⏰ 루틴» 줄 · 팔레트 · 셸 메뉴 «routines» */}
    {modal === 'routines' ? <Routines onClose={() => setModal(null)} go={(b, sid) => { setModal(null); go(b, sid) }} openSheet={(id) => { setModal(null); if (id === orchBot?.id) goFull(); else go(id); openRp('routines') }} say={say} phone={narrow} /> : null}
    {modal === 'context' ? <ContextPage onClose={() => setModal(null)} go={(b, sid) => { setModal(null); go(b, sid) }} goTodo={(id) => { setModal(null); goTodo(id) }} openRoutines={() => setModal('routines')} at={ctxAt} phone={narrow}
      openDoc={(b, rel) => { setModal(null); openDocAt(b, rel) }} /> : null}
    {modal === 'sessions' ? <Cleanup manage onClose={() => setModal(null)} say={say} go={go} /> : null}
    {modal === 'folders' ? <FolderSheet rows={rows.flatMap(([, l]) => l)} onClose={() => setModal(null)} go={go} onPick={() => setModal('picker')} /> : null}
    {/* 🔴 **명령 팔레트 (⌘P)** — 폴더 · 문서 · 세션 · 명령이 한 목록에 선다(Rondo 이식 D1).
        ⛔ 되돌리기 어려운 일(지우기·은퇴)은 여기 두지 않는다 — 손이 빠른 자리라 한 글자 잘못 치고
        ⏎ 를 누르면 그대로 실행된다. */}
    <TaskHost c={tasks} open={dayOn ? null : tk} set={setTk} go={go} say={say} phone={phone} openDoc={(b, rel) => { leaveTodo({ bot: b, key: tk?.key }); openDocAt(b, rel) }} />
    {giving.ui}
    {modal === 'palette' ? <Palette bots={s.bots} bot={bot} sessions={sessions} onClose={() => setModal(null)} onPresent={togglePresent} onToday={openToday} onTodo={() => openTodo()}
      go={(b, sid) => go(b, sid)} openDoc={(rel, pin) => openDoc(rel, pin)} setModal={setModal} newSession={newSession}
      toggle={(w) => { if (w === 'sb') setLay((l) => ({ ...l, sbOpen: !l.sbOpen })); else if (w === 'rp') setLay((l) => ({ ...l, rpOpen: !l.rpOpen })); else toggleDoc() }} /> : null}
    <AskHost />
    <ConfirmHost />
    <ColorHost say={say} />
    <DueHost say={say} />
    <OpenSheetHost say={say} />
    <LocalOpenHost />
    {pickFile ? <><div className="backdrop" onClick={() => setPickFile(null)} /><div className="modal conf pickfile" style={{ width: 'min(520px,calc(100% - 24px))' }}>
      <div className="modal-h"><div className="t"><b>{pickFile.name} — {pickFile.rels.length}곳에 있어요</b></div></div>
      <div className="modal-b" style={{ padding: '2px 12px 8px', display: 'flex', flexDirection: 'column', gap: 4 }}>{pickFile.rels.map((r) => <button key={r} className="prow2" onClick={() => { setPickFile(null); openInDocPane(r) }}><span className="t"><b>{r.split('/').pop()}</b><small>{r}</small></span></button>)}</div>
      <div className="modal-f"><span className="sp" /><button className="btn" onClick={() => setPickFile(null)}>취소</button></div>
    </div></> : null}
    <DiffHost />
    <AgentPickHost />
    {/* 토스트 — 단추가 달리면(«되돌리기») 그 시간 동안 남는다. 단추를 누르면 토스트를 걷고 그 일을 한다. 글 쪽을 누르면 걷기만 한다(폰에서 입력칸을 10초 가리지 않게) */}
    {toast.msg ? <div className="toast" role="status" onClick={clearToast}><span>{toast.msg}</span>{toast.act ? <button className="tact" data-toast-act onClick={(e) => { e.stopPropagation(); const a = toast.act; clearToast(); void a?.run() }}>{toast.act.label}</button> : null}</div> : null}
    <CopyProgressHost />
    {/* FM · 되묻기 · 끝났을 때 고르기 · 시작 창 · 설정 창 · 소리 */}
    <FocusHost m={fm} phone={phone} say={say} today={today.d} note={(text) => today.add(text, INBOX_ID)} />
  </div></GiveCtx.Provider></SheetCtx.Provider>
}

/** 레일 행 호버 카드 — 이름 · 경로 · 상태 · 세션(모델·컨텍스트) · 할 일 · 마지막 말 · 시간 */
function HoverCard({ b, sum, top, left }: { b: Bot; sum: ReturnType<typeof botSummary>; top: number; left: number }) {
  const { s } = useStore()
  const ss = s.sessionsByBot[b.id] ?? []; const topS = ss.find((x) => x.state === 'awaiting_input') ?? ss.find((x) => x.state === 'running') ?? ss[0]
  const todos = (s.todos[b.id] ?? []).filter((t) => !t.done).length
  const chat = topS ? s.chats[topS.id] : undefined
  const lastMsg = chat ? [...chat].reverse().find((i): i is ChatItem & { kind: 'assistant' | 'user' } => (i.kind === 'assistant' || i.kind === 'user') && !!i.text.trim()) : undefined
  const lastN = s.notifications.find((n) => n.botId === b.id && !n.ref)
  const pct = topS?.ctx?.window ? Math.round((topS.ctx.used / topS.ctx.window) * 100) : 0
  const y = Math.max(8, Math.min(top - 8, (typeof window !== 'undefined' ? window.innerHeight : 800) - 230))
  const say = lastMsg ? `${lastMsg.kind === 'user' ? '나' : '봇'}: ${peelDocRef(lastMsg.text).text.replace(/\s+/g, ' ').slice(0, 140)}` : lastN ? `${lastN.title}: ${notePlain(lastN)}`.slice(0, 140) : ''
  return <div className="hcard" style={{ top: y, left }}>
    <div className="hh"><FolderBot color={b.color} size={28} mood={sum.mood} mono /><b title={b.name}><Mid s={b.displayName} /></b><span className={`dot ${stateDot(sum.state ?? undefined)}`} /></div>
    <div className="hp mono">{b.rel || '볼트 (오케스트레이터)'}</div>
    <div className="hs">{sum.text}</div>
    <div className="hk">
      <span>{topS ? `${topS.name} · ${modelLabel(topS.model)}${topS.hibernated ? ' · 절전' : ''}${pct ? ` · 컨텍스트 ${pct}%` : ''}` : '세션 없음 — 메시지를 보내면 시작'}</span>
      <span>할 일 {todos}{b.routines.length ? ` · 루틴 ${b.routines.length}` : ''}{ss.length > 1 ? ` · 세션 ${ss.length}` : ''}</span>
      {say ? <span className="hl">{say}</span> : null}
      <span className="t3">{b.section} · {fmtTime(sum.t)}</span>
    </div>
  </div>
}

/** 메인(호스트 맥의 창) · 원격(그 외 기기) 배지 */
/* 왼쪽 아래 윗줄(맥 · 원격 배지 · Inbox · 판)이 좁으면 «원격 · 맥북» 배지가 먼저 줄고(CSS), 그래도 넘치면 숨긴다.
   다시 보이는 것은 배지 자리(48px)가 넉넉히 났을 때만 — 숨김·보임이 번갈아 깜빡이지 않게(11/19 MM-6 · 인박스 칩이 붙으면 15px 넘쳤다). */
function useTightRow(): [React.RefObject<HTMLDivElement | null>, boolean] {
  const ref = useRef<HTMLDivElement | null>(null); const tightRef = useRef(false); const [tight, setTight] = useState(false)
  useLayoutEffect(() => { const el = ref.current; if (!el || typeof ResizeObserver === 'undefined') return
    const check = () => {
      let next: boolean
      if (!tightRef.current) next = el.scrollWidth > el.clientWidth + 1
      else { const kids = [...el.children].filter((k) => !k.classList.contains('mr') && !/^(absolute|fixed)$/.test(getComputedStyle(k).position))
        const gap = parseFloat(getComputedStyle(el).columnGap) || 0
        const used = kids.reduce((a, k) => a + k.getBoundingClientRect().width, 0) + gap * Math.max(0, kids.length - 1)
        next = el.clientWidth - used < 48 }
      if (next !== tightRef.current) { tightRef.current = next; setTight(next) } }
    check(); const ro = new ResizeObserver(check); ro.observe(el); for (const k of el.children) ro.observe(k); return () => ro.disconnect() })
  return [ref, tight]
}

function MrBadge() { const { s } = useStore(); return s.device.main ? <span className="mr main">메인</span> : <span className="mr remote">원격 · {s.device.name}</span> }

/* ── 레일 정렬 (2026-09-13 Dave) ─────────────────────────────────────────────
   섹션(PARA)은 늘 그대로다 — 여기서 정하는 것은 **한 섹션 안의 차례**뿐이다. */
type RailSort = 'due' | 'manual' | 'state'
const RAIL_SORT_KEY = 'fb:railsort'
// AZ (2026-09-25 Dave) · «직접» → «사용자» — 사람이 끌어다 놓은 차례라는 뜻이 이름에 드러나게. 값(`manual`)은 그대로 둔다(저장된 선택이 안 풀린다)
const RAIL_SORT_LABEL: Record<RailSort, string> = { due: '마감일', manual: '사용자', state: '상태' }
const RAIL_SORT_HINT: Record<RailSort, string> = { due: '마감이 가까운 것부터 (폴더명 날짜 · 지난 마감이 맨 위 · 날짜 없는 폴더는 뒤)', manual: '끌어다 놓은 차례 (볼트에 남아요)', state: '내 답 기다림 → 일하는 중 → 남을 기다림 → 문제 → 끝남 → 쉼' }
/**
 * 봇 목록의 머리 — 왼쪽에 «폴더 N»(폴더 현황), 오른쪽에 정렬 단추 하나 (왼쪽 목록 A안 · 2026-11-12 Dave 카드).
 * 🔴 정렬 갈래 셋(마감일 · 사용자 · 상태)은 그대로다 — 늘 서 있던 단추 셋을 **단추 하나 + 메뉴**로 접었을 뿐이다(목록이 한 줄 더 쓴다).
 *    레일(맥)과 폰 홈이 **같은 부품**을 쓴다(9/25 «모바일에서도 데스크톱처럼 정렬 버튼»). 두 벌이면 한쪽 라벨만 바뀐다.
 * ⚠ 종전 네 칸의 «폴더봇» 칸(10/16)이 없어져서, 폴더 현황 창은 여기 «폴더 N» 이 연다.
 */
/** ⚠ 값은 `moodOf` 의 갈래 그대로다 — 한쪽만 늘리면 새 상태가 조용히 맨 뒤로 간다 */

function botSummary(bot: Bot, sessions: SessionInfo[], notif: NotifyEvent[]) {
  const wait = sessions.find((x) => x.state === 'awaiting_input'); const run = sessions.find((x) => x.state === 'running')
  /** AB · 턴이 끝나도 백그라운드 에이전트가 남아 있으면 그 세션이 «기다리는 중» 이다 — 레일에서도 사라지면 안 된다 */
  const held = sessions.find((x) => (x.bg ?? 0) > 0)
  const top = wait ?? run ?? held ?? sessions[0]; const last = notif.find((n) => n.botId === bot.id && !n.ref)   // 일정 · 할 일 알림은 봇의 말이 아니다
  const state = top?.state ?? null
  // S · 안 읽은 답이 하나라도 있나 (`core/unread`) — CC · 채팅 세션만 센다. 자동화 세션의 답이 사람을 부르지 않게
  const chat = sessions.filter((x) => sessArea(x) === 'chat')
  const unread = botUnread(chat)
  /**
   * 🔴 **레일·헤더·대기 줄이 같은 값에서 나온다** (AB · 2026-09-23). 셋이 다른 말을 하면 어느 쪽도 못 믿는다 —
   *    종전에는 레일만 「일하는 중 · 생각 중」이라 말하고 채팅은 아무 말이 없었다.
   */
  const holder: Holder = top ? holderOf(top.state, top.inflight, Date.now(), top.bg ?? 0) : 'none'
  const text = wait ? `내 답 기다림 · ${wait.pending[0]?.displayName ?? wait.name}`
    : holder === 'other' ? `${holdHeader(holder, top?.inflight, top?.bg ?? 0)} · ${top?.inflight?.summary || top?.name || ''}`
      : run ? `일하는 중 · ${run.activity || run.name}` : last ? notePlain(last) : top ? `${top.name}${top.hibernated ? ' · 절전' : ''}` : '메시지를 보내 보세요'
  /** BH · 이 봇이 마지막으로 끝낸 시각 — 가장 최근에 봇이 낸 말(`lastReplyAt`). 도는 세션은 아직 안 끝났으므로 뺀다 */
  const doneAt = Math.max(0, ...chat.filter((x) => x.state !== 'running' && x.state !== 'awaiting_input').map((x) => x.lastReplyAt ?? 0)) || undefined
  return { state, text, unread, holder, t: Math.max(top?.lastActivity ?? bot.startedAt, last?.t ?? 0), mood: moodOf(state, !!top?.hibernated && !run && !wait, holder), doneAt, recent: false }
}

/**
 * 🔴 **숫자 줄 = 관리 입구 한 줄** (왼쪽 목록 A안 · 2026-11-12 Dave 카드 «A안» · 11/13 «이대로 만든다»).
 *    기획서 `01_기획/2026-11-12_기획_UXUI-정리-네-걸음과-오른쪽-패널.md` 「라. 순서와 말」 · 목업 `03_디자인/2026-11-12_UXUI-정리-목업/` 01 · 02.
 *
 * 왜 바꿨나 — 10/16 의 네 칸(폴더봇 · 세션 · 알림 · 할 일)과 루틴 줄이 봇 목록 **위**에 서서, 답 대기가 둘이면 900px 창에서
 * 봇이 다섯 줄 중 두 줄만 보였고 폰 서랍은 첫 화면에 봇이 한 줄도 없었다(11/12 리뷰). 같은 입구를 목록 **아래** 한 줄로 내렸다.
 * 10/16 의 뜻(«세는 곳이 아니라 하는 곳» — 숫자마다 누르면 바로 관리 창)은 그대로다:
 *   ① 세션 — **안 읽은** 세션 수(채팅 세션만) → 세션 창
 *   ② 알림 — 읽지 않은 수 → 알림 창
 *   ③ 플래너(폰만) — 오늘 남은 일 수. 맥의 «할 일» 칸은 레일 맨 위 «플래너» 와 겹쳐 뺐다(PL · 2026-12-26)
 *   ④ 루틴 — **문제** 수(실패 · 놓침 · 모름) → 루틴 창
 *   ⑤ 맥: 설정 / 폰: 사용량(남은 %) → 사용량 시트. 폰의 설정은 머리줄 ⚙ 가 그대로 연다(10/16)
 * 🔴 **숫자는 모두 «내가 볼 것»** 이다. 0 이면 숫자 대신 흐린 그림만 선다 — «0» 이 다섯 칸에 서 있으면 볼 것이 있는 칸이 묻힌다.
 * ⚠ 타일의 둘째 줄 설명(«정리할 것 없음» 등)은 없어졌다(A안의 대가 · 목업에 적은 대로). 폴더 현황 창은 폴더 찾기 옆 정렬 메뉴가 연다.
 * ⚠ 폰·맥이 **같은 컴포넌트**를 쓴다. 판정은 `core/home` · `core/unread`.
 */
/** 창 — CJ 로 «sessions»(세션 창) · «board»(할 일 보드) · «folders»(폴더 현황) 가 늘었다. «cleanup» 은 셸 메뉴의 옛 «세션 정리» 길 */
type ModalKey = 'picker' | 'notify' | 'settings' | 'keys' | 'palette' | 'search' | 'find' | 'cleanup' | 'sessions' | 'folders' | 'routines' | 'context'
function NumRow({ setModal, onSess, phone, usage, onUsage, onToday, todayN = 0 }: { /** PL · 폰만 — 플래너. 맥은 레일 맨 위에 있어 칸을 두지 않는다(같은 입구를 두 번 두지 않는다) */ onToday?: () => void; todayN?: number; setModal: (m: ModalKey) => void; /** PO · 폰만 — 데스크톱의 세션은 플래너 안에 있다 */ onSess?: () => void; phone?: boolean; /** 폰 — 사용량 칸(남은 %). 없으면 칸을 안 그린다 */ usage?: { left: number } | null; onUsage?: () => void }) {
  const { s } = useStore()
  const rt = useRoutineCounts()
  const all = useMemo(() => Object.values(s.sessionsByBot).flat(), [s.sessionsByBot])
  const unreadSess = useMemo(() => unreadCount(all.filter((x) => sessArea(x) === 'chat')), [all])
  const unread = s.notifications.filter((n) => !n.read).length
  const lastErr = s.notifications.find((n) => !n.read)?.kind === 'error'
  const cell = (cls: string, n: number, label: string, icon: Parameters<typeof Icon>[0]['n'], on: () => void, tip: string, tone = '') =>
    <button className={`ncell ${cls} ${n ? 'has' : ''} ${tone}`} onClick={on} aria-label={n ? `${label} ${n}` : label} title={tip}>
      <span className="v">{n ? <b>{n}</b> : <Icon n={icon} size={phone ? 18 : 14} />}</span><span className="l">{label}</span></button>
  return <div className={`numrow ${phone ? 'ph' : ''}`} role="group" aria-label="바로 가기">
    {onSess ? cell('t-sess', unreadSess, '세션', 'clock', onSess, unreadSess ? `안 읽은 세션 ${unreadSess} — 세션 보기` : '세션 보기 — 안 읽은 세션 없음') : null}
    {cell('t-note', unread, '알림', 'bell', () => setModal('notify'), unread ? `읽지 않은 알림 ${unread}` : '알림 — 읽지 않은 것 없음', lastErr ? 'bad' : '')}
    {phone && onToday ? cell('t-day', todayN, '플래너', 'plan', onToday, todayN ? `오늘 남은 일 ${todayN}` : '플래너 — 오늘 · 계획') : null}
    {cell('t-rt', rt?.bad ?? 0, '루틴', 'cal', () => setModal('routines'), rt ? (rt.bad ? `문제 있는 루틴 ${rt.bad} · 전체 ${rt.total}개` : `루틴 ${rt.total}개 — 문제 없음`) : '루틴 창 열기', rt?.bad ? 'bad' : '')}
    {phone
      ? (usage && onUsage ? <button className="ncell t-use has" onClick={onUsage} aria-label={`사용량 ${usage.left}% 남음`} title="사용량 열기"><span className="v"><b style={{ color: colorLeft(usage.left) }}>{usage.left}%</b></span><span className="l">남음</span></button> : null)
      : <button className="ncell t-set" onClick={() => setModal('settings')} aria-label="설정" title="설정"><span className="v"><Icon n="gear" size={14} /></span><span className="l">설정</span></button>}
  </div>
}

/* ── 폰 홈 — 큰 제목 · 카드 4 · 봇 목록 · 떠 있는 알약 (탭바 없음) ── */
type Row = [string, { b: Bot; sum: ReturnType<typeof botSummary> }[]]
/**
 * 레일·헤더의 봇 이름 (F · 2026-09-19 Dave 1안 확정) — «이름 굵게 · 타입 태그 · 오른쪽 날짜 칩».
 * 파생은 호스트(core/botName)가 하고 여기는 그리기만 한다. 잘릴 때는 제목 끝을 자르고 태그가 먼저 접히며
 * (태그 `flex-shrink` 가 크다), 날짜 칩은 `flex:none` 이라 끝까지 남는다. D-3 이내 강조 · 지난 날짜 흐림.
 * 툴팁은 원래 폴더명 전체. 관제·규칙 밖 폴더는 제목만 나온다.
 */
function BotName({ b, chip = true, onDue, q = '' }: { /** PL · 폴더 찾기에 친 글자 — 걸린 자리를 굵게 */ q?: string; b: Bot; chip?: boolean; /** DZ · 칩을 눌러 마감 바꾸기(레일만) — 폴더 이름에 날짜가 있을 때만 준다 */ onDue?: (el: HTMLElement) => void }) {
  const due = chip ? botDueChip(b) : null
  const ref = useRef<HTMLSpanElement>(null); const tagW = useRef(0)
  const [hideTag, setHideTag] = useState(false)
  // 태그는 «반쯤» 보이지 않는다 — 제목의 본래 폭 + 태그 + 칩이 안 들어가면 태그를 통째로 접고, 다시 들어가면 편다
  useEffect(() => {
    const el = ref.current; if (!el || !b.kind) return
    const fit = () => {
      const dn = el.querySelector('.dn') as HTMLElement | null, tag = el.querySelector('.tag') as HTMLElement | null, du = el.querySelector('.due') as HTMLElement | null
      if (!dn) return
      if (tag) tagW.current = tag.offsetWidth
      const need = dn.scrollWidth + (tagW.current + 6) + (du ? du.offsetWidth + 6 : 0)
      setHideTag(need > el.clientWidth + 1)
    }
    fit(); const ro = new ResizeObserver(fit); ro.observe(el); return () => ro.disconnect()
  }, [b.kind, b.displayName, due?.text])
  return <span ref={ref} className="bname" title={b.name}><b className="dn">{q ? <Hit q={q} name={b.displayName} /> : b.displayName}</b>{b.kind && !hideTag ? <span className="tag">{b.kind}</span> : null}{due ? (onDue
    // ⚠ 레일 줄 전체가 <button> 이라 칩은 span 단추다 — 누름이 줄(봇으로 가기)로 새지 않게 막는다
    ? <span role="button" tabIndex={0} className={`due ${due.tone} dedit`} title={`${due.line ? '할 일 마감 · ' : ''}눌러서 마감 바꾸기`}
      // ⚠ 누를 때 초점이 칩으로 가면 이름 칸(.n)이 그만큼 스크롤되고, 그 scroll 이 막 뜬 창(Float)을 닫는다(12/2 실측) — 마우스로는 초점을 안 옮긴다
      onMouseDown={(e) => e.preventDefault()} onClick={(e) => { e.stopPropagation(); e.preventDefault(); onDue(e.currentTarget) }} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.stopPropagation(); e.preventDefault(); onDue(e.currentTarget) } }}>{due.text}</span>
    : <span className={`due ${due.tone}`} title={due.line ? `할 일 마감 — ${b.name}` : undefined}>{due.text}</span>) : null}</span>
}

function Home({ onStart, onFind, onToday, todayN, rows, bot, go, setModal, waiting, onAsk, say, railSort, setRailSort, prefetch, onPeer, openCtx, onSess }: { /** PO · 플래너의 세션 보기 */ onSess: () => void; /** 아직 시작 안 한 폴더에서 시작 */ onStart: (rel: string) => void; /** NT · 글 내용에서 찾기 */ onFind: (q: string) => void; onToday: () => void; todayN: number; /** 맥락 상황판 열기 */ openCtx: (g?: { bot: string; task?: string }) => void; /** BQ-9 · 연결 상대를 누르면 편지 스레드 */ onPeer?: (p: PeerView) => void; prefetch: (botId: string) => void; railSort: RailSort; setRailSort: (k: RailSort) => void; rows: Row[]; bot: Bot; go: (b: string, sid?: string) => void; setModal: (m: ModalKey) => void; waiting: number; onAsk: (text?: string) => void; say: Say }) {
  const usage = useUsage() // 폰 홈 맨 위 — 한 줄 띠. 누르면 카드가 시트로 올라온다
  const [uSheet, setUSheet] = useState(false)
  useEsc(() => setUSheet(false), uSheet)
  const { s, refresh } = useStore()
  /** 폰 폴더 행 쓸기 — 자리는 `swipe.ts` 의 FOLDER_SWIPE 로 고정. 메뉴 시트는 레일 우클릭과 같은 세 가지 */
  const [fsheet, setFsheet] = useState<Bot | null>(null)
  useEsc(() => setFsheet(null), !!fsheet)
  const folderAct = async (b: Bot, a: SwipeAct) => {
    try {
      if (a === 'pin') { await api('/bots/pin', { body: { id: b.id, on: !b.pinned } }); say(b.pinned ? '고정을 풀었어요' : '맨 위에 고정했어요'); await refresh() }
      else if (a === 'unfix') { await api('/bots/unfix', { body: { id: b.id } }); say('순서 고정을 풀었어요 — 오케스트레이터가 옮길 수 있어요'); await refresh() }
      else if (a === 'unlink') { await api(`/bots/${b.id}/stop`, { body: {} }); say(`${b.name} 을 목록에서 뺐어요 — 폴더는 그대로예요`); await refresh() }
      else if (a === 'retire') {
        if (!(await askConfirm({ title: `${b.name} 을 은퇴시킬까요?`, body: 'Archive 로 옮기고 목록에서 빼요. 세션 기록은 보관돼요.', ok: '은퇴' }))) return
        const r = await api<{ to: string }>(`/bots/${b.id}/retire`, { body: {} }); say(`${r.to} 로 은퇴`); await refresh()
      }
      else if (a === 'menu') setFsheet(b)
      else if (a === 'color') pickColor(b)
    } catch (e) { say(errText('못 바꿨어요', e)) }
  }
  const all = rows.flatMap(([, l]) => l)
  const orchRow = all.find((x) => x.b.orchestrator)
  /**
   * PL · 2026-12-26 — 알약이 목록 안의 «폴더 찾기» 칸으로 올라왔다(지금 폴더와 나머지 폴더 사이 · 굴려도 위에 붙는다). 하는 일은 아래 그대로다.
   * 🔴 **CJ · 하단 알약 = 폴더 찾기** (2026-10-16 Dave: *«폴더가 너무 많으니 모바일 하단의 오케스트레이터에게 바로 말거는 대신 거기에서 폴더 검색으로
   *    필터링이 바로 되면»* · 결정 ③ A안). 알약을 누르면 그 자리가 입력칸이 되고, 네 칸·정렬 줄은 접혀 목록이 화면을 다 쓴다.
   *    표시 이름·경로·칸에서 찾고 조합 중인 한글(«디ㅋ»)도 걸린다(`core/home` findFolders → `core/search`).
   *    결과 맨 아래에는 늘 «"…" 오케스트레이터에게 보내기» — 맞는 폴더가 없으면 그 줄이 맨 위로 오고 **엔터가 곧 보내기**다.
   * ⚠ `null` = 찾는 중 아님 · `''` = 알약을 열었는데 아직 안 침. 빈칸으로 키보드를 내리거나 ✕ 면 원래 홈 — 친 글자는 남기지 않는다.
   */
  const [q, setQ] = useState<string | null>(null)
  const qRef = useRef<HTMLInputElement>(null)
  const hits = useMemo(() => (q ? findFolders(s.bots, q) : []), [q, s.bots])
  const cands = useMemo(() => findCands(s.candidates, q ?? ''), [q, s.candidates])
  const sumOf = (id: string) => all.find((x) => x.b.id === id)?.sum
  const closeFind = () => { setQ(null); qRef.current?.blur() }
  const askOrch = () => { const t = (q ?? '').trim(); if (!t) return; closeFind(); onAsk(t) }
  const enter = () => { const r = pillEnter(hits, q ?? ''); if (!r) return; if ('go' in r) { closeFind(); go(r.go) } else askOrch() }
  const orchLine = (first: boolean) => <button className={`orchrow ${first ? 'first' : ''}`} onClick={askOrch}><Icon n="chat" size={16} /><span>«<b>{(q ?? '').trim()}</b>» 오케스트레이터에게 보내기</span>{first ? <span className="k">⏎</span> : null}</button>
  const findLine = (q ?? '').trim().length >= 2 ? <button className="orchrow fdline" onClick={() => { const t = (q ?? '').trim(); closeFind(); onFind(t) }}><Icon n="search" size={16} /><span>«<b>{(q ?? '').trim()}</b>» 글 내용에서 찾기</span></button> : null
  /** 폴더 줄 하나 — «보던 폴더» 와 아래 목록이 같은 것을 쓴다. 관제(오케스트레이터)는 고정·지우기·은퇴의 대상이 아니라 쓸리지 않는다 */
  const rowOf = ({ b, sum }: Row[1][number]) => {
    const row = <button key={b.id} className={`mrow ${sum.unread ? 'unread' : ''}`} data-bot={b.id} onPointerDown={() => prefetch(b.id)} onClick={() => go(b.id)}><span className="av"><FolderBot color={b.color} size={46} mood={sum.mood} unread={sum.unread} recent={sum.recent} mono /></span><span className="t"><span className="l1"><BotName b={b} chip={false} />{b.due || b.todoDue ? (() => { const d = botDueChip(b); return d ? <span className={`due ${d.tone}`} title={d.line ? '할 일 마감' : undefined}>{d.text}</span> : null })() : <time>{fmtTime(sum.t)}</time>}</span><span className="l2">{sum.text}</span></span></button>
    return b.orchestrator ? row : <SwipeRow key={b.id} cfg={FOLDER_SWIPE} labelFor={(a) => (a === 'pin' && b.pinned ? '고정 풀기' : undefined)} onAct={(a) => void folderAct(b, a)}>{row}</SwipeRow>
  }
  const here = all.find((x) => x.b.id === bot.id), scRef = useRef<HTMLDivElement>(null)
  return <div className="col mhome">
    {/* 🔴 CN · 왼쪽 위 = 오케스트레이터 바로 가기 (2026-10-16 Dave: «설정이라는 느낌이 안 들어서 클릭하면 바로 오케스트레이터로»).
        주황 얼굴은 오케스트레이터 색이라 생김새와 하는 일을 맞춘다 — 표정·배지·안 읽음 링도 «확인 대기 전체» 가 아니라 오케스트레이터 자기 것.
        설정은 오른쪽 끝 ⚙ 로 옮겼다(🔔 · 📁+ · ⚙). 끌어서 칸 주인을 바꾸는 안(B)은 쓸기·스크롤과 부딪혀 안 골랐다(기획안 §8) */}
    <div className="mtop"><button className="rb orchb" onClick={() => go('orch')} title="오케스트레이터" aria-label="오케스트레이터">{orchRow ? <FolderBot color={orchRow.b.color} size={26} mood={orchRow.sum.mood} unread={orchRow.sum.unread} recent={orchRow.sum.recent} mono /> : <FolderBot color="#e08850" size={26} mood={waiting ? 'wait' : 'idle'} mono />}</button><span className="msub"><span className={`dot ${s.online === 'on' ? 'done' : 'err'}`} />{s.hostName}<MrBadge /></span><span className="sp" /><AskChip go={go} /><button className="rb setb" onClick={() => setModal('settings')} title="설정" aria-label="설정"><Icon n="gear" size={20} /></button></div>
    <div className="mscroll" ref={scRef}>
      {/* ⚠ 찾기 칸은 찾는 중이든 아니든 **같은 자리의 같은 칸**이다 — 앞뒤를 null 로 비워 자리를 지켜야 키보드가 안 내려간다 */}
      {q === null ? <div className="mhead">
        <button className="mplan" onClick={onToday}><Icon n="plan" size={22} /><b>플래너</b>{todayN ? <span className="bd">{todayN}</span> : null}</button>
        <WaitBand go={go} open={openCtx} />
        <DoneBand go={go} />
        <RunBand go={go} />
        {here ? <div className="mcur"><div className="secl">보던 폴더</div>{rowOf(here)}</div> : null}
      </div> : null}
      <div className={`mfbar ${q === null ? '' : 'on'}`}>
        <label className="lfind"><Icon n="search" size={18} /><input ref={qRef} value={q ?? ''} enterKeyHint="go" placeholder="폴더 찾기 · 시키기" aria-label="폴더 찾기" onFocus={() => { if (q === null) { setQ(''); scRef.current?.scrollTo(0, 0) } }}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); enter() } else if (e.key === 'Escape') { e.preventDefault(); closeFind() } }}
          onBlur={() => { if (!(qRef.current?.value ?? '').trim()) setQ(null) }} /></label>
        {q !== null ? <button className="ib x" onPointerDown={(e) => e.preventDefault()} onClick={closeFind} aria-label="찾기 닫기"><Icon n="x" size={18} /></button> : <>
          {/* AZ (2026-09-25 Dave: «모바일에서도 데스크톱처럼 정렬 버튼») — 레일과 **같은 값**(`fb:railsort`)을 쓴다 */}
          <RailSortBtn size={18} opts={(Object.keys(RAIL_SORT_LABEL) as RailSort[]).map((k) => ({ k, label: RAIL_SORT_LABEL[k], hint: RAIL_SORT_HINT[k] }))} cur={railSort} set={(k) => setRailSort(k as RailSort)} n={s.bots.filter((b) => !b.orchestrator).length} onFolders={() => setModal('folders')} />
          <button className="ib ladd" onClick={() => setModal('picker')} title="폴더 선택 · 시작" aria-label="폴더 선택 · 시작"><Icon n="plus" size={18} /></button></>}
      </div>
      {q !== null ? <div className="mfind">
        {q.trim() ? <>
          <div className="secl">{hits.length ? `폴더 ${hits.length}` : '맞는 폴더 없음'}</div>
          {!hits.length ? orchLine(true) : null}
          {hits.map((b) => { const sum = sumOf(b.id); return <button key={b.id} className="mrow" data-bot={b.id} onPointerDown={() => prefetch(b.id)} onClick={() => { closeFind(); go(b.id) }}><span className="av"><FolderBot color={b.color} size={46} mood={sum?.mood} unread={sum?.unread} recent={sum?.recent} mono /></span><span className="t"><span className="l1"><b className="dn"><Hit q={q} name={b.displayName || b.name} /></b></span><span className="l2">{b.rel}</span></span></button> })}
          {cands.length ? <><div className="secl">아직 시작 안 한 폴더</div>{cands.map((c) => <button key={c.rel} className="mrow cand" data-rel={c.rel} onClick={() => { closeFind(); onStart(c.rel) }}><span className="av"><Icon n="folder" size={28} /></span><span className="t"><span className="l1"><b className="dn"><Hit q={q} name={c.name} /></b><span className="go">시작</span></span><span className="l2">{c.rel}</span></span></button>)}</> : null}
          {hits.length ? orchLine(false) : null}
          {findLine}
        </> : <div className="mfhint">폴더 이름이나 경로를 쳐 보세요 — ⏎ 는 맨 위 폴더로, 맞는 폴더가 없으면 오케스트레이터에게 보내요</div>}
      </div> : <>
      <AskStrip go={go} phone />
      {rows.map(([sec, l]) => { const list = l.filter((x) => !x.b.orchestrator); /* LS · 보던 폴더도 제자리에 남는다 */ return <div key={sec}>
        {list.length ? <div className="secl">{sec === '관제' ? '볼트' : sec}</div> : null}
        {list.map(rowOf)}
        {sec === '관제' && onPeer ? <BridgeRail phone onOpen={onPeer} /> : null}
      </div> })}
      </>}
    </div>
    {fsheet ? <><div className="backdrop" onClick={() => setFsheet(null)} /><div className="tsheet">
      <div className="grip" />
      <div className="ti">{fsheet.name}</div>
      {([['pin', fsheet.pinned ? '고정 풀기' : '맨 위에 고정'], ...(fsheet.orderedBy === 'user' ? [['unfix', '순서 고정 해제 — 끌어 놓은 자리']] : []), ['color', '색 바꾸기'], ['unlink', '목록에서 빼기 — 폴더는 그대로'], ['retire', '은퇴 (Archive 로)']] as [SwipeAct, string][]).map(([a, l]) => <button key={a} onClick={() => { const b = fsheet; setFsheet(null); void folderAct(b, a) }}><Icon n={ACT_ICON[a] as 'edit'} size={16} />{l}</button>)}
    </div></> : null}
    {q === null ? <div className="mbot"><div className="mbar"><ContextLine open={openCtx} /><NumRow setModal={setModal} phone onSess={onSess} onToday={onToday} todayN={todayN} usage={usage && usage.tools.length ? usage : null} onUsage={() => setUSheet(true)} /></div></div> : null}
  {uSheet && usage ? <><div className="backdrop" onClick={() => setUSheet(false)} /><div className="tsheet usheet"><div className="grip" /><UsageCard u={usage} /></div></> : null}</div>
}

/* ── 대화 ───────────────────────────────────────────────────────────────── */
/**
 * CF ②·④ · 받기 시작한 뒤 지난 시간으로 대화 칸 단계를 정한다(`core/loadPhase`). 단계가 바뀔 때만 다시 그린다.
 * ⚠ «옛 대화가 있나» 는 받기 시작한 순간 값으로 굳힌다 — 도중에 바뀌면 흐림 → 빈칸 → 회색 줄로 출렁인다.
 */
function useChatPhase(sid: string, hasPrev: boolean): ChatPhase {
  const t0 = useRef({ sid: '', at: 0, prev: false })
  if (sid && t0.current.sid !== sid) t0.current = { sid, at: Date.now(), prev: hasPrev }
  if (!sid) t0.current = { sid: '', at: 0, prev: false }
  const [, bump] = useState(0)
  const ms = sid ? Date.now() - t0.current.at : 0
  const wait = nextPhaseIn(!!sid, t0.current.prev, ms)
  useEffect(() => { if (wait === null) return; const t = window.setTimeout(() => bump((n) => n + 1), wait + 5); return () => window.clearTimeout(t) }, [sid, wait === null])
  return chatPhase(!!sid, t0.current.prev, ms)
}
/** CF ②③ · 받기가 실패하면 1·2·4·8·15초 간격으로 다시 — `alive()` 가 거짓이 되면(화면이 그 대상을 떠나면) 멈춘다 */
function keepTrying(f: () => Promise<void>, alive: () => boolean, wait = 1000): void {
  f().catch(() => { if (alive()) window.setTimeout(() => { if (alive()) keepTrying(f, alive, Math.min(wait * 2, 15_000)) }, wait) })
}
/** CF ④ A · 받는 동안 남겨 둔 옛 대화 — 흐리게 · 눌리지 않게(`inert`). 평소에는 감싸지 않는다(`.chat-body > …` 선택자가 그대로 맞게) */
function Ghost({ on, children }: { on: boolean; children: ReactNode }) {
  return on ? <div className="cghost" inert aria-hidden="true">{children}</div> : <>{children}</>
}
/** CF ② A · 말풍선 모양 회색 줄 — 내 말(오른쪽 둥근 칸) · 봇 말(줄 셋) · 내 말 · 봇 말(목업 그대로) */
function ChatSkel() {
  return <div className="cskel" aria-label="세션을 받는 중" role="status">
    <div className="skel me" style={{ width: '58%' }} /><div className="skel" style={{ width: '88%' }} /><div className="skel" style={{ width: '80%' }} /><div className="skel" style={{ width: '46%' }} />
    <div className="skel me" style={{ width: '52%', marginTop: 8 }} /><div className="skel" style={{ width: '84%' }} />
  </div>
}
/** 오케스트레이터 칸에만 오는 부탁들 — 다른 화면이 채우거나 보내라고 한 것 */
interface CellReq { prefill: string; onPrefilled: () => void; todoReq: { botId: string; item: TodoItem; n: number } | null; onTodoReq: () => void; sendReq: { botId: string; text: string; n: number } | null; onSendReq: () => void; attachReq: Att[]; onAttached: () => void; focusReq: number }
const NO_ATT: Att[] = [], NOP = () => undefined
/**
 * PO · 플래너 안의 대화 한 칸 — 오케스트레이터와 고른 세션. 폴더 화면의 대화와 같은 `Chat` 이고, 머리줄과 세션을 고르는 일만 플래너가 한다.
 * 파일 · 다른 세션으로 가는 길은 `openFile` · `see` 로 나간다(칸 안에서 폴더가 바뀌지 않는다).
 */
function ChatCell({ bot, sid, head, sub, say, see, go, openFile, reveal, queue, onQueue, cardFocusReq, newSession, refreshAll, req }: { bot: Bot; sid?: string; head: ReactNode; sub?: ReactNode; say: Say; see: (x: Pick<SessionInfo, 'id' | 'botId'>) => void; go: (b: string, sid?: string) => void; openFile: (b: string, rel: string, sid?: string) => void; reveal: (b: Bot, rel: string) => void; queue: string[]; onQueue: (f: (q: string[]) => string[]) => void; cardFocusReq: { sid: string; n: number } | null; newSession: () => Promise<void>; refreshAll: () => Promise<void>; req?: CellReq }) {
  const { s, ensureChat, loadTodo } = useStore(), [oref, setOref] = useState<AskRef | null>(null)
  const raw = s.sessionsByBot[bot.id] ?? [], sessions = useMemo(() => [...raw.filter((x) => sessArea(x) === 'chat'), ...raw.filter((x) => sessArea(x) === 'auto')], [raw])
  const cur = sessions.find((x) => x.id === sid), items = (sid && s.chats[sid]) || NO_ITEMS, loading = !!sid && !s.chats[sid]
  useEffect(() => { if (!sid) return; let alive = true; keepTrying(() => ensureChat(sid), () => alive); return () => { alive = false } }, [sid])   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { let alive = true; if (!s.todos[bot.id]) keepTrying(() => loadTodo(bot.id), () => alive); return () => { alive = false } }, [bot.id])   // eslint-disable-line react-hooks/exhaustive-deps
  const was = useRef<{ sid: string; items: ChatItem[]; bot: Bot } | null>(null)
  if (sid && s.chats[sid]) was.current = { sid, items: s.chats[sid], bot }
  const ghost = loading && was.current && was.current.sid !== sid && was.current.items.length ? was.current : null, phase = useChatPhase(loading ? sid! : '', !!ghost)
  const to = (b: string, id?: string) => (id ? see({ id, botId: b }) : go(b))
  return <Chat cell={{ head, sub }} bot={bot} go={to} oref={oref} onOref={setOref} sessions={sessions} cur={cur} items={items} loaded={!!sid && !!s.chats[sid]} phase={phase} ghost={phase === 'fade' ? ghost ?? undefined : undefined} pending={(sid && s.pending[sid]) || NO_PERM}
    prefill={req?.prefill ?? ''} onPrefilled={req?.onPrefilled ?? NOP} todoReq={req?.todoReq ?? null} onTodoReq={req?.onTodoReq ?? NOP} sendReq={req?.sendReq ?? null} onSendReq={req?.onSendReq ?? NOP} attachReq={req?.attachReq ?? NO_ATT} onAttached={req?.onAttached ?? NOP} focusReq={req?.focusReq ?? 0} cardFocusReq={cardFocusReq}
    onSession={(id) => to(bot.id, id)} onFile={(rel) => openFile(bot.id, rel, sid)} docBadge={0} docTabs={NO_TABS} docOn={false} onDocToggle={NOP} say={say} refreshAll={refreshAll} collapsed={false} onUncollapse={NOP} phone={false} onBack={NOP} onPanel={NOP} newSession={newSession} filesTick={s.filesTick[bot.id]} queue={queue} onQueue={onQueue} onReveal={(rel) => reveal(bot, rel)} />
}
/** OT · 대화가 없는 일의 첫 말 — 새 대화의 id 를 돌려준다 */
export interface Starter { key: string; empty: string; send: (text: string, o: { client?: unknown; model?: string; effort?: string; permissionMode?: PermissionMode }) => Promise<string> }
const NO_ITEMS: ChatItem[] = [], NO_PERM: PermissionRequest[] = [], NO_TABS: string[] = []
const BUILTIN_SLASH: SlashCmd[] = [{ name: 'compact', desc: '세션 압축 — 컨텍스트 줄이기', kind: 'cli', scope: 'cli' }, { name: 'context', desc: '컨텍스트 사용 내역', kind: 'cli', scope: 'cli' }, { name: 'clear', desc: '맥락 비우기 (처음부터 다시)', kind: 'cli', scope: 'cli' }]
interface FileNode { rel: string; dir: boolean; mtime: number }
// ⚠ 맥 파일 이름은 NFD 로 저장된다 — 비교 전에 양쪽을 NFC 로 맞추지 않으면 한글이 «아예» 안 걸린다(core/search 머리말)
const fuzzy = (q: string, s: string): number => { if (!q) return 1; const t = norm(s); const nq = norm(q); if (t.includes(nq)) return t.startsWith(nq) ? 3 : 2; let i = 0; for (const c of t) if (c === nq[i]) i++; return i === nq.length ? 1 : 0 }

function Chat({ backTo, bot, go, oref, onOref, sessions, cur, items, loaded, phase = 'ready', ghost, pending, prefill, onPrefilled, todoReq, onTodoReq, sendReq, onSendReq, attachReq, onAttached, focusReq, cardFocusReq, onSession, onFile, docBadge, docTabs, docOn, near = false, onDocToggle, say, refreshAll, collapsed, onUncollapse, phone, onBack, onPanel, newSession, filesTick, queue, onQueue, onReveal, cell, onPlan, orchMenu, bare = false, starter, after }: { /** OT · 머리는 위의 할 일 머리 막대(`TaskHead`)가 그린다 — 서브에이전트 안을 볼 때와 보여 주기에서만 제 머리가 선다 */ bare?: boolean; /** OT · 아직 대화가 없는 일 — 첫 말을 보내면 그때 대화가 생긴다. `key` 는 쓰다 만 글의 자리 */ starter?: Starter; /** OT · 대화 끝에 서는 것(프로젝트 제안) */ after?: ReactNode; /** PO · 플래너 안의 칸 — 머리줄을 플래너가 준다. 세션 줄 · 돌아가기 칩은 없다 */ cell?: { head: ReactNode; sub?: ReactNode }; /** 폰 오케스트레이터 — ‹ 는 보던 플래너로 */ onPlan?: () => void; /** PT · 할 일에서 건너온 대화 — 돌아갈 화면 이름. `gave` 면 방금 맡긴 것이다 */ backTo?: { name: string; gave: boolean }; orchMenu?: (present: () => void) => ReactNode; bot: Bot; oref: AskRef | null; onOref: (r: AskRef | null) => void; go: (botId: string, sid?: string) => void; sessions: SessionInfo[]; cur?: SessionInfo; items: ChatItem[]; loaded: boolean; /** CF · 대화 칸 단계(`core/loadPhase`) */ phase?: ChatPhase; /** CF ④ · 받는 동안 흐리게 남기는 옛 대화 — 그리기만(그 대화의 봇·세션으로 그린다 · 파일 칩이 새 폴더 기준으로 풀리지 않게) */ ghost?: { sid: string; items: ChatItem[]; bot: Bot }; pending: PermissionRequest[]; prefill: string; onPrefilled: () => void; /** TP-5 · 불러올 할 일(패널 «맡기기») */ todoReq?: { botId: string; item: TodoItem; n: number } | null; onTodoReq?: () => void; sendReq: { botId: string; text: string; n: number } | null; onSendReq: () => void; attachReq: Att[]; onAttached: () => void; focusReq: number; /** EC · 이 세션의 승인·질문 카드에 초점을 두라(⌘J 로 뛰어왔다) */ cardFocusReq?: { sid: string; n: number } | null; onSession: (sid: string) => void; onFile: (rel: string, pin?: boolean) => void; docBadge: number; docTabs: string[]; docOn: boolean; /** VD · 문서와 채팅이 한 화면에 없다 */ near?: boolean; onDocToggle: () => void; say: Say; refreshAll: () => Promise<void>; collapsed: boolean; onUncollapse: () => void; phone: boolean; onBack: () => void; onPanel: () => void; newSession: () => Promise<void>; filesTick?: number; queue: string[]; onQueue: (f: (q: string[]) => string[]) => void; onReveal: (rel: string) => void }) {
  const { s, loadTodo } = useStore()
  const [text, setText] = useState(''); const [caret, setCaret] = useState(0); const [sessSheet, setSessSheet] = useState(false); const [busy, setBusy] = useState(false)
  const strip = !phone && !cell && !bot.orchestrator && !bare
  const focusIdle = useFocusIdle()
  const [attach, setAttach] = useState<Att[]>([]); const [pop, setPop] = useState<'' | 'plus' | 'mode' | 'model' | 'effort' | 'ctx' | 'todo'>(''); const [pickOpen, setPickOpen] = useState(false); const uploading = attach.some((a) => a.uploading)   /* AP2 · 첨부 목록에서 센다 — 따로 두던 스위치는 연달아 붙이면 첫 장이 끝날 때 꺼졌다 */
  const [routineDraft, setRoutineDraft] = useState<RoutineDef | null>(null)
  /**
   * 쓰다 만 메시지는 앱을 껐다 켜도 남는다 (2026-09-13 Dave: «작성중인 채팅 텍스트 메시지가 앱을 껐다가 켜면 날라가»).
   *
   * 🔴 **세션마다 따로 둔다.** 하나로 두면 세션을 바꿔 놓고 돌아왔을 때 **남의 초안이 입력창에 들어와 있고**,
   *    그걸 모른 채 엔터를 치면 엉뚱한 대화에 엉뚱한 말이 간다. 아직 세션이 없으면 `new` 로 담았다가
   *    첫 메시지에서 지워진다.
   * ⚠ **첨부도 함께 저장한다** — 본문의 `@파일` 만 살아나고 첨부가 비면 파일 없이 보내진다(조용히 틀린다).
   * ⚠ `localStorage` 는 사생활 보호 창·저장 차단에서 **던진다.** 읽기·쓰기를 전부 try 로 감싸고,
   *    실패해도 입력은 그대로 되게 둔다 — 초안 보관은 편의지 기능의 전제가 아니다.
   */
  const draftAt = cur?.id ?? starter?.key
  const draftKey = `fb:draft:${bot.id}:${draftAt ?? 'new'}`
  const draftRef = useRef(draftKey)
  /*
   * 🔴 **DR · 초안의 정본은 호스트다** (2026-11-04 Dave: «채팅창은 자동 저장되어서 모바일이나 다른 곳에서도 동일한 세션에 동일한 채팅이 보이면 좋겠어 (첨부 포함)»).
   *    기기 저장소(localStorage)는 줄이 끊겼을 때의 예비다. 고치면 0.7초 뒤 호스트로 가고, 호스트는 같은 세션을 연 다른 기기에 알린다.
   * ⚠ **받은 초안은 다시 호스트로 밀지 않는다** — `appliedRef` 와 같은 내용이면 «내가 친 것» 이 아니다(되돌이·핑퐁 방지).
   * ⚠ **지금 치고 있는 입력창은 덮지 않는다** (`core/draft.shouldAdopt` · 1.5초). 글자가 손가락 밑에서 바뀌면 안 된다.
   * ⚠ 첨부는 경로만 간다(`cleanDraft`) — 미리보기 그림(thumb)은 그 기기 것이라 다른 기기에서는 이름 칩으로 보인다.
   */
  const sidKey = draftSid(draftAt)
  const typedAt = useRef(0); const localAt = useRef(0); const appliedRef = useRef<{ text: string; attach: DraftAtt[] } | null>(null)
  const applyDraft = (d: { text?: string; attach?: DraftAtt[] } | null, at: number) => {
    const a = (d?.attach ?? []).map((x) => ({ uploaded: true, ...x }) as Att), t = fitDraft(d?.text ?? '', a, !!phone)   // GD · 맥은 글에 없는 첨부를 버린다 — 칩을 세워 들인다
    appliedRef.current = { text: t, attach: cleanDraft({ attach: a }).attach }; localAt.current = at; setText(t); setAttach(a)
  }
  /** 호스트 것을 받아 더 새것이면 들인다 · 호스트에 없고 이 기기에만 있으면 올린다(옛 판의 기기 초안을 넘기는 길) */
  const pullDraft = (key: string, local: Draft | null) => {
    void api<{ draft: Draft | null }>(`/bots/${bot.id}/draft?sid=${encodeURIComponent(draftSid(draftAt))}`).then((r) => {
      if (draftRef.current !== key) return
      const start = pickStart(local, r.draft)
      if (start && start === r.draft && !sameDraft(start, local) && Date.now() - typedAt.current > 1500) applyDraft(start, start.at)
      else if (!r.draft && local && !isEmptyDraft(local)) void api(`/bots/${bot.id}/draft`, { body: { sid: draftSid(draftAt), ...local } }).catch(() => {})
    }).catch(() => { /* 호스트가 안 닿음 — 기기 예비본으로 계속 */ })
  }
  /** 보냈다 — 호스트 초안을 비운다(빈 값을 지금 시각으로). 다른 기기 입력창도 따라 비운다 */
  const clearHostDraft = (sid: string) => { appliedRef.current = { text: '', attach: [] }; void api(`/bots/${bot.id}/draft`, { body: { sid, text: '', attach: [], at: Date.now() } }).catch(() => {}) }
  const readLocal = (key: string): Draft | null => {
    let d: { text?: string; attach?: Att[]; at?: number } = {}
    try { d = JSON.parse(localStorage.getItem(key) ?? '{}') } catch { d = {} }
    const c = cleanDraft({ text: d.text, attach: d.attach, at: d.at ?? 1 })
    return isEmptyDraft(c) ? null : { ...c, at: d.at ?? 0 }
  }
  useEffect(() => {
    draftRef.current = draftKey                      // ⚠ setText 보다 **먼저** 바꾼다 — 저장 이펙트가 새 키로 쓰게
    let d: { text?: string; attach?: Att[]; at?: number } = {}
    try { d = JSON.parse(localStorage.getItem(draftKey) ?? '{}') } catch { d = {} }
    typedAt.current = 0
    const m = mendAtts(typeof d.text === 'string' ? d.text : '', Array.isArray(d.attach) ? d.attach : [])
    applyDraft({ text: m.text, attach: m.attach }, d.at ?? 0)
    setAttach(m.attach)   // ⚠ 이 기기 것은 미리보기(thumb)까지 그대로
    pullDraft(draftKey, readLocal(draftKey))
  }, [draftKey]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const k = draftRef.current
    const mine = { text, attach: cleanDraft({ attach }).attach }
    const remote = !!appliedRef.current && sameDraft(mine, appliedRef.current)
    if (!remote) { appliedRef.current = null; localAt.current = Date.now(); typedAt.current = Date.now() }
    const at = localAt.current
    const t = window.setTimeout(() => {
      try { if (text || attach.length) localStorage.setItem(k, JSON.stringify({ text, attach, at })); else localStorage.removeItem(k) } catch { /* 저장이 막힌 창 — 입력은 계속된다 */ }
    }, 300)
    // 올리는 중인 첨부가 있으면 다 올라간 뒤에 보낸다 — 경로가 아직 임시 이름이다
    const t2 = remote || attach.some((a) => a.uploading) ? 0 : window.setTimeout(() => { if (draftRef.current === k) void api(`/bots/${bot.id}/draft`, { body: { sid: sidKey, text, attach: mine.attach, at } }).catch(() => {}) }, 700)
    return () => { window.clearTimeout(t); if (t2) window.clearTimeout(t2) }
  }, [text, attach]) // eslint-disable-line react-hooks/exhaustive-deps
  // 다른 기기에서 고친 초안 — 이 입력창의 세션 것이면 들인다
  useEffect(() => {
    const f = s.draftIn
    if (!f || f.botId !== bot.id || f.sid !== sidKey) return
    if (shouldAdopt({ incoming: f.draft, me: s.device.id, local: { text, attach: cleanDraft({ attach }).attach, at: localAt.current }, lastTypedAt: typedAt.current })) applyDraft(f.draft, f.draft?.at ?? Date.now())
  }, [s.draftIn?.n]) // eslint-disable-line react-hooks/exhaustive-deps
  // 다시 붙으면 호스트 것을 한 번 더 본다 — 끊긴 사이 다른 기기가 고쳤을 수 있다(리포 계약: 프레임으로만 최신이 되는 것은 재접속에도)
  const wasOn = useRef(s.online === 'on')
  useEffect(() => { const on = s.online === 'on'; if (on && !wasOn.current) pullDraft(draftRef.current, readLocal(draftRef.current)); wasOn.current = on }, [s.online]) // eslint-disable-line react-hooks/exhaustive-deps

  const [drill, setDrill] = useState<string | null>(null)
  /**
   * EA · 이 세션의 맡긴 일(서브에이전트·뒤에서 도는 셸). 진행 줄의 단추가 여는 자리는 폭마다 다르다 —
   * 폰은 바닥 시트(`TaskSheet`), 그 밖은 단추 자리에 뜨는 팝오버(`TaskPop`).
   */
  const tasks = useTasks(cur?.id)
  const taskRun = useMemo(() => tasks.filter((t) => t.status === 'run').length, [tasks])
  const [bgSheet, setBgSheet] = useState(false)
  const [bgPop, setBgPop] = useState<Anchor | null>(null); const bgDown = useRef(false); const bgPopOn = useRef(false); bgPopOn.current = !!bgPop
  const openBg = () => {
    if (phone) { setBgSheet(true); return }
    const was = bgDown.current; bgDown.current = false
    if (was || bgPopOn.current) { setBgPop(null); return }
    const el = colRef.current?.querySelector('.live .bgo') as HTMLElement | null; if (!el) return
    const r = el.getBoundingClientRect(); setBgPop({ x: r.left, y: r.top - 6, up: true })
  }
  const subIds = useMemo(() => subItemIds(items), [items])
  // 패널의 [열기] — 같은 세션이면 그 서브에이전트를 열어 본다
  useEffect(() => { const f = (e: Event) => { const d = (e as CustomEvent).detail as { sid?: string; id?: string } | undefined; if (d?.id && d.sid === cur?.id) setDrill(d.id) }; window.addEventListener('fb:drill', f); return () => window.removeEventListener('fb:drill', f) }, [cur?.id])
  const [drop, setDrop] = useState<'' | 'tree' | 'files'>(''); const [dropN, setDropN] = useState(0); const dragN = useRef(0)
  const [slash, setSlash] = useState<SlashCmd[]>([]); const [files, setFiles] = useState<FileNode[] | null>(null); const [sel, setSel] = useState(0); const [dismissed, setDismissed] = useState('')
  const present = usePresent()
  const [pinnedId, setPinnedId] = useState<string | null>(null); const [atBottom, setAtBottom] = useState(true); const atBottomRef = useRef(true); atBottomRef.current = atBottom
  /**
   * 🔴 **「최근으로」 단추는 자동 스크롤과 **다른 눈금**을 쓴다** (2026-09-13 Dave: «누르려고 하면 도망가네»).
   *    하나의 문턱(80px)으로 둘을 같이 쓰면, 글이 흘러드는 동안 그 선을 오가며 단추가 **붙었다 떨어졌다** 한다
   *    — 붙을 때마다 4px 떠오르는 등장 애니메이션이 다시 돌아서 «다가가면 움직이는» 것처럼 보였다.
   *    그래서 ① 이력(hysteresis)을 준다: **240px 넘게 멀어져야 뜨고, 40px 안으로 와야 사라진다**
   *    ② 사라질 때도 **DOM 에서 빼지 않고** 투명도만 낮춘다 — 다시 뜰 때 제자리에 그대로 있다.
   */
  const [showJump, setShowJump] = useState(false)
  useEffect(() => { const el = scRef.current; if (!el || typeof ResizeObserver === 'undefined') return; const ro = new ResizeObserver(() => { if (atBottomRef.current) { ownShift(); followBottom() } }); ro.observe(el); return () => ro.disconnect() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  // 답이 그려진 뒤에 붙는 것(미디어 카드)이 높이를 늘리면 — 맨 아래를 보고 있었을 때만 따라 내려간다. 줄 수·글 길이는 그대로라 아래 효과가 못 본다
  useEffect(() => { const grew = () => { if (atBottomRef.current) followBottom() }; window.addEventListener('fb:grew', grew); return () => window.removeEventListener('fb:grew', grew) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  /**
   * 폰에서 키보드가 올라오면 **대화를 맨 아래로 붙인다** — 읽으려고 위로 올려 둔 채 입력칸을 누르면
   * 종전에는 그 자리에 그대로 멈춰 있어 «무엇에 답하는지» 가 안 보였다(Dave: «타이핑 위치 안 잡혀»).
   * 키보드가 자리를 잡는 데 몇 프레임 걸리므로 두 번 더 붙인다. 위로 올려 둔 것은 키보드를 내리면 그대로다.
   */
  const stickBottom = () => { const el = scRef.current; if (!el) return; const go = () => { el.scrollTop = el.scrollHeight }; go(); setTimeout(go, 120); setTimeout(go, 400); setTimeout(go, 800) }
  const [draft, setDraft] = useState<{ model?: string; effort?: string; permissionMode?: PermissionMode }>({})
  const fileRef = useRef<HTMLInputElement>(null); const camRef = useRef<HTMLInputElement>(null); const endRef = useRef<HTMLDivElement>(null); const taRef = useRef<InlineInputHandle>(null); const scRef = useRef<HTMLDivElement>(null); const footRef = useRef<HTMLDivElement>(null); const colRef = useRef<HTMLDivElement>(null); const lastUserRef = useRef<HTMLDivElement | null>(null)
  const state = cur?.state ?? 'idle'; const running = state === 'running'
  /** AB · 지금 대화에서 **누가 공을 들고 있나** — 헤더·얼굴·대기 줄이 이 값 하나를 같이 쓴다 */
  const chatHolder: Holder = holderOf(state, cur?.inflight, Date.now(), cur?.bg ?? 0)
  /** ⚠ 기본값도 벤더마다 다르다 — Codex 세션에 Claude 기본 모델이 박히면 첫 턴에 죽는다 */
  const vendOf = () => cur?.vendor ?? bot.vendor
  const cfg = { model: cur?.model || draft.model || (vendOf() === 'codex' ? (s.defaults.codex?.model || DEFAULT_MODEL.codex) : (s.defaults.model || DEFAULT_MODEL.claude)), effort: cur?.effort || draft.effort || (vendOf() === 'codex' ? (s.defaults.codex?.effort || DEFAULT_EFFORT.codex) : (s.defaults.effort || DEFAULT_EFFORT.claude)), mode: 'default' as PermissionMode }
  /**
   * 🔴 **EB · 칩은 «실제로 도는 모드» 를 말한다** (2026-11-11). 저장된 값(`permissionMode`)과 워커가 말한 값(`liveMode`)이 다를 수 있다 —
   *    모드를 안 정한 세션은 지금의 «새 채팅 기본 권한» 을 따라 뜬다(호스트 `spawnMode` · 2026-11-11 Dave 결정). 저장값만 보이면 «수동» 이라 적힌 세션이 묻지 않고 돈다.
   *    ⚠ 모드를 바꿔 놓고 다음 턴을 기다리는 동안(`restartPending`)은 고른 값을 보인다 — 그 옆에 «적용 중» 이 붙는다.
   */
  const storedMode = (cur?.permissionMode || draft.permissionMode || (cur ? undefined : s.defaults.permissionMode) || 'default') as PermissionMode
  const liveMode = cur ? cur.liveMode : undefined   // 아직 안 만든 세션은 고른 값(없으면 «새 채팅 기본 권한»)이 곧 뜰 모드다 — storedMode 가 이미 그 값이다
  cfg.mode = cur?.restartPending ? storedMode : (liveMode ?? storedMode)
  /** 저장값과 다르게 돌고 있다 — 팝업에 까닭을 한 줄 적는다 */
  const modeFollows = !cur?.restartPending && !!liveMode && liveMode !== storedMode
  // ⚠ 대기열은 여기서 비우지 않는다 — 세션마다 부모가 따로 들고 있다(위 `queues` 머리말)
  useEffect(() => { setDrill(null); setDraft({}); setPop(''); setBgSheet(false) }, [cur?.id])
  useEffect(() => { if (prefill) { setText((t) => joinFill(t, prefill)); onPrefilled(); taRef.current?.focus() } }, [prefill])
  useEffect(() => { if (focusReq) taRef.current?.focus() }, [focusReq])
  /**
   * EC · ⌘J 로 뛰어온 세션 — 걸린 카드에 초점을 둔다(승인 카드면 ↩ 허용 · ⎋ 거부 / 질문 카드는 초점만 — 선택지를 골라야 한다).
   * 세션을 바꾸면 대화와 카드가 뒤따라 오므로, 카드가 화면에 설 때까지 기다렸다가 **한 번만** 옮긴다(같은 요청으로 초점을 두 번 뺏지 않는다).
   */
  const cardFocusDone = useRef(0)
  useEffect(() => {
    if (!cardFocusReq || cardFocusReq.sid !== cur?.id || cardFocusDone.current === cardFocusReq.n) return
    const el = colRef.current?.querySelector<HTMLElement>('.card[data-req]'); if (!el) return
    cardFocusDone.current = cardFocusReq.n
    el.focus(); el.scrollIntoView({ block: 'nearest' })
  }, [cardFocusReq?.n, cur?.id, pending.length, loaded, drill]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (attachReq.length) { for (const r of attachReq) addAtt(r); onAttached() } }, [attachReq])
  // ⚠ `filesTick` 도 본다 — 새 슬래시 명령을 만들면(루프 8/10) 그 자리에서 `/` 메뉴에 나와야 한다
  // ⚠ CF-2 · `slashN` 도 본다 — 실 CLI 는 init 을 첫 말 뒤에 낸다. 그때 목록을 다시 받아야 /goal·/loop 이 바로 뜬다
  useEffect(() => { void api<SlashCmd[]>(`/bots/${bot.id}/slash${cur?.id ? `?sid=${cur.id}` : ''}`).then(setSlash).catch(() => {}) }, [bot.id, cur?.id, filesTick, cur?.slashN])
  useEffect(() => { setFiles(null) }, [bot.id, filesTick])
  const last = items[items.length - 1]
  const lastUser = useMemo(() => { for (let i = items.length - 1; i >= 0; i--) if (items[i].kind === 'user') return items[i] as Extract<ChatItem, { kind: 'user' }>; return null }, [items])
  /** CL-1 · 멈춘 턴이 고친 파일 — «응답을 멈췄어요» 줄에 칩으로(⇄ 로 무엇이 바뀌었나). 파일은 되돌리지 않는다 */
  const stoppedFiles = useMemo(() => { const out: string[] = []; for (let i = items.length - 1; i >= 0; i--) { const it = items[i]; if (it.kind === 'user') break; if (it.kind === 'files') for (const p of it.paths) if (!out.includes(p)) out.push(p) } return out }, [items])
  const pinnedItem = useMemo(() => (pinnedId ? (items.find((x) => x.id === pinnedId && x.kind === 'user') as Extract<ChatItem, { kind: 'user' }> | undefined) ?? null : null), [items, pinnedId])
  const lastAssistant = useMemo(() => { for (let i = items.length - 1; i >= 0; i--) if (items[i].kind === 'assistant') return items[i].id; return null }, [items])
  const retShown = useRetShown(bot.id) && !cell && !bare, inCell = useRef(!!cell)
  /** 칸이 둘이면 창 전체로 오는 단축키는 초점이 든 칸만 받는다 */
  const mine = () => !inCell.current || !!colRef.current?.contains(document.activeElement)
  // 오케스트레이터로 돌아오면(칩이든 레일이든) 돌아가기 표식은 할 일을 다 했다
  useEffect(() => { if (bot.orchestrator) setRet(null) }, [bot.orchestrator])
  /** ON · 오케스트레이터 줄기 맨 위의 «‹ 이전 주제» — 이 주제 바로 앞에 연 채팅 세션 */
  const orchPrev = useMemo(() => (bot.orchestrator ? prevTopic(sessions.filter((x) => sessArea(x) === 'chat'), cur?.id) : undefined), [bot.orchestrator, sessions, cur?.id])
  /**
   * 🔴 **AJ · CLI 가 낡아서 나는 고장은 화면이 먼저 말한다** (2026-09-24 Dave). 앱은 **호스트의 CLI** 로 도는데
   *    그게 낡으면 새 모델이 400 으로 죽고, 그 사정은 **오류 글 안에만** 있었다 — 사람이 어느 기계에 들어가
   *    무엇을 쳐야 하는지 스스로 알아내야 했다. 이제 띠가 뜨고 **거기서 바로** 올린다(폰·데스크톱 같다).
   */
  const [cliV, setCliV] = useState<string | null>(null)
  const [mRef, setMRef] = useState(false)   // AL · 모델 새로고침 중
  const [cliBusy, setCliBusy] = useState(false)
  const loadCli = async () => { try { const a = await api<{ id: string; version: string | null }[]>('/agents'); setCliV(a.find((x) => x.id === 'claude')?.version ?? null) } catch { /* 못 물어봤으면 조용히 */ } }
  useEffect(() => { void loadCli() }, [])
  const streaming = !!(last && (last.kind === 'assistant' || last.kind === 'thinking') && last.streaming)
  /** 마지막 몇 줄에서 «몇 판이 필요하다» 를 읽는다 — CLI 가 정확히 말해 주므로 밖에 물으러 가지 않는다 */
  /** 최근 글·오류 글(새 것부터) — 판정은 `core/cliUpdate.cliNeedsUpdate` 한 곳이 한다 */
  const cliTexts = useMemo(() => items.slice(-6).reverse().map((it) => (it as { text?: string; error?: string }).text ?? (it as { error?: string }).error ?? ''), [items])
  const cliSays = useMemo(() => cliNeedsUpdate(cliV, cliTexts), [cliV, cliTexts])
  const cliNeed = cliSays.need
  /**
   * 🔴 **AS · 「지금 판」이 없어도 띠는 뜬다** (2026-09-25 Dave 신고 · 스크린샷_046 — 미니에서 Opus 5.5 를
   *    고르자 `400 Claude Code 2.1.278 does not support this model` 이 났는데 **업데이트 띠가 안 떴다**).
   * ⚠ 종전에는 「지금 판」을 `/api/agents` 에만 물었고, 그 답이 비면(`version: null`) `cliTooOld` 가
   *    **조용히 false** 가 되어 띠가 통째로 사라졌다 — 고칠 방법을 화면이 안 알려 주니 매 턴 같은 400 만 났다.
   * ⇒ **오류 글에 두 판이 다 들어 있다.** 물어본 값이 있으면 그것을 쓰고, 없으면 CLI 가 제 입으로 말한 값을 쓴다.
   */
  const cliNow = cliSays.now
  const cliOld = cliSays.old
  /**
   * S · **맨 아래까지 봤으면 읽음** (2026-09-21 Dave 확정). 판정은 `core/unread.shouldMarkRead` 한 곳 —
   * 화면은 «맨 아래인가 · 아직 자라는가» 만 알려 주고, 적을지 말지는 순수 함수가 정한다.
   * ⚠ 볼트에 적으므로(폰·맥 공유) 한 번 적은 것은 다시 안 적는다 — `readAt` 이 이미 앞서 있으면 함수가 false 를 낸다.
   */
  useEffect(() => {
    if (!cur || !shouldMarkRead({ atBottom, streaming, lastReplyAt: cur.lastReplyAt, readAt: cur.readAt })) return
    const t = window.setTimeout(() => { void api(`/sessions/${cur.id}/read`, { body: { at: cur.lastReplyAt } }).catch(() => {}) }, 400)
    return () => window.clearTimeout(t)
  }, [cur?.id, cur?.lastReplyAt, cur?.readAt, atBottom, streaming])
  // 컴포저 높이 → 본문 아래 여백 (유리 뒤로 글이 지나가되 가려지진 않게)
  // I-2 · 컴포저가 자라면(줄이 늘면) 본문 아래 여백(--footh)이 커진다 — 맨 아래를 보고 있었으면 **그 자리에서 따라 붙는다.**
  //   위의 스크롤 컨테이너 ResizeObserver 는 «상자 크기» 만 보므로 패딩만 커지는 이 경우를 못 본다(실측: 마지막 메시지가 52px 가려짐).
  useEffect(() => { const el = footRef.current, col = colRef.current; if (!el || !col) return; const ro = new ResizeObserver(() => { col.style.setProperty('--footh', `${el.offsetHeight}px`); if (atBottomRef.current) { ownShift(); followBottom() } }); ro.observe(el); return () => ro.disconnect() }, [collapsed])
 // eslint-disable-line react-hooks/exhaustive-deps
  // 스크롤 위치 → ↓ 버튼(맨 아래가 아닐 때) · 직전 질문 고정(원래 메시지가 헤더 위로 사라졌을 때)
  /**
   * O · **따라가기는 부드럽게, 맨 아래일 때만** (2026-09-19 실측: 토큰마다 `scrollTop = scrollHeight` 로 한 줄 반씩 «툭» 붙었다 — 폰 12회·데스크톱 7회).
   *    rAF 로 프레임당 최대 10px 씩 옮긴다(120ms 안에 한 줄). 사용자가 60px 이상 올려 봤으면 따라가지 않고 「↓ 새 내용」 만 켠다 — 다시 맨 아래로 오면 재개.
   *    ⚠ 자동 따라가기가 만든 스크롤은 «사용자가 올렸다» 로 세지 않는다(`autoScrollRef`).
   */
  const followRaf = useRef(0); const autoScrollRef = useRef<number | null>(null); const smoothUntilRef = useRef(0);   /* 「최근으로」 의 smooth 스크롤이 내는 중간 scroll 이벤트는 «사람이 올렸다» 가 아니다 */ const streamingRef = useRef(false); streamingRef.current = streaming
  // O · 상태 줄이 사라지는 순간의 «툭» — 사라진 높이만큼 아래 여백(--settle)을 남겨 scrollHeight 가 줄지 않게 한다(클램프 점프 없음). 다음 내용이 자라면 0 으로
  const liveWas = useRef(false)
  useEffect(() => {
    const on = !!(cur && (running || state === 'awaiting_input')); const col = colRef.current
    if (liveWas.current && !on && col && atBottomRef.current) col.style.setProperty('--settle', '32px')
    if (on && col) col.style.setProperty('--settle', '0px')
    liveWas.current = on
  }, [cur?.id, running, state])
  const followBottom = () => {
    const el = scRef.current; if (!el || followRaf.current) return
    const step = () => {
      followRaf.current = 0; const el2 = scRef.current; if (!el2 || !atBottomRef.current) return
      const target = el2.scrollHeight - el2.clientHeight; const d = target - el2.scrollTop
      if (d <= 1) { autoScrollRef.current = el2.scrollTop; return }
      // 몇 줄이 아니라 화면 하나가 넘게 벌어졌으면(처음 열기 · 한꺼번에 온 메시지) 기어가지 않고 한 번에 — 10px/프레임은 «토큰이 자라는 한 줄» 을 위한 값이다
      if (d > 160 && !streamingRef.current) { el2.scrollTop = target; autoScrollRef.current = el2.scrollTop; return }
      const before = el2.scrollTop; el2.scrollTop = before + Math.min(10, d); autoScrollRef.current = el2.scrollTop
      // ⚠ 더 못 내려가면(소수점 끝) 멈춘다 — 안 그러면 rAF 가 매 프레임 scrollTop 을 건드려 열린 메뉴(Float 는 scroll 에 닫힌다)가 바로 닫힌다(스모크 E 실측)
      if (Math.abs(el2.scrollTop - before) < 0.25) { autoScrollRef.current = null; return }
      followRaf.current = requestAnimationFrame(step)
    }
    followRaf.current = requestAnimationFrame(step)
  }
  // 입력칸이나 화면 높이가 줄면 브라우저가 scrollTop 을 새 끝으로 당긴다. 그 scroll 이벤트가 오기 전에 보낸 말이 붙으면 «끝에서 멀다 = 사람이 올렸다» 로 읽혀
  // 따라가기가 끊겼다(2026-12-27 폰 실측 · 보낸 말이 입력칸 뒤에 남음). 크기가 바뀐 그 자리에서 당겨진 값을 «우리가 놓은 값» 으로 적는다
  const ownShift = () => { const el = scRef.current; if (el) autoScrollRef.current = el.scrollTop }
  useEffect(() => () => cancelAnimationFrame(followRaf.current), [])
  // 🔴 «우리가 옮긴 스크롤» 은 불리언이 아니라 **우리가 놓은 scrollTop 값**으로 알아본다 (P 라운드 실측) — 불리언이면 따라가기 프레임과
  //    사용자의 위로 당기기 사이에서 사용자 scroll 이벤트가 «자동» 으로 먹혀 다시 끌려 내려갔다(O 스모크 간헐 빨강). 값이 다르면 사람이 움직인 것이다.
  const measure = (keepBottom = false) => { const el = scRef.current; if (!el) return; const d = el.scrollHeight - el.scrollTop - el.clientHeight; const ours = (autoScrollRef.current != null && Math.abs(el.scrollTop - autoScrollRef.current) < 1.5) || performance.now() < smoothUntilRef.current; if (keepBottom) setAtBottom(true)   /* 🔴 여기서 표식(autoScrollRef)을 지우지 않는다 — 내용이 자란 직후의 이 호출이 표식을 먼저 써 버리면, 뒤따라 오는 **우리 자신의 scroll 이벤트**가 표식 없이 거리만으로 판정된다. 코드블록처럼 한 프레임에 60px 넘게 자라면 «사람이 올렸다» 로 읽혀 따라가기가 끊겼다(2026-11-12 실측 · 폰 폭). 표식은 그 scroll 이벤트가 쓴다 */; else if (ours) { autoScrollRef.current = null; setAtBottom(true) } else { const nb = d < 60; if (!nb) { /* 사람이 올렸다 — 상태 커밋을 기다리지 않고 **지금** 따라가기를 끊는다. 안 그러면 다음 rAF 가 한 번 더 내리고 그 scroll 이벤트가 «우리 것» 으로 읽힌다(O 스모크 간헐) */ atBottomRef.current = false; if (followRaf.current) { cancelAnimationFrame(followRaf.current); followRaf.current = 0 } autoScrollRef.current = null } setAtBottom(nb) }   /* 우리가 옮긴 스크롤은 «맨 아래를 보는 중» 을 유지한다 */ if (d <= 1) autoScrollRef.current = el.scrollTop   /* 🔴 정확히 맨 아래에 있으면 **언제나** 그 자리를 표식으로 적는다 (2026-12-23). 답이 끝나는 프레임에 내용이 잠깐 줄었다 는다(실측 1344→1308→1376) — 줄어든 순간 브라우저가 스크롤을 끝으로 당기고, 그 scroll 이벤트는 다시 자란 뒤에 와서 «사람이 68px 올렸다» 로 읽혔다(24번 중 15번 끊김). 자리가 그대로면 사람이 움직인 것이 아니다 */; setShowJump((was) => (was ? d > 40 : d > 240)); /* Q-2 · 고정 질문은 «마지막 질문» 이 아니라 **화면 바로 위로 지나간 질문** — 더 올리면 그 앞 질문으로 바뀐다 (2026-09-19 Dave) */ const lim = el.getBoundingClientRect().top + (phone ? 52 : 44); let pid: string | null = null; for (const u of el.querySelectorAll<HTMLElement>('.umsg[data-id]')) { if (u.getBoundingClientRect().bottom < lim) pid = u.dataset.id ?? null; else break } setPinnedId(pid) }
  useEffect(() => { const el = scRef.current; if (!el) return; measure(); const onScroll = () => measure(); el.addEventListener('scroll', onScroll, { passive: true }); return () => el.removeEventListener('scroll', onScroll) }, [collapsed, cur?.id, phone]) // eslint-disable-line react-hooks/exhaustive-deps
  // ⚠ 내용이 자란 직후의 거리(d)는 «사용자가 올렸다» 가 아니다 — 따라가는 중이면 맨 아래 상태를 지킨 채 잰다(keepBottom)
  useEffect(() => { const el = scRef.current; if (!el) return; if (atBottom) { followBottom(); measure(true) } else measure() }, [items.length, last && (last.kind === 'assistant' || last.kind === 'thinking') ? last.text.length : 0, pending.length, cur?.activity, lastUser?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  // 세션을 바꿨을 때만 **즉시** 맨 아래 — 그 밖의 모든 따라가기는 부드럽게(followBottom)
  useEffect(() => { const el = scRef.current; if (el) { el.scrollTop = el.scrollHeight; autoScrollRef.current = el.scrollTop } }, [cur?.id])
  const modelKeys = useRef<string[]>([])
  useEffect(() => { if (!pop) return; const off = (e: MouseEvent) => { if (!(e.target as HTMLElement).closest('.cpop, .cbtn, .ring, .plusb')) setPop('') }; const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented) setPop(''); if (pop === 'mode' && vendOf() !== 'codex' && /^[1-5]$/.test(e.key) && !(e.target as HTMLElement).matches('textarea,input')) { e.preventDefault(); void applyCfg({ permissionMode: MODES[Number(e.key) - 1].v }) } if (pop === 'model' && /^[1-9]$/.test(e.key) && !e.metaKey && !e.ctrlKey && !e.altKey && !(e.target as HTMLElement).matches('textarea,input')) { const v = modelKeys.current[Number(e.key) - 1]; if (v) { e.preventDefault(); void applyCfg({ model: v }) } } }; window.addEventListener('mousedown', off); window.addEventListener('keydown', key); return () => { window.removeEventListener('mousedown', off); window.removeEventListener('keydown', key) } }, [pop])
  /**
   * 🔴 **돌던 대화의 모델을 바꾸는 건 공짜가 아니다** (2026-09-15 Dave 지정 — Claude Code 와 같은 확인창).
   *    지금까지의 대화는 **지금 모델 기준으로 캐시**돼 있다. 모델을 갈면 다음 메시지에서 전체 세션을
   *    다시 읽으므로 한도를 더 쓴다. 그래서 «바꿀까요» 를 한 번 묻는다.
   * ⚠ **아직 한 마디도 안 한 세션은 안 묻는다** — 캐시된 것이 없으니 물어볼 이유가 없다.
   * ⚠ 노력·권한 모드는 안 묻는다(캐시를 안 버린다). 「다시 묻지 않기」는 이 기기에 적힌다.
   */
  const applyCfg = async (p: { model?: string; effort?: string; permissionMode?: PermissionMode }) => {
    setPop('')
    if (!cur) { setDraft((d) => ({ ...d, ...p })); return }
    if (p.model !== undefined && p.model !== (cur.model ?? '') && cur.cliSessionId) {
      const okGo = await askConfirm({
        title: '모델을 바꿀까요?',
        body: `현재 세션은 ${modelLabel(cur.model, vend)} 기준으로 캐시되어 있어요. ${modelLabel(p.model, vend)}로 전환하면 다음 메시지를 보낼 때 ${vend === 'codex' ? 'Codex' : 'Claude'}가 전체 세션을 다시 읽으며, 이는 한도를 더 많이 사용해요.`,
        ok: '모델 바꾸기',
        remember: 'fb:askmodel'
      })
      if (!okGo) return
    }
    try {
      // EB · 모드는 도는 워커에 바로 넣는다 — 호스트가 워커의 답을 기다린 뒤 «바로 적용됐나» 를 돌려준다
      const r = await api<SessionInfo>(`/sessions/${cur.id}/settings`, { body: p })
      if (r?.restartPending) say(p.permissionMode !== undefined && r.modeApplied === 'next' ? '다음 턴부터 적용돼요 — 이 턴은 Folder Bot 이 대신 답해요' : '이 턴이 끝나면 적용돼요')
      else if (p.permissionMode !== undefined && r?.modeApplied === 'now') say('바로 적용됐어요')
    } catch (e) { say(errText('설정을 못 바꿨어요', e)) }
  }
  // J-1 · 이 화면이 어떤 기기인지 — 호스트가 origin·device 를 붙이고, 화면은 종류·손가락·열 수 있나·모드를 말한다
  const clientCtx = () => ({ tier: phone ? 'phone' : localBridge() ? 'desktop' : 'browser', touch, canOpenOnDevice: !!localBridge() && !phone, openMode: localBridge() ? (lcfgC?.openMode ?? '') : '' })
  // CC · 소통·채널 세션에 쓴 말은 호스트가 새 채팅으로 갈라 연다 — 돌려받은 id 가 다르면 그리로 넘어간다
  const post = async (t: string) => { if (cur) { const r = await api<{ sessionId?: string }>(`/sessions/${cur.id}/send`, { body: { text: t, client: clientCtx() } }); if (r?.sessionId && r.sessionId !== cur.id) { moveOff(cur.id, r.sessionId); await refreshAll(); onSession(r.sessionId) } } else if (starter) moveOff(newSid(bot.id), await starter.send(t, { client: clientCtx(), ...draft })); else { const r = await api<{ sessionId: string }>(`/bots/${bot.id}/send`, { body: { text: t, name: '메인', client: clientCtx(), ...draft } }); moveOff(newSid(bot.id), r.sessionId); await refreshAll(); onSession(r.sessionId) } }
  // ⚠ 대기열을 내보내는 일은 **부모**가 한다 — 보고 있지 않은 세션의 것도 나가야 하기 때문(위 머리말)
  /**
   * VD · 보고 있는 문서 (`core/docRef.ts`) — 칩이 보이는 그대로 간다. 플래너 안의 채팅 · `/명령` · 개요 덩이를 붙였을 때는 안 붙는다.
   * `hold` — 멈춘 말을 고쳐 다시 보낼 때는 그때 붙어 간 것(없었으면 null)을 쓴다.
   */
  const [hold, setHold] = useState<DocRef | null | undefined>(undefined)
  const citeAt: CiteAt = { botId: bot.id, sid: cur?.id ?? newSid(bot.id), near, attached: attach.map((a) => a.abs) }
  const citeOn = !cell && !oref && refFits(text)
  const citeNow = (): DocRef | null => (!citeOn ? null : hold !== undefined ? hold : citeOf(citeAt))
  const sendText = async (raw: string, direct = false, ref: DocRef | null = null) => {
    let t = raw.trim(); if ((!t && !attach.length && !oref) || busy || uploading) return
    if (oref) { t = withAskRef(t, oref); onOref(null) }
    const wasFixing = fixing && !!cur?.stopped && !running && !!t
    setFixing(false)
    t = attachTail(t, attach)
    if (ref) { t = withDocRef(t, ref); sentCite() }
    // 🔴 CL-1 · 고쳐 다시 — B(되감기)가 되면 멈춘 말 직전으로 갈라 보낸다. 안 되면(Codex · 기록에 멈춘 말이 없음) A — 앞 대화는 두고 머리말 한 줄
    if (wasFixing) { if (await rewindSend(t)) return; t = `[앞 요청은 사람이 멈췄다 — 아래로 바꾼다]\n${t}` }
    setText(''); setAttach([])
    // 보냈으면 초안은 그 자리에서 지운다. ⚠ 첫 메시지는 세션을 만들며 키가 `new` → 실제 id 로 바뀌므로
    //    지연 저장이 새 키에 대고 지우는 수가 있다 — 둘 다 명시적으로 치운다.
    try { localStorage.removeItem(draftRef.current); localStorage.removeItem(`fb:draft:${bot.id}:new`) } catch { /* */ }
    clearHostDraft(sidKey); if (sidKey !== 'new') clearHostDraft('new')   // DR · 다른 기기에도 «보냈음» 이 간다
    // 🔴 미뤄진 질문만 떠 있으면 대기열에 묶지 않고 바로 보낸다 — 호스트가 이 글로 질문을 닫는다(2026-10-02 Dave: «AskUserQuestion 을
    //    두번씩»). 묶어 두면 글이 안 보이게 기다리다 카드에 답한 **뒤에** 따로 들어가, 모델이 같은 질문을 또 하기도 했다.
    const deferredOnly = state === 'awaiting_input' && pending.length > 0 && pending.every((p) => p.deferred)
    // CC · 갈라 열릴 자동화 세션(소통·채널)은 기다리지 않는다 — 말은 그 세션이 아니라 새 채팅으로 간다
    const forks = !!cur && takeoverMode(cur) === 'fork'
    if (!direct && !forks && (running || (state === 'awaiting_input' && !deferredOnly))) { onQueue((q) => [...q, t]); return }
    setBusy(true); try { await post(t) } catch (e) { say(errText('못 보냈어요', e)) } finally { setBusy(false) }
  }
  const send = () => sendText(text, false, citeNow())
  // CJ · 폰 알약 «오케스트레이터에게 보내기» — 이 봇의 대화가 선 뒤(세션이 골라졌거나 아직 세션이 하나도 없을 때) 한 번만 보낸다.
  // ⚠ 봇 id 를 맞춰 본다 — 화면이 아직 옛 폴더면 그 폴더로 나가 버린다(대기열 사고와 같은 꼴 · 위 `queues` 머리말)
  // ⚠ `sendText` 를 거치지 않는다 — 같은 커밋에서 옛 폴더의 첨부·고쳐 다시(`fixing`)·초안 키가 아직 남아 있어, 그 첨부가 딸려 가고 오케스트레이터 초안이 지워졌다(리뷰 10/16).
  //    친 말만 보낸다: 일하는 중·확인 대기면 대기열, 아니면 바로. 바쁜 중이어도 말을 잃지 않는다.
  useEffect(() => {
    if (!sendReq || sendReq.botId !== bot.id || (!cur && sessions.length)) return
    const t = sendReq.text.trim(); onSendReq(); if (!t) return
    if (cur && (cur.state === 'running' || cur.state === 'awaiting_input')) { onQueue((q) => [...q, t]); return }
    void post(t).catch((e) => say(errText('못 보냈어요', e)))
  }, [sendReq?.n, bot.id, cur?.id, sessions.length]) // eslint-disable-line react-hooks/exhaustive-deps
  /**
   * 🔴 **CL-1 · 멈추기** (2026-10-16 Dave «추천대로»). ⏹ 와 ⎋ 가 같은 길이다. 사람이 멈추면 호스트가 대기 말을 붙잡아 둔다(`held`) —
   *    [이어 보내기] 하거나 새 말을 보내야 나간다. 입력칸의 글은 지우지 않는다.
   */
  const stopNow = () => { if (cur && (running || state === 'awaiting_input')) void api(`/sessions/${cur.id}/interrupt`, { body: { by: 'human' } }).catch((e) => say(errText('못 멈췄어요', e))) }
  /**
   * 🔴 **CL-2 · 멈추고 바로 보내기(⌥⏎ · ⚡)** — 실 CLI(2.1.288) 스파이크(10/16): 턴 중에 넣은 말은 다음 단계의 도구 결과 옆에 끼어 들어가는데,
   *    모델이 그것을 «도구 결과 속 지시(주입)» 로 보고 따르지 않았다. 그래서 끼워 넣지 않고 **멈춘 뒤 새 턴으로** 보낸다(기획안 §6 의 대안).
   *    지금 하던 단계가 잘린다는 것을 단추 이름에 드러낸다.
   * 🔁 **2026-11-11 다시 쟀더니 달라졌다 (EC)** — CLI 2.1.322 에서는 턴 중에 넣은 말(`priority: "next"` · 우선순위 없음 둘 다)을 모델이 **같은 턴 안에서**
   *    도는 도구가 끝난 직후 따랐다(`07_검증/2026-11-11_실측_CLI-2.1.322-…` · 호스트가 보내는 모양 그대로 두 번 더 쟀다). 그래서 대기 줄의 [⚡ 지금] 을
   *    **[끼워 넣기]**(멈추지 않고 넣는다 · 아래 `steerQueued`)와 **[멈추고 보내기]**(이 절 그대로)로 나눴다.
   *    ⚠ ⏎(줄 서기)와 ⌥⏎(멈추고 보내기)는 그대로다 — 10/16 Dave 결정(⑤ A)이라 바꾸지 않는다. 위 2.1.288 기록도 그때의 사실이라 지우지 않는다.
   */
  const curRef = useRef(cur); curRef.current = cur
  /** 지금 말을 넣으면 안 되나 — 호스트 `mustWait` 와 같은 판정(미뤄진 질문만 걸렸으면 넣어도 된다) */
  const mustWaitNow = () => running || (state === 'awaiting_input' && !(pending.length > 0 && pending.every((p) => p.deferred)))
  const sendNow = async () => {
    if (!cur || (!text.trim() && !attach.length && !oref) || busy || uploading) return
    const sid = cur.id
    // 보낼 글은 지금 떼어 두고 입력칸은 바로 비운다 — 멈추기를 기다리는 동안 새로 친 글을 지우지 않게(리뷰 10/16)
    // 고쳐 다시 중에 ⌥⏎ — 이미 멈춘 뒤라 ⏎ 와 같은 길(되감기 B · 안 되면 머리말 A)로 보낸다
    if (fixing && cur.stopped && !running && state !== 'awaiting_input') { void send(); return }
    let t = text.trim(); const ref = citeNow()
    setFixing(false)
    if (oref) { t = withAskRef(t, oref); onOref(null) }
    t = attachTail(t, attach)
    if (ref) { t = withDocRef(t, ref); sentCite() }
    setText(''); setAttach([]); try { localStorage.removeItem(draftRef.current) } catch { /* */ }
    clearHostDraft(sidKey)
    // 미뤄진 질문만 걸린 대기는 턴이 이미 끝났다 — 멈출 것 없이 바로 보낸다(그 말이 질문을 닫는다 · 리뷰 10/16)
    if (!mustWaitNow()) { try { await post(t) } catch (e) { onQueue((q) => [t, ...q]); say(errText('못 보냈어요', e)) } return }
    await api(`/sessions/${sid}/interrupt`, { body: { by: 'human' } }).catch(() => {})
    let idle = false
    for (let i = 0; i < 60; i++) { const c = curRef.current; if (!c || c.id !== sid || (c.state !== 'running' && c.state !== 'awaiting_input')) { idle = true; break } await new Promise((r) => setTimeout(r, 150)) }
    // ⚠ 9초 안에 안 멈췄으면 끼워 넣지 않고 대기열 맨 앞에 둔다 — 일하는 중에 밀어 넣으면 «주입» 으로 읽힌다(스파이크)
    // 대기열은 멈춤으로 붙잡혀 있으니 풀어 둔다 — 안 그러면 [이어 보내기] 를 누를 때까지 이 말이 묶인다
    if (!idle) { onQueue((q) => [t, ...q]); void api(`/sessions/${sid}/resume`, { body: {} }).catch(() => {}); say('아직 멈추는 중이라 대기열 맨 앞에 넣었어요 — 지금 일이 끝나면 바로 나가요'); return }
    try { await post(t) } catch (e) { onQueue((q) => [t, ...q]); say(errText('못 보냈어요', e)) }
  }
  /** 대기 줄의 [⚡ 지금] — 그 말을 대기열에서 빼고 멈춘 뒤 바로 보낸다(입력칸은 건드리지 않는다) */
  const nowQueued = async (i: number) => {
    const t = queue[i]; if (!cur || !t) return
    const sid = cur.id
    onQueue((l) => l.filter((_, k) => k !== i))
    if (mustWaitNow()) {
      await api(`/sessions/${sid}/interrupt`, { body: { by: 'human' } }).catch(() => {})
      let idle = false
      for (let k = 0; k < 60; k++) { const c = curRef.current; if (!c || c.id !== sid || (c.state !== 'running' && c.state !== 'awaiting_input')) { idle = true; break } await new Promise((r) => setTimeout(r, 150)) }
      if (!idle) { onQueue((q) => [t, ...q]); void api(`/sessions/${sid}/resume`, { body: {} }).catch(() => {}); say('아직 멈추는 중이라 대기열 맨 앞에 넣었어요 — 지금 일이 끝나면 바로 나가요'); return }
    }
    try { await post(t) } catch (e) { onQueue((q) => [t, ...q]); say(errText('못 보냈어요', e)) }   // 실패하면 말을 잃지 않게 되돌린다
  }
  /**
   * 🔴 **EC · 대기 줄의 [끼워 넣기]** — 그 말을 대기열에서 빼, 턴을 멈추지 않고 도는 턴에 바로 넣는다(호스트 `queue-steer` → `priority: "next"`).
   *    **먼저 빼고 부른다** — 부르는 사이 턴이 끝나도 부모의 «대기열 내보내기» 가 같은 말을 또 보내지 않게.
   *    누르는 사이 턴이 끝났으면 호스트가 보통 말로 보낸다(`how: 'sent'` — 말을 잃지 않고 한 번만 나간다).
   *    호스트가 거절하면(409 · Codex · 승인/질문 카드가 걸림) 그 말을 줄 맨 앞에 되돌리고 까닭을 말한다.
   */
  const steerBusy = useRef(false)
  const steerQueued = async (i: number) => {
    const t = queue[i]; if (!cur || !t || steerBusy.current) return
    const sid = cur.id
    steerBusy.current = true
    onQueue((l) => l.filter((_, k) => k !== i))
    try {
      const r = await api<{ how: 'steered' | 'sent'; sessionId?: string }>(`/sessions/${sid}/queue-steer`, { body: { text: t, client: clientCtx() } })
      if (r.how === 'sent') say('그사이 턴이 끝나서 바로 보냈어요')
      if (r.sessionId && r.sessionId !== sid) { await refreshAll(); onSession(r.sessionId) }
    } catch (e) { onQueue((q) => [t, ...q]); say(errText('못 보냈어요', e)) } finally { steerBusy.current = false }
  }
  /**
   * 🔴 **EF · 대기 줄의 [지금 보내기] 하나** (2026-11-17 Dave: «끼워서 보내기 말고, '지금 보내기' 로 바꾸고 '멈추고 보내기' 는 필요 없어 없애줘»).
   *    [끼워 넣기] [멈추고 보내기] 둘을 단추 하나로 합쳤다. 누르면 그 자리에서 할 수 있는 가장 덜 자르는 길로 간다 —
   *    도는 턴에 넣을 수 있으면 끼워 넣고(`steerQueued` · 멈추지 않음), 도는 턴이 없으면 바로 보내고, Codex 처럼 넣을 수 없는 세션이면
   *    종전 [멈추고 보내기] 길(`nowQueued`)로 간다. 승인·질문 카드가 걸려 있을 때만 흐리게 서서 까닭을 말한다(카드에 먼저 답한다 — EC 그대로).
   *    판정은 호스트와 같은 `core/steer` 하나다.
   */
  const sendV = steerVerdict({ vendor: cur?.vendor ?? bot.vendor, state: cur?.state ?? 'idle', pending })
  const sendWhy = sendV.why === 'card' ? sendV.text : undefined
  const sendTip = sendV.ok ? '하던 일을 멈추지 않고, 이 말을 지금 도는 턴에 넣어요' : sendV.why === 'codex' ? 'Codex 세션은 일하는 중에 말을 받지 못해요 — 하던 단계를 멈추고 바로 보내요' : '지금 바로 보내요'
  const [fixing, setFixing] = useState(false)
  /** CL-1 B · 되감기로 보내기 — 호스트가 못 하면 false(화면이 A 로 보낸다) */
  const rewindSend = async (t: string): Promise<boolean> => {
    if (!cur || !cur.stopped) return false
    setText(''); setAttach([]); try { localStorage.removeItem(draftRef.current) } catch { /* */ }
    clearHostDraft(sidKey)
    setBusy(true)
    try { const r = await api<{ ok: boolean }>(`/sessions/${cur.id}/rewind`, { body: { text: t, client: clientCtx() } }); return !!r.ok } catch { return false } finally { setBusy(false) }
  }
  /** [다시 시도] — 되감아 같은 말을 다시(대화에 같은 말이 두 번 서지 않게). 안 되면 그냥 다시 보낸다 */
  const retryStopped = async () => { if (!lastUser) return; if (!(await rewindSend(lastUser.text))) void sendText(lastUser.text) }
  useEffect(() => { setFixing(false) }, [cur?.id])
  useEffect(() => { if (!fixing) setHold(undefined) }, [fixing])
  /** 멈춘 자리 — [프롬프트 고치기] 는 마지막 말을 입력칸으로 올린다(⎋ 취소) · [다시 시도] 는 같은 말을 다시 보낸다 */
  const fixPrompt = () => { if (!lastUser) return; const p = peelDocRef(lastUser.text); setText(p.text); setHold(p.ref); setFixing(true); window.setTimeout(() => taRef.current?.focus(), 0) }
  /**
   * ⎋ = 멈추기 — 단 **먼저 닫을 것이 있으면 그쪽이 먼저**다(창·시트·메뉴·팝업 · 입력칸의 `/`·`@` 목록 · 대기 줄 고치기).
   * ⚠ 창을 닫는 ⎋ 처리기가 먼저 돌아 창을 지운 뒤에 이 처리기가 «아무것도 없네» 하고 멈추면 안 된다 — 그래서 **누르는 순간(capture)** 에 열린 것을 재 두고,
   *   입력칸 처리기가 쓴 ⎋ 는 `defaultPrevented` 로 거른다.
   */
  const escDenied = useRef(0)
  useEffect(() => {
    let open = false
    const cap = (e: KeyboardEvent) => { if (e.key === 'Escape') open = !!document.querySelector('.modal-w, .modal, .backdrop, .tsheet, .menu, .cpop, .colsheet') }
    const f = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.isComposing || e.defaultPrevented || open) return
      // ⚠ 초점이 대화 열 밖(할 일 편집·필터·문서 편집기…)에 있으면 그쪽의 ⎋ 다 — 거기서 누른 ⎋ 로 턴을 멈추지 않는다(리뷰 10/16)
      const ae = document.activeElement as HTMLElement | null
      if (ae && ae !== document.body && !ae.closest('.col.chat')) return
      if (!mine()) return
      // 초점이 어디에도 없을 때는 대화 열이 화면에 보일 때만 — 폰에서 폴더·문서 화면을 ⎋ 로 닫는 길과 겹치지 않게
      const col = colRef.current?.getBoundingClientRect(); if (!col || col.width < 120 || col.right <= 0 || col.left >= window.innerWidth) return
      const c = curRef.current; if (!c || (c.state !== 'running' && c.state !== 'awaiting_input')) return
      /**
       * 🔴 **EC · 승인 카드가 걸려 있으면 ⎋ 는 그 카드를 거부하는 것 하나만 한다** — 턴은 멈추지 않는다(한 번의 ⎋ 가 두 일을 하지 않는다).
       *    «먼저 닫을 것이 있으면 그쪽이 먼저» 의 연장이다: 열린 창·목록 → 걸린 승인 카드 → 도는 턴. 초점이 든 카드가 있으면 그 카드, 없으면 맨 위 카드.
       *    거부는 카드의 [거부] 단추를 그대로 누른다(같은 길 · 실패하면 카드가 말한다). 질문 카드(AskUserQuestion)는 여기서 답하지 않는다 — 종전대로 턴 멈추기로 간다.
       *    ⚠ ⎋ 로 카드를 거부한 직후 0.7초 안의 ⎋ 는 버린다 — 연달아(두 번 톡톡) 누른 ⎋ 가 거부에 이어 턴까지 멈추거나, 바로 뒤따라 온 다음 카드까지
       *      거부하지 않게. 턴을 멈추려면 한 박자 쉬고 다시 누른다.
       */
      if (Date.now() - escDenied.current < ESC_AFTER_DENY_MS) { e.preventDefault(); return }
      const card = ae?.closest<HTMLElement>('.card[data-kind="perm"]') ?? colRef.current?.querySelector<HTMLElement>('.card[data-kind="perm"]')
      if (card) { e.preventDefault(); escDenied.current = Date.now(); card.querySelector<HTMLButtonElement>('button[data-act="deny"]')?.click(); return }
      e.preventDefault(); void api(`/sessions/${c.id}/interrupt`, { body: { by: 'human' } }).catch(() => {})
    }
    window.addEventListener('keydown', cap, true); window.addEventListener('keydown', f)
    return () => { window.removeEventListener('keydown', cap, true); window.removeEventListener('keydown', f) }
  }, [])
  /** ⏎ 가 보내기인 기기인가 — 폰 화면도 아니고 손가락 포인터도 아닐 때만 (위 `onKey` 머리말) */
  const touch = useMedia('(pointer: coarse)'); const [lcfgC] = useLocalSettings()
  // BO · 방금 «＋ 새 세션» 으로 연 세션(아직 임시)이면 바로 칠 수 있게 입력칸에 커서를 둔다. 터치 기기는 자판이 튀어 올라 두지 않는다
  useEffect(() => { if (cur && s.ghosts[cur.id] && !touch) taRef.current?.focus() }, [cur?.id])
  const enterSends = !phone && !touch
  const sendKey = enterSends ? '⏎' : '⌘⏎'   // ⚠ 손가락 기기에는 키 안내를 안 쓴다 — ⌘ 키가 없다(2026-09-25 디자인 검수 · N 의 «폰 안내에 ⌘V 없음» 과 같은 뜻)
  /**
   * 🔴 **볼트 안 파일은 복사하지 않는다** — 맥 앱은 놓인 파일의 진짜 경로를 안다(`pathOf`, preload 의 webUtils).
   *    호스트에 «이 경로가 볼트 안이냐» 를 물어(`exists` 가 절대 경로도 받는다) 안이면 그대로 첨부, 밖이면
   *    `첨부/` 에 복사한다. 브라우저·폰은 경로를 모르므로 언제나 복사다.
   * ⚠ 복사 중인 파일도 **칩으로 먼저 선다**(회전 표시) — 25MB 를 올리는 몇 초 동안 «놓았는데 아무 일도 없다» 로
   *    보이면 안 된다. 실패하면 그 칩만 빠지고 이유를 말한다.
   */
  const upload = async (raw: File[], at?: Span | null) => {
    if (fileRef.current) fileRef.current.value = ''
    if (!raw.length) return
    // N-3 · 10개 · 합계 50MB — 넘치면 이유와 함께 거절(들어갈 수 있는 것만 넣는다)
    const room = attachRoom(attRef.current, raw); const list = room.ok as File[]; if (room.reason) say(room.reason)
    if (!list.length) return
    /*
     * 🔴 AP2 · **칩은 모두 지금, 그 자리에 세우고** 올리기는 뒤에서 한다. 종전에는 하나 올리고 다음 칩을 세워서, 그 사이 친 글자와 엉키고
     *    하나가 실패하면 나머지가 말없이 빠졌다. 이름표도 여기서 겹치지 않게 정하고 다시 바꾸지 않는다(`core/attachPlace` 머리말).
     */
    const jobs = list.map((f) => { const p = desk?.pathOf?.(f) || '', thumb = f.type.startsWith('image/') ? URL.createObjectURL(f) : undefined; if (thumb) blobs.add(thumb); return { f, p, att: { rel: `pending:${f.name}:${Date.now()}:${Math.random()}`, abs: p, name: f.name, uploading: true, pct: 0, thumb, size: f.size } as Att } })
    const fresh = addAtts(jobs.map((j) => j.att), at)
    const errs: unknown[] = []
    for (const { f, p, att } of jobs) {
      const key = att.rel, mine = fresh.get(key); if (!mine) continue   // 이미 붙어 있는 파일 — 칩만 하나 더 섰다
      upJobs.set(key, 'going')
      const settle = (r: Att | null) => { upJobs.set(key, r); setAttach((l) => (r ? l.map((x) => (x.rel === key ? r : x)) : l.filter((x) => x.rel !== key))); if (!r && attRef.current.some((x) => x.rel === key)) setText((t) => dropChip(t, [...attRef.current.map(attName), attName(mine)], attName(mine))) }
      try {
        const hit = p ? (await api<Record<string, { rel: string; dir: boolean } | false>>(`/bots/${bot.id}/exists`, { body: { rels: [p] } }).catch(() => null))?.[p] : null   // 호스트가 모르는 경로 — 복사로
        if (hit) { settle({ rel: hit.rel, abs: p, dir: hit.dir, name: mine.name, thumb: mine.thumb, size: f.size }); continue }
        const r = await uploadFile(bot.id, f, (pct) => setAttach((a) => a.map((x) => (x.rel === key ? { ...x, pct } : x))))
        settle({ rel: r.rel, abs: r.abs, name: mine.name, uploaded: true, thumb: mine.thumb, size: f.size })
      } catch (e) { errs.push(e); settle(null) }
    }
    if (errs.length) say(errText(errs.length > 1 ? `${errs.length}개를 못 붙였어요` : '못 붙였어요', errs[0]))
    // 잘 붙었으면 말하지 않는다 — 칩과 썸네일이 곧 답이고, 알림은 방금 붙인 자리를 덮었다(AP2 캡처)
  }
  /**
   * 🔴 **첨부는 글 속 `@이름` 토큰이다** (2026-09-15 Dave: «칩이 채팅 창 안으로 들어가야 해»). 입력창(InlineInput)이 그 토큰을
   *    칩으로 그린다. 그래서 첨부를 더하는 길은 하나 — 목록에 넣고 글의 **커서 자리**(끌어 놓았으면 놓은 자리 · AP2)에 토큰을 세운다.
   *    반대로 사람이 글에서 칩을 지우면(⌫) 토큰이 사라지고, 아래 효과가 목록에서도 뺀다. 두 표면이 어긋날 수 없다.
   * 돌려주는 것은 **새로 들어간 것**(열쇠 → 이름표가 정해진 첨부). 이미 붙은 파일(같은 경로)은 목록에 또 넣지 않고 칩만 세운다.
   */
  const attRef = useRef(attach); attRef.current = attach
  const addAtts = (list: Att[], at?: Span | null, token = true): Map<string, Att> => {
    const fresh = new Map<string, Att>(), labels: string[] = []; let all = attRef.current
    for (const a of list) {
      const same = all.find((x) => x.rel === a.rel || (!!a.abs && x.abs === a.abs)); if (same) { labels.push(attName(same)); continue }
      const nm = freeName(attName(a), all.map(attName)), b = nm === attName(a) ? a : { ...a, name: nm }
      all = [...all, b]; fresh.set(a.rel, b); labels.push(nm)
    }
    attRef.current = all   // 같은 틱에 또 부르면(할 일의 사진 여러 장) 앞의 것을 안다
    if (fresh.size) setAttach((l) => [...l, ...[...fresh.values()].filter((b) => !l.some((x) => x.rel === b.rel))])
    // AW · 글에 이미 그 이름이 서 있으면(`@todo.md` 를 쳐 두고 메뉴로 첨부) 칩을 또 세우지 않는다 — 끌어다 **자리를 고른** 때만 그 자리에 세운다
    const on = at ? null : new Set(findChips(text, labels).map((h) => h.name)), put = on ? labels.filter((n) => !on.has(n)) : labels
    if (!phone && token && put.length) taRef.current?.insert(put, at, !touch)   // N-1 · 폰은 칩이 글 위 별도 행이라 글에 토큰을 안 넣는다(보낼 때 목록이 그대로 붙는다)
    return fresh
  }
  const addAtt = (a: Att) => { addAtts([a]) }
  /** 썸네일의 ✕ — 글에서 이름표를 빼면 목록은 아래 효과가 따라 뺀다. 폰은 글에 이름표가 없어 목록에서 바로 뺀다 */
  const dropAtt = (a: Att) => { if (phone) setAttach((l) => l.filter((x) => x.rel !== a.rel)); else setText((t) => dropChip(t, attach.map(attName), attName(a))) }
  /**
   * DY · 붙여 넣은 칩을 첨부로 들인다 (2026-11-30 Dave «이미지 칩은 복사 했다가 다시 붙여넣기 하니깐 없어지네»). 잘라내면 칩이 글에서 빠지며
   *    목록에서도 빠지므로, 붙일 때 클립보드에 실린 경로로 다시 세운다. 다른 봇에서 온 칩은 경로 그대로(보낼 때 절대 경로를 쓴다).
   *    토큰은 입력칸이 이미 글에 넣는다 — 여기서는 목록만 채운다(addAtt 처럼 토큰을 끝에 또 붙이지 않는다).
   */
  const adoptChips = (cs: { name: string; abs: string; dir?: boolean }[]) => setAttach((l) => {
    const add = cs.filter((c) => !l.some((x) => x.abs === c.abs)).map((c): Att => ({ rel: c.abs.startsWith(bot.abs + '/') ? c.abs.slice(bot.abs.length + 1) : c.abs, abs: c.abs, dir: c.dir, name: c.name }))
    return add.length ? [...l, ...add] : l
  })
  /* 🔴 GD(2026-12-27) · 처음 설 때는 거르지 않는다 — 그 순간의 글은 아직 빈 글인데 위 효과가 초안의 첨부를 막 넣었다. 빈 글로 거르면 다른 화면에 갔다 온 것만으로 첨부가 다 빠졌다(planner-sess 로 찾음) */
  const chipsOn = useRef(false)
  useEffect(() => {
    if (!chipsOn.current) { chipsOn.current = true; return }
    if (phone) return   // 폰은 토큰이 없다 — 칩의 ✕ 가 목록을 뺀다 (N-1)
    // CB · 글에 남은 칩만 첨부로 둔다 — 이름은 첨부 목록과 맞춰 찾는다(공백이 든 이름이 여기서 조용히 빠졌다)
    setAttach((l) => { const names = new Set(findChips(text, l.map(attName)).map((h) => h.name)); return l.every((a) => names.has(attName(a))) ? l : l.filter((a) => names.has(attName(a))) })
  }, [text]) // eslint-disable-line react-hooks/exhaustive-deps
  /*
   * DX · 칩 미리보기와 머리 그림 (2026-11-29 Dave «마우스 오버 미리보기 기능이 많이 취약»). 답 속 파일 칩(`FileChip`)과 같은 카드를 건다 —
   *    봇 폴더 안 파일이면 호스트에서, 올리는 중이거나 이 기기에서 붙인 그림이면 그 기기의 그림(thumb)으로. 폴더는 미리보기가 없다.
   *    그림 첨부는 칩 머리에 작은 그림이 선다(다른 기기에서 이어 받은 초안처럼 thumb 이 없으면 호스트에서 받는다).
   */
  const nos = useMemo(() => picNos(attach), [attach])
  const chipsByName = useMemo(() => Object.fromEntries(attach.map((a) => {
    const abs = a.abs || `${bot.abs}/첨부/${a.name ?? ''}`
    const rel = a.uploading ? undefined : abs.startsWith(bot.abs + '/') ? abs.slice(bot.abs.length + 1) : undefined
    const img = /\.(png|jpe?g|gif|webp|avif)$/i.test(a.name ?? abs)
    const thumb = a.thumb ?? (img && rel ? `/api/bots/${bot.id}/raw?rel=${encodeURIComponent(rel)}&token=${encodeURIComponent(token())}` : undefined)
    const preview = a.dir || (!rel && !a.thumb) ? undefined : { kind: 'file' as const, botId: bot.id, rel: rel ?? '', thumb: a.thumb, name: attName(a) }
    const no = nos.get(a.rel)   // AP2 · 그림은 위 썸네일과 같은 번호로 부른다 — 파일 이름은 올리면 뜨는 카드에
    return [attName(a), { abs, dir: a.dir, label: no ? `이미지 #${no}` : undefined, folder: no ? undefined : chipParts(abs, bot.abs, !!a.dir).folder, busy: a.uploading, thumb, preview, icon: <Icon n={a.dir ? 'folder' : 'doc'} size={11} color="var(--t3)" /> }]
  })), [attach, nos, bot.abs, bot.id])
  const relOf = (p: string) => (p.startsWith(bot.abs + '/') ? p.slice(bot.abs.length + 1) : null)
  const shown = ghost && !drill ? ghost.items : items
  const rowBot = ghost && !drill ? ghost.bot : bot   // CF ④ · 흐린 옛 대화는 줄로만 그린다 — 마지막 질문·고정 질문은 지금 세션 것(`items`)으로 센다
  const busyTurn = !(ghost && !drill) && (running || state === 'awaiting_input')   // 도는 턴의 마지막 글은 아직 답으로 못 박지 않는다(`core/chatRows`)
  const rows = useMemo(() => buildRows(shown, drill, busyTurn), [shown, drill, busyTurn])
  /**
   * 🔴 **CO · 안 읽은 답은 처음부터** (2026-10-16 Dave). 세션을 **열 때 한 번** «여기부터 새 답» 줄을 정하고(`core/unread.openAnchor`) 그 줄을 화면 위에 맞춘다.
   *    판정 기준은 볼트의 읽은 자리(`readAt` · 폰·맥 공유)라 새로 셀 것이 없다. 연 것만으로는 읽음이 아니다 — 맨 아래까지 내려가야 읽음(9/21).
   * ⚠ 정하는 것은 **대화가 처음 받아진 뒤 한 번**이다(`loaded`). 그 뒤 답이 더 와도, 읽음이 적혀도 줄은 그대로 둔다 — 다시 세면 선이 따라 내려가며 자리가 튄다.
   * ⚠ 새 답이 한 화면에 다 들어가면 맨 아래 그대로 둔다(지금과 같다). 선만 남는다.
   * ⚠ iOS Safari 는 `overflow-anchor` 가 없어 위쪽 그림·코드가 늦게 그려지면 자리가 밀린다 — 120·400·800ms 에 다시 맞추되,
   *   **사람이 그사이 움직였으면 손대지 않는다**(우리가 놓은 값과 다르면 사람이다 · P 라운드와 같은 판정).
   */
  const [newMark, setNewMark] = useState<{ sid: string; id: string | null; stay?: boolean }>({ sid: '', id: null })
  useEffect(() => {
    if (!cur || !loaded || drill || newMark.sid === cur.id) return
    // ⚠ 다른 봇에 갔다 와도 **같은 새 답이면** 자리를 다시 정하지 않는다(기획안 §9) — 그새 새 답이 왔을 때만 다시 정한다
    //    표시는 처음 정한 자리에 그대로 두되 다시 굴리지는 않는다(`stay` · 리뷰 10/16 — 종전에는 표시가 사라졌다)
    const was = ANCHORED.get(cur.id)
    if (was && was.at === (cur.lastReplyAt ?? 0)) { setNewMark({ sid: cur.id, id: was.id, stay: true }); return }
    // DZ · 선은 과정이 아니라 **답 바로 위**에 선다 — 과정 줄이 골라지면 그 턴의 답으로 내려간다(`answerAt`)
    const i = answerAt(rows, openAnchor(rows.map((r) => (r.k === 'proc' ? { t: r.steps[0].t, user: false } : r.k === 'prior' ? { t: r.items[0].t, user: true } : { t: r.it.t, user: r.it.kind === 'user' })), cur.lastReplyAt, cur.readAt))
    const id = i >= 0 ? rowId(rows[i]) : null
    ANCHORED.set(cur.id, { at: cur.lastReplyAt ?? 0, id })
    setNewMark({ sid: cur.id, id })
  }, [cur?.id, loaded, rows, drill])
  useEffect(() => {
    if (!cur || newMark.sid !== cur.id || !newMark.id || newMark.stay) return
    const sc = scRef.current; if (!sc) return
    let ours: number | null = null
    const place = (): boolean => {
      const el = sc.querySelector<HTMLElement>('.newmark'); if (!el) return false
      if (ours != null && Math.abs(sc.scrollTop - ours) > 2) return false   // 사람이 움직였다
      const top = Math.max(0, sc.scrollTop + el.getBoundingClientRect().top - sc.getBoundingClientRect().top - (phone ? 56 : 48))
      if (sc.scrollHeight - top <= sc.clientHeight + 4) return false        // 새 답이 한 화면 안 — 맨 아래 그대로
      if (followRaf.current) { cancelAnimationFrame(followRaf.current); followRaf.current = 0 }
      atBottomRef.current = false; autoScrollRef.current = null; setAtBottom(false)
      sc.scrollTop = top; ours = sc.scrollTop
      return true
    }
    if (!place()) return
    const ts = [120, 400, 800].map((ms) => window.setTimeout(place, ms))
    return () => ts.forEach((t) => window.clearTimeout(t))
  }, [newMark])
  const markRow = newMark.sid === cur?.id && !drill ? markAt(rows, newMark.id) : -1
  /** 과정을 펼쳤을 때의 한 줄 — 도구는 도구 줄, 생각 · 자동 허용은 평소의 줄 */
  const procLine = (it: ChatItem) => (it.kind === 'tool' ? <ToolLine key={it.id} it={it} base={rowBot.abs} onFile={(p) => onFile(relOf(p) || p)} /> : <Item key={it.id} it={it} bot={rowBot} items={shown} onFile={(p) => onFile(p)} onReveal={onReveal} onDrill={(id) => setDrill(id)} state={state} say={say} isLastAssistant={false} isLastUser={false} userRef={lastUserRef} />)
  const drillSub = drill ? (items.find((x) => x.id === drill) as Sub | undefined) : undefined
  // 슬래시 · @ — 캐럿 앞 토큰으로 판단
  const before = text.slice(0, caret)
  /**
   * 슬래시 — **캐럿 앞 토큰**으로 본다(@ 와 같은 규칙). 종전에는 «메시지 전체가 /낱말» 일 때만 떴다
   * (`/^\/(\S*)$/`) — 그래서 «안녕 /» 처럼 문장 중간에 치면 목록이 안 나왔다 (2026-09-13 Dave).
   * 낱말 경계 뒤의 `/` 만 인정한다 — 경로(`src/client`)의 슬래시에는 안 뜬다.
   */
  const slashM = dismissed !== text ? /(?:^|\s)\/([^\s/]*)$/.exec(before) : null
  const slashQ = slashM ? slashM[1] : null
  const atM = dismissed !== text ? /(?:^|\s)@([^\s@]*)$/.exec(before) : null
  const atQ = atM ? atM[1] : null
  /**
   * 🔴 TP-5 · `#` = 이 폴더의 열린 할 일 고르개 (2026-12-08 Dave 확정 «칩과 프롬프트 펼침»).
   *    고르면 할 일이 칩(세부 파일)으로 붙고, 사진도 칩으로, 프롬프트는 입력칸에 펼쳐진다 — 사람이 고쳐서 보낸다.
   *    프롬프트가 없으면 호스트가 Haiku 로 짓고 그 할 일에 남긴다(다음엔 다시 짓지 않는다).
   * ⚠ 오케스트레이터는 todo 가 아니라 받은 편지함이라 뜨지 않는다.
   */
  const openTodos = useMemo(() => (s.todos[bot.id] ?? []).filter((t) => !t.done && !t.proposed), [s.todos, bot.id])
  const hashM = dismissed !== text && !bot.orchestrator ? /(?:^|\s)#([^\s#]*)$/.exec(before) : null
  const hashQ = hashM ? hashM[1] : null
  const hashList = useMemo(() => { if (hashQ === null) return []; const q = hashQ.toLowerCase(); return openTodos.map((t) => ({ t, sc: q ? fuzzy(q, t.title) * 2 + fuzzy(q, t.desc ?? '') : 1 })).filter((x) => x.sc > 0).sort((a, b) => b.sc - a.sc).slice(0, 8).map((x) => x.t) }, [hashQ, openTodos])
  const slashList = useMemo(() => { if (slashQ === null) return []; const all = [...slash, ...BUILTIN_SLASH.filter((b) => !slash.some((x) => x.name === b.name))]; const q = slashQ.toLowerCase(); return all.filter((c) => fuzzy(q, c.name) > 0).sort((a, b) => fuzzy(q, b.name) - fuzzy(q, a.name)).slice(0, 12) }, [slashQ, slash])
  useEffect(() => { if (atQ !== null && !files) { void api<{ rel: string; dir: boolean; mtime: number; children?: unknown[] }[]>(`/bots/${bot.id}/files?depth=6`).then((tree) => { const out: FileNode[] = []; const walk = (n: typeof tree) => { for (const x of n) { out.push({ rel: x.rel, dir: x.dir, mtime: x.mtime }); if (x.children) walk(x.children as typeof tree) } }; walk(tree); setFiles(out) }).catch(() => setFiles([])) } }, [atQ, files])
  const atList = useMemo(() => { if (atQ === null || !files) return []; const q = atQ.toLowerCase(); return files.map((f) => ({ f, sc: fuzzy(q, f.rel.split('/').pop() ?? '') * 2 + fuzzy(q, f.rel) + (docTabs.includes(f.rel) ? 3 : 0) })).filter((x) => x.sc > 0).sort((a, b) => b.sc - a.sc || b.f.mtime - a.f.mtime).slice(0, 8).map((x) => x.f) }, [atQ, files, docTabs])
  useEffect(() => { setSel(0) }, [slashQ, atQ, hashQ])
  /** 고른 명령을 **캐럿 앞 토큰 자리에만** 끼워 넣는다 — 앞뒤 문장을 지우지 않는다 */
  const pickSlash = (c: SlashCmd) => {
    setDismissed('')
    if (c.name === 'clear') { setText(''); void newSession(); return }
    if (c.name === 'context') { setText(''); setPop('ctx'); return }
    const at = slashM ? before.length - slashM[0].length + (slashM[0].startsWith('/') ? 0 : 1) : 0
    const head = text.slice(0, at), tail = text.slice(caret)
    const ins = `/${c.name} `
    setText(head + ins + tail); const pos = at + ins.length
    setCaret(pos); taRef.current?.focus()
    requestAnimationFrame(() => taRef.current?.setSelection(pos))
  }
  const pickAt = (f: FileNode) => { const a: Att = { rel: f.rel, abs: `${bot.abs}/${f.rel}`, dir: f.dir }; addAtts([a], null, false); const name = attName(attRef.current.find((x) => x.abs === a.abs) ?? a); const start = caret - (atQ?.length ?? 0) - 1; const next = `${text.slice(0, start)}@${name} ${text.slice(caret)}`; setText(next); setCaret(start + name.length + 2); setDismissed(''); requestAnimationFrame(() => taRef.current?.setSelection(start + name.length + 2)) }
  const [todoBusy, setTodoBusy] = useState<string | null>(null)
  /** 폰 — 입력칸에 초점이 있을 때(키보드가 올라왔을 때)만 «클립보드에서 붙이기» 를 세운다. 늘 서 있으면 대화 끝 카드를 가린다 */
  const [cinFocus, setCinFocus] = useState(false)
  /** TP-5 · 할 일 하나를 불러온다 — 세부 파일 칩 · 사진 칩 · 프롬프트(없으면 Haiku 가 짓는다) */
  const loadTodoIn = async (t: TodoItem) => {
    if (todoBusy) return
    setTodoBusy(t.title)
    try {
      const r = await api<{ id: string | null; prompt: string; generated: boolean; fallback?: boolean; images: { file: string; rel: string; abs: string }[] }>(`/bots/${bot.id}/todo/prompt`, { body: { line: t.line, title: t.title } })
      const rel = r.id ? `todo.assets/notes/${r.id}.md` : 'todo.md'
      addAtt({ rel, abs: `${bot.abs}/${rel}`, name: `☐ ${t.title}` })
      for (const im of r.images) addAtt({ rel: im.rel, abs: im.abs })
      setText((x) => joinFill(x, r.prompt))
      if (r.fallback) say('Haiku 를 못 불러 기본 문장으로 채웠어요 — 고쳐서 보내세요')
      taRef.current?.focus()
    } catch (e) { say(`할 일을 못 불러왔어요 — ${(e as Error).message}`) } finally { setTodoBusy(null) }
  }
  /** GD · 넘긴 할 일의 시킬 말을 호스트가 짓는 중 — 그동안 친 글과 섞이지 않게 입력칸을 잠근다. 다 채우면 맥에서는 바로 고치게 초점을 준다(폰은 자판이 글을 가린다) */
  const filling = cur?.unsent === 'fill'
  useEffect(() => { if (cur?.unsent === 'ready' && !phone) taRef.current?.focus() }, [cur?.id, cur?.unsent]) // eslint-disable-line react-hooks/exhaustive-deps
  const pickHash = (t: TodoItem) => { const start = caret - (hashQ?.length ?? 0) - 1; const next = `${text.slice(0, start)}${text.slice(caret)}`; setText(next); setCaret(start); setDismissed(''); requestAnimationFrame(() => taRef.current?.setSelection(start)); void loadTodoIn(t) }
  useEffect(() => { if (todoReq && todoReq.botId === bot.id) { onTodoReq?.(); void loadTodoIn(todoReq.item) } }, [todoReq?.n]) // eslint-disable-line react-hooks/exhaustive-deps
  // 맥 메뉴의 «보내기» — 단축키(⌘⏎)와 **같은 길**로 들어온다
  useEffect(() => { const f = () => { if (mine()) void send() }; window.addEventListener('fb:send', f); return () => window.removeEventListener('fb:send', f) })
  const onKey = (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.nativeEvent.isComposing) return
    const list: (SlashCmd | FileNode | TodoItem)[] = slashList.length ? slashList : atList.length ? atList : hashList
    if (list.length && (slashQ !== null || atQ !== null || hashQ !== null)) {
      if (e.key === 'ArrowDown') { e.preventDefault(); setSel((i) => (i + 1) % list.length); return }
      if (e.key === 'ArrowUp') { e.preventDefault(); setSel((i) => (i - 1 + list.length) % list.length); return }
      if (e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey)) { e.preventDefault(); const it = list[sel]; if ('name' in it) pickSlash(it); else if ('rel' in it) pickAt(it); else pickHash(it); return }
      if (e.key === 'Escape') { e.preventDefault(); setDismissed(text); return }
    }
    /**
     * 🔴 **⏎ 는 자판이 있으면 «보내기», 폰에서는 «줄 바꾸기»** (2026-09-15 Dave — Claude Desktop 과 같은 방향:
     *    *«맥에서는 Enter 가 전송, shift+Enter 가 줄내림. 모바일에서는 Enter 가 줄내림이고 버튼을 눌러야 전송»*).
     *
     * ⚠ 2026-09-14 에는 **양쪽 다 ⌘⏎ 만**이었다(반쯤 쓴 말이 나가는 게 싫어서). 뒤집은 이유는 «두 기기를
     *   같이 쓰니 방향을 통일하고 싶다» 이고, 통일의 기준은 **자판이 딸려 있나**다 — 자판 앞에서는 ⏎ 가
     *   보내기고 ⇧⏎ 가 줄 바꿈, 엄지로 치는 화면에서는 ⏎ 가 줄 바꿈이고 보내기는 단추뿐이다.
     *
     * 🔴 **가르는 기준은 창 너비가 아니라 «손가락이냐»** — 폰 화면(`phone`)이거나 거친 포인터(`touch`)면
     *    ⏎ 는 줄 바꿈이다. 너비만 보면 아이패드 가로(넓다)에서 소프트 자판의 ⏎ 가 말을 쏴 버린다.
     * ⚠ 한글 조합 중의 ⏎ 는 **조합 끝내기**다 — 맨 위 `isComposing` 가드가 그걸 막는다(빼면 «안녕」 치다 나간다).
     * ⚠ `/` · `@` 목록이 떠 있을 때의 ⏎ 는 **고르기**다(위 분기) — 보내기가 아니라 채우기다.
     * ⚠ ⌘⏎ 는 **어느 기기에서나** 보내기로 남긴다 — 맥 메뉴가 쓰는 길이고, 폰에 외장 자판을 붙인 사람의 길이다.
     */
    if (e.key === 'Escape' && fixing) { e.preventDefault(); setFixing(false); setText(''); return }
    if (e.key !== 'Enter') return
    // CL-2 · ⌥⏎ = 멈추고 바로 보내기(일하는 중일 때만 · 결정 ⑤ A — ⏎ 는 지금처럼 대기)
    if (e.altKey && cur && (running || state === 'awaiting_input')) { e.preventDefault(); void sendNow(); return }
    if (e.metaKey || e.ctrlKey) { e.preventDefault(); void send(); return }
    if (!enterSends || e.shiftKey || e.altKey) return
    e.preventDefault(); void send()
  }
  const hasText = !!text.trim() || attach.length > 0 || !!oref
  const mode: 'send' | 'queue' | 'stop' | 'off' = hasText ? (running || state === 'awaiting_input' ? 'queue' : 'send') : running ? 'stop' : 'off'
  const ctx = cur?.ctx; const pct = ctx ? Math.min(100, Math.round((ctx.used / ctx.window) * 100)) : 0
  /**
   * 🔴 **채팅에 쓴 한 줄을 그대로 루틴으로** (2026-09-13 Dave: «루틴을 폴더 채팅에서 바로 채팅으로 생성»).
   *    「매주 월요일 아침 9시에 지난주 정리해 줘」 라고 써 두고 + → 루틴으로 만들기 를 누르면
   *    주기·이름·프롬프트가 **채워진 채로** 편집 화면이 뜬다. ⛔ 저장은 사람이 누른다 — 주기는 추측이라
   *    틀릴 수 있고, 틀린 추측을 조용히 저장하면 엉뚱한 시각에 봇이 혼자 일한다.
   * ⚠ 글이 비어 있으면 **직전에 보낸 말**을 쓴다 — 「아까 그거 매일 해 줘」 가 자연스러운 흐름이다.
   */
  /** 쓰는 중인 글 속의 주소 — 도메인 단위로 접는다(같은 사이트를 여러 번 쓰면 칩은 하나) */
  const draftLinks = useMemo(() => {
    const re = new RegExp(BARE_URL_RE.source, 'g'); const seen = new Set<string>(); const out: string[] = []
    for (let m = re.exec(text); m; m = re.exec(text)) { const h = faviconHost(m[0]); if (!h || seen.has(h)) continue; seen.add(h); out.push(m[0]); if (out.length >= 4) break }
    return out
  }, [text])
  const routineSrc = () => (text.trim() || peelDocRef(items.filter((x) => x.kind === 'user').pop()?.text || '').text).trim()
  const routinePeek = () => { const src = routineSrc(); if (!src) return '무엇을 시킬지 먼저 쓰세요'; return cronFromText(src).label }
  const openRoutine = () => {
    const src = routineSrc()
    if (!src) { say('무엇을 시킬지 먼저 쓰세요'); return }
    const g = cronFromText(src)
    setRoutineDraft({ name: routineName(g.rest || src), cron: g.cron, prompt: g.rest || src, approve: 'readonly', push: true })
    setText('')
  }
  /**
   * 🔴 **칩은 실제 워커의 모드를 말해야 한다** (2026-09-18 Dave: «중간에 권한을 바꿨는데 그 이후에도 계속
   *    실행하기 전에 물어보네»). 모드는 스폰 인자라 이 턴이 끝나야 새 워커가 뜬다 — 그 사이 칩이 새 값만
   *    보여 주면 «바꿨는데 왜 물어봐» 가 된다. 그 사이는 호스트가 새 모드를 대신 집행하고(host/session.ts
   *    `autoAllow`), 칩에는 «적용 중» 을 단다. 데스크톱 푸터에만 있던 힌트는 폰에서 안 보였다.
   */
  const modePendTitle = '이 턴은 Folder Bot 이 새 모드대로 대신 답하고, 턴이 끝나면 새 모드로 이어서 재시작해요 (세션 내용은 그대로)'
  /** EB · Codex 세션에는 권한 모드가 없다 — 샌드박스가 그 자리다(설정 › Codex). 칩은 그 값을 보이고 고르는 목록은 안 연다 */
  const cxSandbox = CODEX_SANDBOX.find((x) => x.v === (s.defaults.codex?.sandbox ?? 'read-only'))?.t ?? '읽기만'
  const modeBtn = vendOf() === 'codex'
    ? <button className={`cbtn ${pop === 'mode' ? 'on' : ''}`} onClick={() => setPop(pop === 'mode' ? '' : 'mode')} title="Codex 권한 (샌드박스)">{cxSandbox}<span className="chev">▾</span></button>
    : <button className={`cbtn ${pop === 'mode' ? 'on' : ''}`} onClick={() => setPop(pop === 'mode' ? '' : 'mode')} title={cur?.restartPending ? modePendTitle : '모드'} data-mode={cfg.mode}>{modeLabel(cfg.mode)}{cur?.restartPending ? <span className="pend">적용 중</span> : cur?.modeApplied === 'now' ? <span className="pend pend-now">바로 적용</span> : null}<span className="chev">▾</span></button>
  /**
   * 🔴 **고를 목록은 «이 세션의 벤더» 가 정한다** — Claude 목록을 Codex 세션에 보여 주면
   *    고르는 순간 CLI 가 «모델이 없다» 로 그 자리에서 죽는다(이름 체계가 다르다).
   */
  const vend = cur?.vendor ?? bot.vendor
  // ⚠ 모델 목록은 모듈 한 곳에 있다 — 새로 받아 오면 이 화면도 다시 그린다(`consts.ts` 의 `onModels`)
  const [modelTick, setModelTick] = useState(0)
  useEffect(() => onModels(() => setModelTick((n) => n + 1)), [])
  void modelTick
  const modelList = modelsFor(vend), effortList = effortsFor(vend)
  // 「더 많은 모델」 — 긴 문맥(1M) 과 기계에서 주워 온 이름. 평소엔 접혀 있다
  const moreList = moreModelsFor(vend)
  modelKeys.current = modelList.map((m) => m.v)
  const [moreOpen, setMoreOpen] = useState(false)
  useEffect(() => { if (pop !== 'model') setMoreOpen(false) }, [pop])
  // 🔴 여는 순간 한 번 더 물어본다 — 켜 둔 채 CLI 를 업데이트해도 목록이 따라온다 (2026-09-15 Dave)
  const modelBtn = <button className={`cbtn ${pop === 'model' ? 'on' : ''}`} onClick={() => { if (pop !== 'model') void refreshModels(); setPop(pop === 'model' ? '' : 'model') }} title="모델">{modelLabel(cfg.model, vend)}{phone ? <span className="chev">▾</span> : null}</button>
  const effortBtn = <button className={`cbtn ${pop === 'effort' ? 'on' : ''}`} onClick={() => setPop(pop === 'effort' ? '' : 'effort')} title="노력">{effortLabel(cfg.effort, vend)}{phone ? <span className="chev">▾</span> : null}</button>
  const ringBtn = <button className={`ring ${pct >= 80 ? 'hot' : ''}`} onClick={() => setPop(pop === 'ctx' ? '' : 'ctx')} title={ctx ? `컨텍스트 ${pct}%` : '컨텍스트'}><Ring pct={pct} size={phone ? 20 : 18} />{pct >= 80 && !phone ? <span style={{ fontSize: 12, marginLeft: 4 }}>압축</span> : null}</button>
  const plusBtn = <button className={phone ? 'plusb' : `cbtn cplus ${pop === 'plus' ? 'on' : ''}`} style={phone ? undefined : { padding: '3px 6px' }} title="첨부" onClick={() => setPop(pop === 'plus' ? '' : 'plus')} disabled={uploading}><Icon n="plus" size={phone ? 20 : 14} /></button>
  /**
   * 🔴 **입력줄 단추는 하나다 — 보내기(일하는 중이면 대기 +N)** (2026-10-19 Dave 스크린샷_101·059: *«예전처럼 하나로 통일해줘.
   *    스탑버튼은 (상태 줄) 옆에 보이면 충분해 · 항상 클로드 코드 디자인을 레퍼런스로 해»*). CL-1 의 [⏹][↑] 나란히와
   *    CL-2 의 «⚡ 멈추고 보내기» 칩·단축키 안내 줄을 뺐다. 멈추기는 진행 줄(`Live`)의 [■ 멈추기] 와 ⎋, 바로 보내기는 ⌥⏎ 와
   *    대기 줄의 «지금» 이 맡는다. ⛔ 입력줄에 ⏹ 를 다시 세우지 마라 — 같은 일을 하는 단추가 둘이 된다.
   */
  const idle = mode === 'off' || mode === 'stop'
  /**
   * 🔴 **보내기 단추는 초점을 뺏지 않는다** (2026-09-22 실측). 누르는 순간 입력칸에서 초점이 빠지면 키보드가 닫히고,
   *    그 바람에 입력칸이 제자리를 다시 잡느라 **mousedown 과 mouseup 사이에 단추가 움직여 click 이 아예 안 난다** —
   *    폰에서 보내기가 «눌리지도 않고 아무 일도 안 일어나는» 정체가 이것이었다(Z 의 하단 탭이 들어오며 드러났다).
   *    보낸 뒤에도 키보드가 남아 있는 것이 사람이 바라는 동작이기도 하다.
   * 🔴 **폰도 빈 입력칸에서는 흐린 보내기 단추다** (2026-11-13 Dave 카드 «뺀다»). 그 자리에 마이크 그림이 있었는데 단추가 아니라
   *    눌러도 아무 일도 없었다(음성 입력이 없다). ⛔ 기능이 없는 그림을 단추 자리에 세우지 않는다.
   */
  const sendBtn = <button className={`sendb ${idle ? 'off' : ''}`} onMouseDown={(e) => e.preventDefault()} onClick={send} disabled={idle || busy || uploading} title={mode === 'queue' ? `대기열에 넣기 (${sendKey})` : `보내기 (${sendKey})`}><Icon n="up" size={phone ? 16 : 12} />{mode === 'queue' ? <span className="bd">+{queue.length + 1}</span> : null}</button>
  /* TP-6 · 새로 복사한 글·그림(맥 앱) · 폰은 «붙이기» 단추(누르면 iOS 붙여넣기 말풍선) — 입력칸이 비었을 때만. CB · 자리는 상자 안 아랫줄(맥 + 옆 · 폰 보내기 쪽) */
  const clipEl = !drill ? <ClipGhost bar active={!text.trim() && !todoBusy && (!phone || cinFocus)} tap={phone} onText={(t) => { setText((x) => joinFill(x, t)); taRef.current?.focus() }} onImage={(f) => void upload([f])} /> : null
  const sendEl = sendBtn
  const popEl = pop === 'mode' ? (vendOf() === 'codex'
    ? <div className="cpop modepop modepop-cx"><div className="h">권한 · Codex</div><div className="hint pend">Codex 세션은 권한 모드 대신 <b>샌드박스</b>를 써요 — 지금 «{cxSandbox}». 설정 › Codex 에서 바꿔요(모든 Codex 세션에 같이 적용).</div></div>
    : <div className="cpop modepop"><div className="h">모드 · 이 세션</div>{MODES.map((m, i) => <button key={m.v} data-mode={m.v} className={`prow2 ${cfg.mode === m.v ? 'on' : ''}`} onClick={() => void applyCfg({ permissionMode: m.v })}><div className="t"><b>{m.t}</b><small>{m.d}</small></div>{cfg.mode === m.v ? <Icon n="check" size={13} /> : <span className="k">{i + 1}</span>}</button>)}<div className="hint"><span>1~5</span><span className="sp" /><span>새 세션은 설정의 기본값으로</span></div>
      {cur?.restartPending ? <div className="hint pend">{modePendTitle}</div> : null}
      {!cur?.restartPending && cur?.modeApplied === 'now' ? <div className="hint pend">지금 턴에 바로 적용됐어요.</div> : null}
      {modeFollows ? <div className="hint pend pend-follows">모드를 따로 고르지 않아 «새 세션 기본 권한» 대로 «{modeLabel(liveMode)}» 으로 돌아요. 여기서 고르면 그 모드로 고정돼요.</div> : null}</div>)
    /**
     * 🔴 **종류별 최신 하나씩만 보인다** (2026-09-14 Dave: «다른 모델은 안쓰고 최신 버전만 종류별로만
     *    선택하게 할꺼야»). 나머지(긴 문맥·기계에서 주워 온 이름)는 **「더 많은 모델」** 아래로.
     * ⛔ 첫 목록을 늘리지 마라 — 고를 것이 많아지면 «무엇이 다른지» 를 매번 생각하게 된다.
     */
    : pop === 'model' ? (phone
      /**
       * 🔴 **AL · 폰에서는 Claude 앱과 같은 「모델 선택」 시트** (2026-09-24 Dave 캡처 IMG_2115).
       *    종전에는 입력칸 위에 뜨는 작은 팝업이라 ① 화면 위로 잘리고 ② 줄이 좁아 설명을 못 읽었다.
       *    Claude 앱의 결 — **아래에서 올라오는 시트 · 가운데 제목 · 왼쪽 닫기 · 카드 안에 이름과 설명 · 고른 줄에 체크**.
       * ⚠ 「노력」을 같은 시트에 둔 것도 Claude 앱과 같다 — 모델을 고르러 왔다가 노력까지 정하고 나간다.
       * ⚠ 맨 아래 줄은 **왜 이 목록인가**를 말한다 — 목록은 호스트 CLI 가 아는 것이라, 판과 새로고침이 여기 있어야
       *    «Opus 5.5 가 왜 없지» 를 사람이 스스로 풀 수 있다(2026-09-24 에 실제로 막혔던 자리다).
       */
      ? <><div className="backdrop" onClick={() => setPop('')} /><div className="tsheet msheet">
        <div className="grip" />
        <div className="sh"><button className="x" onClick={() => setPop('')} aria-label="닫기"><Icon n="x" size={16} /></button><b>모델 선택</b></div>
        <div className="card">
          {modelList.map((m) => <button key={m.v} className={`mrow ${sameModel(cfg.model, m.v) ? 'on' : ''}`} onClick={() => void applyCfg({ model: m.v })}>
            <div className="t"><b>{m.t}</b>{m.d ? <small>{m.d}</small> : null}</div>
            {sameModel(cfg.model, m.v) ? <Icon n="check" size={16} color="var(--run)" /> : null}
          </button>)}
          {moreList.length && moreOpen ? moreList.map((m) => <button key={m.v} className={`mrow ${sameModel(cfg.model, m.v) ? 'on' : ''}`} onClick={() => void applyCfg({ model: m.v })}>
            <div className="t"><b>{m.t}</b></div>{sameModel(cfg.model, m.v) ? <Icon n="check" size={16} color="var(--run)" /> : null}
          </button>) : null}
        </div>
        {moreList.length && !moreOpen ? <div className="card"><button className="mrow" onClick={() => setMoreOpen(true)}><div className="t"><b>더 많은 모델</b><small>{moreList.length}개</small></div><Icon n="chev" size={13} color="var(--t3)" /></button></div> : null}
        <div className="card"><button className="mrow" onClick={() => setPop('effort')}><div className="t"><b>노력</b></div><span className="v">{effortLabel(cfg.effort, vend)}</span><Icon n="chev" size={13} color="var(--t3)" /></button></div>
        <div className="foot">
          <span className="tx">{cliVersionShort(cliV) ? `Claude CLI ${cliVersionShort(cliV)}` : '이 맥의 Claude CLI'} 가 아는 목록</span>
          <button className="lnk" disabled={mRef} onClick={async () => { setMRef(true); try { await hardRefreshModels() } finally { setMRef(false) } }}>{mRef ? '읽는 중…' : '새로고침'}</button>
        </div>
      </div></>
      : <div className="cpop r"><div className="h">모델 · 이 세션{vend === 'codex' ? ' · Codex' : ''}</div>
      {modelList.map((m, i) => <button key={m.v} className={`prow2 ${cfg.model === m.v ? 'on' : ''}`} onClick={() => void applyCfg({ model: m.v })}><div className="t"><b>{m.t}</b>{m.d ? <small>{m.d}</small> : null}</div>{cfg.model === m.v ? <Icon n="check" size={13} /> : <span className="k">{i + 1}</span>}</button>)}
      {moreList.length ? (moreOpen
        ? <>{moreList.map((m) => <button key={m.v} className={`prow2 ${cfg.model === m.v ? 'on' : ''}`} onClick={() => void applyCfg({ model: m.v })}><div className="t"><b>{m.t}</b>{m.d ? <small>{m.d}</small> : null}</div>{cfg.model === m.v ? <Icon n="check" size={13} /> : null}</button>)}</>
        : <button className="prow2 more" onClick={(e) => { e.stopPropagation(); setMoreOpen(true) }}><div className="t"><b>더 많은 모델</b></div><Icon n="chev" size={12} /></button>) : null}
      <div className="hint"><span>바꾸면 이 세션을 이어서 재시작해요 (세션 내용은 그대로)</span><span className="sp" /><button className="lnk" onClick={() => void hardRefreshModels()}>새로고침</button></div></div>)
    : pop === 'effort' ? <div className="cpop r"><div className="effort"><div className="top"><span style={{ color: 'var(--t3)', fontSize: 13 }}>노력</span><b>{effortLabel(cfg.effort, vend)}</b></div><div className="lbl"><span>더 빠르게</span><span>더 스마트하게</span></div><input type="range" min={0} max={effortList.length - 1} step={1} value={Math.max(0, effortList.findIndex((e) => e.v === cfg.effort))} onChange={(e) => { const v = effortList[Number(e.target.value)].v; if (v !== cfg.effort) void (async () => { if (cur) { try { await api(`/sessions/${cur.id}/settings`, { body: { effort: v } }) } catch (er) { say((er as Error).message) } } else setDraft((d) => ({ ...d, effort: v })) })() }} /><div className="steps">{effortList.map((e) => <span key={e.v}>{e.t}</span>)}</div></div><div className="hint"><span>다음 턴부터 적용 · 기본값은 설정에서</span></div></div>
    : pop === 'ctx' ? <div className="cpop r ctxpop"><div className={`big ${pct >= 80 ? 'hot' : ''}`}><Ring pct={pct} size={40} stroke={3} /><div><b>컨텍스트 {ctx ? `${pct}%` : '—'}</b><small>{ctx ? `${fmtK(ctx.used)} / ${fmtK(ctx.window)} 토큰 · 이 세션` : '첫 답이 오면 재요'}</small></div></div><hr /><button className="prow2" onClick={() => { setPop(''); void sendText('/compact') }}><div className="t"><b>/compact 압축</b><small>세션을 요약해 컨텍스트를 줄여요</small></div></button><div className="hint"><span>80% 를 넘으면 링이 주황</span></div></div>
    : pop === 'plus' ? <div className="cpop plus">
      {/* MA · 2026-12-10 Dave «모든 메뉴의 비효율성을 전체 점검» — «@ 로 이름 쳐서 넣기» 는 입력칸에 @ 를 치는 것과 같고, «열린 문서 첨부» 는 @ 목록 맨 위에 열린 문서가 먼저 나와 뺐다. 파일을 넣는 것이 위, 불러오고 만드는 것이 아래 */}
      {phone ? <button className="prow2" onClick={() => { setPop(''); camRef.current?.click() }}><span className="ic-cam" /><div className="t"><b>카메라로 찍기</b></div></button> : null}
      <button className="prow2" onClick={() => { setPop(''); fileRef.current?.click() }}><Icon n="up" size={14} color="var(--t3)" /><div className="t"><b>{phone ? '사진·파일 고르기' : '파일 올리기'}</b>{phone ? <small>사진 보관함 · 파일 앱</small> : null}</div>{phone ? null : <span className="k">⌘V 로도</span>}</button>
      <button className="prow2" onClick={() => { setPop(''); setPickOpen(true) }}><Icon n="folder" size={14} color="var(--t3)" /><div className="t"><b>{bot.orchestrator ? '볼트' : '이 폴더'}에서 고르기</b></div>{phone ? null : <span className="k">@</span>}</button>
      {bot.orchestrator ? null : <><hr />
        <button className="prow2" data-act="todo" onClick={() => { if (!s.todos[bot.id]) void loadTodo(bot.id).catch(() => {}); setPop('todo') }}><Icon n="task" size={14} color="var(--t3)" /><div className="t"><b>할 일 불러오기</b>{phone ? <small>고르면 프롬프트가 입력칸에</small> : null}</div>{phone ? null : <span className="k">#</span>}</button>
        <button className="prow2" onClick={() => { setPop(''); openRoutine() }}><Icon n="clock" size={14} color="var(--t3)" /><div className="t"><b>루틴으로 만들기</b><small>{routinePeek()}</small></div></button></>}
      <div className="hint"><span>{phone ? '사진 앱에서 복사한 이미지는 길게 눌러 붙여넣기' : '올리거나 붙여 넣은 파일은 첨부/ 에 저장'}</span></div></div>
    : slashQ !== null && slashList.length ? <div className="cpop">{(['skill', 'cli'] as const).map((grp) => { const l = slashList.filter((c) => (grp === 'skill' ? c.kind !== 'cli' : c.kind === 'cli')); return l.length ? <div key={grp}><div className="h">{grp === 'skill' ? '스킬 · 이 폴더' : '명령'}</div>{l.map((c) => { const i = slashList.indexOf(c); return <button key={c.name} className={`prow2 ${i === sel ? 'on' : ''}`} onMouseEnter={() => setSel(i)} onClick={() => pickSlash(c)}><div className="t"><b>/{c.name}</b>{c.desc ? <small>{c.desc}</small> : null}</div>{i === sel ? <span className="k">⏎</span> : c.scope !== 'cli' && c.scope !== 'folder' ? <span className="k">{c.scope}</span> : null}</button> })}</div> : null })}<div className="hint"><span>↑↓ 이동</span><span>Tab · ⏎ 선택</span><span>⎋ 닫기</span><span className="sp" /><span>{slashList.length}개</span></div></div>
    : atQ !== null && atList.length ? <div className="cpop"><div className="h">{docTabs.length ? '열린 문서 먼저 · ' : ''}이 폴더{atQ ? ` · «${atQ}»` : ''}</div>{atList.map((f, i) => { const name = f.rel.split('/').pop() ?? f.rel; const dir = f.rel.includes('/') ? f.rel.slice(0, f.rel.lastIndexOf('/')) + '/' : ''; return <button key={f.rel} className={`prow2 ${i === sel ? 'on' : ''}`} onMouseEnter={() => setSel(i)} onClick={() => pickAt(f)}><Icon n={f.dir ? 'folder' : 'doc'} size={14} color="var(--t3)" /><div className="t"><b>{name}</b><small>{f.dir ? `폴더째${dir ? ` · ${dir}` : ''}` : dir || (docTabs.includes(f.rel) ? '열림' : '')}</small></div>{i === sel ? <span className="k">⏎</span> : null}</button> })}<div className="hint"><span>↑↓ 이동</span><span>⏎ 넣기</span><span className="sp" /><span>이름 · 경로로 찾음</span></div></div>
    : (hashQ !== null && hashList.length) || pop === 'todo' ? <div className="cpop tpop"><div className="h">할 일 불러오기{hashQ ? ` · «${hashQ}»` : ''}</div>{(pop === 'todo' ? openTodos.slice(0, 30) : hashList).map((t, i) => <button key={`${t.line}:${t.title}`} className={`prow2 ${pop !== 'todo' && i === sel ? 'on' : ''}`} onMouseEnter={() => setSel(i)} onClick={() => { if (pop === 'todo') { setPop(''); void loadTodoIn(t) } else pickHash(t) }}><span className="tck">☐</span><div className="t"><b>{t.title}</b>{t.desc ? <small>{t.desc}</small> : null}</div>{t.due ? <span className="k">{t.due.slice(5)}</span> : pop !== 'todo' && i === sel ? <span className="k">⏎</span> : null}</button>)}{pop === 'todo' && !openTodos.length ? <div className="hint"><span>열린 할 일이 없어요</span></div> : <div className="hint"><span>{pop === 'todo' ? '고르면 칩과 프롬프트가 입력칸에 들어가요' : '↑↓ 이동 · ⏎ 불러오기'}</span><span className="sp" /><span>프롬프트가 없으면 Haiku 가 지어요</span></div>}</div>
    : null
  /**
   * 🔴 **놓을 자리는 입력창이 아니라 채팅 열 전체다** (2026-09-15 목업 확정). 종전에는 입력창 상자 안에만 놓을 수
   *    있었고, 대화 위에 놓으면 아무 일도 없었다(창 밖으로 떠나거나). 들어오는 순간 점선과 안내 카드가 뜬다.
   * ⚠ dragenter/leave 는 자식으로 옮길 때마다 짝으로 온다 — 세어서(`dragN`) 0 이 될 때만 걷는다. 안 세면 깜빡인다.
   */
  /**
   * 🔴 **AK · 입력창이 길어지면 팝업 머리가 화면 밖으로 넘어가 못 눌렀다** (2026-09-24 Dave: *«채팅창 공간이
   *    너무 길어지면 플러스 버튼이 잘려서 선택이 안 돼»*). 팝업은 입력창 **위에** 붙어 위로 자라는데 높이 상한이
   *    `60vh` 고정이라, 입력창이 화면 절반을 먹는 순간 위쪽 줄(카메라·사진)이 화면 위로 밀려났다.
   *    안에 스크롤이 있어도 **화면 밖으로 나간 부분은 손이 닿지 않는다** — 그래서 «잘려서 선택이 안 된다».
   * ⚠ 남은 공간은 CSS 만으로 못 센다(입력창 높이가 글자 수마다 변한다). 열린 뒤 **제 위치를 재서** 넘친 만큼만
   *    깎아 `--popmax` 로 내려 준다. 천장은 헤더 아래 8px — 헤더를 덮지 않는다.
   * ⚠ 팝업 자신을 ResizeObserver 로 보면 «깎는다 → 줄어든다 → 다시 잰다» 로 돈다. **입력창(foot)만** 본다.
   */
  useEffect(() => {
    const col = colRef.current, foot = footRef.current; if (!col || !foot) return
    const el = col.querySelector('.cpop') as HTMLElement | null
    if (!el) { col.style.removeProperty('--popmax'); return }
    const fit = () => {
      col.style.removeProperty('--popmax')
      const hdr = (col.querySelector('.sstrip') ?? col.querySelector('.chat-hdr')) as HTMLElement | null
      const ceil = (hdr ? hdr.getBoundingClientRect().bottom : col.getBoundingClientRect().top) + 8
      const over = ceil - el.getBoundingClientRect().top
      if (over > 0) col.style.setProperty('--popmax', `${Math.max(160, el.offsetHeight - over)}px`)
    }
    fit()
    const ro = new ResizeObserver(fit); ro.observe(foot)
    return () => { ro.disconnect(); col.style.removeProperty('--popmax') }
  }, [pop, slashQ, atQ, moreOpen])
  const dragKind = (dt: DataTransfer): '' | 'tree' | 'files' => (dt.types.includes('text/x-fb-rel') ? 'tree' : dt.types.includes('Files') ? 'files' : '')
  /** AP2 · 입력 상자 위로 끌면 놓일 글자 자리를 세운다. 대화 위(상자 밖)면 null — 마지막 커서 자리에 붙는다 */
  const aimAt = (e: React.DragEvent): Span | null => { if (!phone && (e.target as Element).closest?.('.composer')) return taRef.current?.aim(e.clientX, e.clientY) ?? null; taRef.current?.unaim(); return null }
  const dropHere = (e: React.DragEvent) => {
    dragN.current = 0; setDrop('')
    const at = aimAt(e); taRef.current?.unaim()
    const k = dragKind(e.dataTransfer); if (!k) return
    e.preventDefault()
    if (k === 'tree') {
      let rels: string[] = []
      try { rels = JSON.parse(e.dataTransfer.getData('text/x-fb-rels') || '[]') as string[] } catch { rels = [] }
      if (!rels.length) rels = [e.dataTransfer.getData('text/x-fb-rel')]
      const dir1 = e.dataTransfer.getData('text/x-fb-dir') === '1'
      // PO · 왼쪽 파일은 보던 폴더의 것이고 이 칸은 다른 봇일 수 있다 — 함께 온 절대경로로 이 봇 기준 경로를 다시 셈한다
      const abss = e.dataTransfer.getData('text/plain').split('\n').filter((v) => v.startsWith('/'))
      addAtts(rels.filter(Boolean).map((rel, i, l): Att => { const abs = abss.length === l.length ? abss[i] : `${bot.abs}/${rel}`; return { rel: botRelOf(bot.abs, s.root, abs) ?? rel, abs, dir: l.length === 1 ? dir1 : undefined } }), at)
      return
    }
    if (e.dataTransfer.files.length) void upload(Array.from(e.dataTransfer.files), at)
  }
  // H · 쓸기는 App(.cols) 이 맡는다(세 칸 띠). 드릴인 중의 👉 만 여기서 먼저 받아 드릴에서 나온다 — preventDefault 하면 서랍은 안 열린다
  useEffect(() => { const f = (e: Event) => { if ((e as CustomEvent).detail === 'back' && drillSub && mine()) { e.preventDefault(); setDrill(null) } }; window.addEventListener('fb:nav', f); return () => window.removeEventListener('fb:nav', f) }, [drillSub])
  /* 🔴 접어도 대화 칸은 **지우지 않는다** — 자리만 빼고 숨긴다(`.folded`). 종전에는 훅들 앞에서 먼저 돌아가 React #300 으로 화면이 통째로 사라졌다(2026-12-27 재현).
     띠로 갈아 끼우면 훅은 살아도 칸이 다시 만들어져 치던 글의 커서 · 읽던 자리 · 크기를 재던 것들이 끊긴다 */
  return <>{collapsed ? <div className="strip" data-chatstrip style={{ background: 'var(--bg)' }}><button className="ib" onClick={onUncollapse} title="세션 펼치기" aria-label="세션 펼치기"><Icon n="chat" size={14} /></button><div className="gap" /><FolderBot color={bot.color} size={17} mood={moodOf(state, !!cur?.hibernated)} mono />{running ? <span className="pulse" style={{ marginTop: 8 }} /> : null}</div> : null}<div aria-hidden={collapsed || undefined} className={`col chat ${collapsed ? 'folded' : ''} ${cell ? 'cell' : ''} ${bare && !drillSub && !present ? 'bare' : ''} ${strip && !drillSub && !present ? 'has-strip' : ''} ${(cell?.sub && !drillSub) || (retShown && !bot.orchestrator && !present) ? 'has-topchip' : ''}`} style={{ flex: 1 }} ref={colRef}
    onDragEnter={(e) => { const k = dragKind(e.dataTransfer); if (!k) return; e.preventDefault(); dragN.current++; setDrop(k); setDropN(e.dataTransfer.items?.length ?? 0) }}
    onDragOver={(e) => { const k = dragKind(e.dataTransfer); if (!k) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; aimAt(e) }}
    onDragLeave={() => { if (!dragN.current) return; dragN.current -= 1; if (!dragN.current) { setDrop(''); taRef.current?.unaim() } }}
    onDrop={dropHere}>
    {bare && !drillSub && !present ? null : <div className={`hdr chat-hdr ${phone ? '' : 'glass'}`}>
      {/* H-5 · 좁음 헤더 한 줄 — ☰(레일 서랍 · H 전까지는 봇 목록으로) · 표시 이름 · 작업 중 ●. ‹·폴더 아이콘은 없다(폴더는 독의 📄 · 쓸기) */}
      {present ? <><span className="ttl" title={bot.name}><Mid s={bot.displayName} /></span><span className="psn">{drillSub ? drillSub.name : cur?.name ?? '새 세션'}</span><span className="sp" /><button className={phone ? 'btn ghost sm' : 'btn sm'} data-present-end onClick={() => setPresent(false)} title={phone ? '보여 주기 끝내기' : '보여 주기 끝내기 (⌘⇧P)'}>{phone ? '끝내기' : '보여 주기 끝내기'}</button></>
        : cell && !drillSub ? cell.head
        : phone ? <><button className="rb glassb hb-menu" onClick={drillSub ? () => setDrill(null) : onPlan ?? onBack} title={drillSub ? '원래 세션으로' : backTo ? `${backTo.name} 화면으로` : onPlan ? '플래너로' : '봇 목록'} aria-label={drillSub ? '원래 세션으로' : backTo ? `${backTo.name} 화면으로` : onPlan ? '플래너로' : '봇 목록'}><Icon n={drillSub || onPlan ? 'back' : 'list'} size={20} /></button>{backTo && !drillSub ? <button className="pt-from" tabIndex={-1} aria-hidden onClick={onPlan}>{backTo.name}</button> : null}
        {/* 감싸는 span 은 헤더의 flex 아이템 — 폭이 내용에 의존하는데 알약이 그 100% − 118px 을 최대폭으로 삼아 스스로를 눌러 이름이 «2026-…» 로 잘렸다(2026-09-13 Dave). 알약 최대폭은 감싸는 칸의 100%, 칸이 남는 공간을 받는다 */}
        <span className="hname"><button className="hnb" aria-haspopup="dialog" onClick={() => setSessSheet(true)} title={cur?.name ?? '세션'}><span className="h2">{drillSub ? <b className="dn">{drillSub.name}</b> : <BotName b={bot} chip={false} />}<small className="hs">{chatHolder === 'other' ? <span className="dot hold" title="남을 기다리는 중" /> : running ? <span className="dot run" title="일하는 중" /> : state === 'awaiting_input' ? <span className="dot wait" /> : null}<span className="sn">{cur?.name ?? '새 세션'}</span><Icon n="chevd" size={9} /></small></span></button></span>
        <span className="sp" /><SyncDot />{drillSub ? null : orchMenu ? orchMenu(() => setPresent(true)) : <PhoneNewBtn bot={bot} sessions={sessions} sessionId={cur?.id} go={go} say={say} label="새 세션" />}</>
        : drillSub ? <><button className="ib" onClick={() => setDrill(null)} title="원래 세션으로"><Icon n="back" size={14} /></button><span style={{ color: 'var(--t3)' }}>/</span><span className="ttl">{drillSub.name}</span>{drillSub.status === 'run' ? <span className="spin run" /> : <Icon n={drillSub.status === 'error' ? 'x' : 'check'} size={11} color={drillSub.status === 'error' ? 'var(--err)' : 'var(--done)'} />}<span style={{ color: 'var(--t3)', fontSize: 12, whiteSpace: 'nowrap' }}>도구 {drillSub.tools}</span><span className="sp" /></>
          : <><FolderBot color={bot.color} size={16} mood={moodOf(state, !!cur?.hibernated, chatHolder)} mono /><span className="ttl" title={bot.name}><Mid s={bot.displayName} /></span><VendorMark vendor={cur?.vendor} size={12} />
            {/* AB · 헤더 한 줄 — 레일·대기 줄과 **같은 값**에서 나온다 */}
            {chatHolder === 'other' ? <span className="hstate"><i />{holdHeader(chatHolder, cur?.inflight, cur?.bg ?? 0)}</span> : null}
            <span className={`dot ${stateDot(state)}`} /><span className="sp" /><SyncDot />
            <div className="acts">{bot.orchestrator ? <DeskNewTopic bot={bot} sessions={sessions} sessionId={cur?.id} go={go} say={say} /> : null}{focusIdle && !cell ? <button className="btn sm" data-focus-new onClick={() => openFocusStart({ botId: bot.id })} title="포커스 모드 — 이 폴더에서 한 가지에 집중하기"><Icon n="play" size={12} />포커스</button> : null}<button className="btn sm" data-present-on onClick={() => setPresent(true)} title="보여 주기 (⌘⇧P) — 다른 폴더와 작업 흔적을 숨기고 지금 세션의 말과 답만 크게 보여요">보여 주기</button><button className={`ib ${docOn ? 'on' : ''}`} onClick={onDocToggle} title="문서 열 (⌘⇧D)"><Icon n="doc" size={14} />{!docOn && docBadge ? <span className="bd">{docBadge}</span> : null}</button></div></>}
    </div>}
    {/* ON · 오케스트레이터는 대화 하나 — 세션 줄 대신 «새 주제» 와 오른쪽 «작업» 목록(지난 주제도 거기). 폰은 «작업» 칩 */}
    {strip && !drillSub && !present ? <SessionStrip bot={bot} sessions={sessions} sessionId={cur?.id} go={go} say={say} /> : null}
    {cell?.sub && !drillSub ? <div className="cellsub">{cell.sub}</div> : null}
    {!bot.orchestrator && !present && !cell && !bare ? <ReturnChip botId={bot.id} go={go} /> : null}
    {sessSheet ? <SessionSheet bot={bot} sessions={sessions} sessionId={cur?.id} go={go} say={say} onClose={() => setSessSheet(false)} onPresent={drillSub ? undefined : () => { setSessSheet(false); setPresent(true) }} /> : null}
    {bgPop && cur ? <TaskPop at={bgPop} sid={cur.id} tasks={tasks} openIds={subIds} onOpen={(id) => { setBgPop(null); setDrill(id) }} onClose={() => setBgPop(null)} say={say} /> : null}
    {routineDraft ? <RoutineSheet bot={bot} draft={routineDraft} onClose={() => setRoutineDraft(null)} /> : null}
    {/* Q-2 (2026-09-19 Dave: «이전처럼 라운드 칩이 더 좋았다 · 바로 위 질문이 항상 상단 고정 · 더 올리면 그 이전 질문») — N-2 의 흐름 안 헤더(.qhdr)는 폐기. 폰·데스크톱 모두 유리 알약 하나, 탭하면 그 질문으로 */}
    {pinnedItem && !drill && !ghost ? <button className="pinq glassb" onClick={() => { const sc = scRef.current; const el = sc?.querySelector<HTMLElement>(`.umsg[data-id="${CSS.escape(pinnedItem.id)}"]`); if (!sc || !el) return; /* 알약 바로 아래에 질문이 오게 — 맨 위에 붙이면 알약(그 앞 질문)이 첫 줄을 가린다 */ sc.scrollTo({ top: sc.scrollTop + (el.getBoundingClientRect().top - sc.getBoundingClientRect().top) - (phone ? 56 : 48), behavior: 'smooth' }) }} title="이 질문으로">{splitAttach(peelDocRef(pinnedItem.text).text).body.trim() || pinnedItem.text}</button> : null}
    <div className="chat-scroll" ref={scRef} data-autoscroll="1">
      <div className="chat-body">
        {!cur && !drill && starter ? <div className="empty" style={{ flex: 1 }}><div>{starter.empty}</div></div> : !cur && !drill ? <div className="empty" style={{ flex: 1 }}><FolderBot color={bot.color} size={40} mood="idle" /><div><b>{bot.name}</b>{bot.orchestrator ? ' — 볼트 전체를 보는 봇이에요. "지금 뭐 돌고 있어?", "Inbox 정리해 줘", "X 폴더에서 시작해".' : ' 봇이에요. 이 폴더의 지침·기억·자료를 들고 일해요.'}</div></div> : null}
        {drillSub ? <div className="drill-p"><div className="meta" style={{ cursor: 'default' }}>무엇을 시켰나</div><div className="tx">{drillSub.prompt || drillSub.name}</div><hr style={{ border: 0, borderTop: '1px solid var(--line)', margin: '4px 0', width: '100%' }} /></div> : null}
        {/* CF ② A · 받는 중 0.15초(옛 대화가 흐려져 있었으면 0.4초)를 넘기면 회색 줄 · ④ A · 그 전에는 옛 대화를 흐리게(눌리지 않게) */}
        {phase === 'skel' && !drill ? <ChatSkel /> : null}
        <Ghost on={!!ghost && !drill}><GoCtx.Provider value={go}><SidCtx.Provider value={{ sid: ghost && !drill ? ghost.sid : cur?.id ?? '', botId: (ghost && !drill ? ghost.bot : bot).id }}>{orchPrev && !drill && !ghost ? <PrevTopicLine prev={orchPrev} onOpen={() => go(bot.id, orchPrev.id)} /> : null}{rows.map((r, ri) => { return <Fragment key={rowId(r)}>
          {/* CO · 이 세션을 열 때 정한 «여기부터 새 답» — 세션을 바꾸기 전까지 그 자리에 둔다 */}
          {ri === markRow ? <div className="newmark" role="separator"><span>여기부터 새 답</span></div> : null}
          {r.k === 'prior'
          ? <PriorTry items={r.items} files={r.files} bot={rowBot} onFile={(p) => onFile(p)} />
          : r.k === 'proc'
          ? <Proc r={r} phone={phone} line={(it) => procLine(it)} shots={r.seen.length ? <Shots paths={r.seen} at={{ botId: rowBot.id, botAbs: rowBot.abs, stamp: r.steps[0].t }} onOpen={(p) => onFile(p)} /> : null} />
          : <Item it={r.it} bot={rowBot} items={shown} onFile={(p) => onFile(p)} onReveal={onReveal} onDrill={(id) => setDrill(id)} state={state} say={say} isLastAssistant={r.it.id === lastAssistant} isLastUser={r.it.id === lastUser?.id} userRef={lastUserRef} onRetry={lastUser ? () => void sendText(lastUser.text) : undefined} />}</Fragment> })}</SidCtx.Provider></GoCtx.Provider></Ghost>
        {/* EA · 열어 보는 화면의 아래쪽 — 마지막 결과 전문 · «서브에이전트가 쓴 글 보기» */}
        {drillSub && cur ? <SubDetail sub={drillSub} sid={cur.id} botId={bot.id} onFile={(p) => onFile(p)} say={say} /> : null}
        {cur && !drill ? pending.map((p) => <PermCard key={p.requestId} p={p} sid={cur.id} keys={!phone && !touch} />) : null}
        {/* 🔴 CL-1 · 멈춘 자리 — Claude 웹처럼 «응답을 멈췄어요» 줄에서 바로 고치거나 다시 보낸다(멈춘 턴에는 답이 없어 ↶ 단추가 안 떴다) */}
        {cur?.stopped && !running && state !== 'awaiting_input' && !drill ? <div className="stopln" role="status"><Icon n="stop" size={10} /><span>응답을 멈췄어요</span>{lastUser ? <><button onClick={fixPrompt}>프롬프트 고치기</button><button onClick={() => void retryStopped()}>다시 시도</button></> : null}{stoppedFiles.length ? <div className="files sfiles"><span className="fl">멈추기 전에 고친 파일 — 되돌리지 않았어요</span>{stoppedFiles.map((p) => <span key={p} className="fpair"><FileChip abs={p} botAbs={bot.abs} botId={bot.id} onClick={() => onFile(p)} /><DiffBtn abs={p} onOpen={() => onFile(p)} /></span>)}</div> : null}</div> : null}
        {/* O · 본문과 상태 줄 사이는 8px 고정 — 남는 공간은 상태 줄 **뒤**로 보낸다(종전엔 스페이서가 앞에 있어 큰 빈 공간이 생겼다) */}
        {/* AB · 🔴 턴이 끝나도 `bg` 가 남아 있으면 대기 줄은 남는다 — 사라지는 순간이 「끝났나?」의 정체였다 */}
        {cur && (running || state === 'awaiting_input' || (cur.bg ?? 0) > 0 || taskRun > 0) ? <Live cur={cur} state={state} color={bot.color} onStop={running || state === 'awaiting_input' ? stopNow : undefined} hint={!touch && !pending.some((p) => !p.ask)   /* EC · 승인 카드가 걸린 동안의 ⎋ 는 카드 거부다 — 멈추기 단추에 «esc» 를 달지 않는다 */} bgN={taskRun} onOpenBg={openBg} onBgDown={() => { bgDown.current = bgPopOn.current }} onGrow={() => { if (atBottomRef.current) followBottom() }} /> : null}
        {/* AJ · CLI 가 낡았을 때만 뜬다 — 누르면 호스트에서 바로 올린다 */}
        {cliOld ? <div className="live cliold">
          <Icon n="warn" size={14} color="var(--wait)" />
          <span className="tx">{cliUpdateLine(cliNow, cliNeed)}</span>
          <span className="sp" />
          <button className="hact" disabled={cliBusy} onClick={async () => {
            setCliBusy(true)
            try {
              const r = await api<{ before: string | null; after: string | null; changed: boolean }>('/agents/claude/update', { method: 'POST', body: {} })
              await loadCli()
              say(r.changed ? `Claude CLI 를 ${r.after} 로 올렸어요 — 다시 보내 보세요` : `이미 최신이에요 (${r.after ?? r.before ?? '?'})`)
            } catch (e) { say(errText('못 올렸어요', e)) } finally { setCliBusy(false) }
          }}>{cliBusy ? '올리는 중…' : '지금 업데이트'}</button>
        </div> : null}
        {drill ? null : after}
        <div style={{ flex: 1 }} />
        <div ref={endRef} />
      </div>
    </div>
    <button className={`tobot rb glassb${showJump || (streaming && !atBottom) ? '' : ' off'}${streaming && !atBottom ? ' newc' : ''}`} onClick={() => { const el = scRef.current; if (el) { smoothUntilRef.current = performance.now() + 900; atBottomRef.current = true; setAtBottom(true); el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' }) } }} title="최근으로" tabIndex={showJump ? 0 : -1} aria-hidden={!showJump && !(streaming && !atBottom)}><Icon n="chevd" size={16} />{streaming && !atBottom ? <span className="nc">새 내용</span> : streaming ? <span className="dot run" /> : null}</button>
    <div className="chat-foot" ref={footRef}>
      {/* PT · 맡긴 말을 보냈으면 떠난 화면으로 돌아가는 길을 손 가까이에 둔다 */}
      {backTo?.gave && onPlan && !drillSub && items.length ? <button className="btn pl-ret" onClick={onPlan}><Icon n="back" size={16} />{backTo.name}{backTo.name === '계획' ? '으로' : '로'} 돌아가기</button> : null}
      {/* 🔴 **대기 메시지는 고칠 수 있어야 한다** (2026-09-14 Dave: «현재 대기 메시지 수정이 안돼»).
          아직 안 보낸 말이다 — 못 고치면 지우고 처음부터 다시 쓰는 수밖에 없었다.
          ⚠ 여기의 ⏎ 는 **고치기 끝**이다(보내기가 아니다) · ⎋ 는 되돌리기. ⛔ 빈 글로 두면 그 줄은 사라진다. */}
      {/* 🔴 **큐 편집은 크게** (2026-10-02 Dave: «현재 큐편집 화면이 너무 별로인데, 큐 편집화면도 키워줘»). 종전에는 한 줄로 잘린 글과
          12px 한 줄 입력칸이라 긴 말은 읽지도 고치지도 못했다. 이제 줄마다 카드 — 세 줄까지 보이고, 고칠 때는 커지는 글 상자.
          호스트 대기열(다른 봇이 보낸 말 · `cur.queue`)도 같은 목록에 «봇» 표시로 선다 — 고치고 빼는 길은 호스트로 간다. */}
      {(cur?.queue?.length ?? 0) + queue.length ? <div className="qlist">
        {/* CL-1 · 사람이 멈췄으면 대기 말은 붙잡혀 있다 — [이어 보내기] 를 눌러야 나간다 */}
        {cur?.held ? <div className="qhead held">대기 {(cur?.queue?.length ?? 0) + queue.length}개 · 멈춰 둠<span className="sp" /><button className="resume" onClick={() => { if (cur) void api(`/sessions/${cur.id}/resume`, { body: {} }).catch((e) => say(errText('못 이어 보냈어요', e))) }}>이어 보내기</button></div>
          : <div className="qhead">대기 {(cur?.queue?.length ?? 0) + queue.length}개 · 지금 일이 끝나면 차례로 보내요</div>}
        {(cur?.queue ?? []).map((q, i) => <QueueRow key={`h${i}${q.t}`} n={i + 1} text={q.text} who={q.fromName ?? '다른 봇'}
          onSave={(v) => { if (cur) void api(`/sessions/${cur.id}/queue`, { body: { i, text: v } }).catch((e) => say(errText('대기 말을 못 고쳤어요', e))) }}
          onDrop={() => { if (cur) void api(`/sessions/${cur.id}/queue`, { body: { i, text: '' } }).catch((e) => say(errText('대기 말을 못 뺐어요', e))) }}
          sendTip="다른 봇의 말은 도는 턴에 넣지 않아요 — 하던 단계를 멈추고 바로 보내요"
          onSend={() => { if (cur) void api(`/sessions/${cur.id}/queue-now`, { body: { i } }).catch((e) => say(errText('못 보냈어요', e))) }} />)}
        {queue.map((q, i) => <QueueRow key={i} n={(cur?.queue?.length ?? 0) + i + 1} text={peelDocRef(q).text} cite={peelDocRef(q).ref?.name}
          sendWhy={sendWhy} sendTip={sendTip}
          onSend={() => { if (sendWhy) say(sendWhy); else if (sendV.ok) void steerQueued(i); else void nowQueued(i) }}
          onSave={(v) => onQueue((l) => (v.trim() ? l.map((x, k) => (k === i ? withDocRef(v, peelDocRef(x).ref) : x)) : l.filter((_, k) => k !== i)))}
          onDrop={() => onQueue((l) => l.filter((_, k) => k !== i))} />)}
      </div> : null}
      {fixing ? <div className="fixrow">멈춘 요청을 고쳐 보내요 — 그 요청 직전으로 세션을 되감아 새로 보내요(파일은 그대로) · <button onClick={() => { setFixing(false); setText('') }}>취소 (⎋)</button></div> : null}
      {/* 🔴 **입력창의 링크도 아이콘을 갖는다** (2026-09-13 Dave). ⚠ `textarea` 안에는 그림을 못 넣는다 —
          글자만 담는 칸이다. 그래서 쓰는 중인 주소를 **입력칸 위 칩**으로 올린다: 같은 캐시, 같은 아이콘,
          그리고 «이 주소가 맞나» 를 보내기 전에 확인할 수 있다. */}
      {/* CC · 자동화 세션을 보고 있으면 — 여기에 쓴 말이 어디로 가는지 미리 말한다(2026-10-12 Dave) */}
      {cur && takeoverMode(cur) !== 'none' ? <div className="autonote">{autoKind(cur)} 세션이에요 — {takeoverMode(cur) === 'fork' ? '여기에 쓰면 이 세션을 이어받은 새 세션이 열려요' : '여기에 쓰면 이 세션을 내가 이어받아 자동 정리에서 빠져요'}</div> : null}
      {draftLinks.length ? <div className="files lchips">{draftLinks.map((u) => <LinkChip key={u} url={u} />)}</div> : null}
      <input ref={fileRef} type="file" multiple hidden onChange={(e) => void upload(Array.from(e.target.files ?? []))} />
      {/**
       * 🔴 **AK · 「사진에서 고르기」 줄을 없앴다** (2026-09-24 Dave: *«플러스 → 사진에서 고르기 를 눌렀을 때
       *    세 개의 메뉴가 뜨는 대신 바로 사진첩이 열렸으면 좋겠어 … 무조건 다 1depth 로»*).
       * ⚠ **그 세 줄짜리 시트는 우리 것이 아니라 iOS 것이다** — 웹앱이 `<input type=file>` 을 열면 사파리가
       *    «사진 보관함 / 사진 또는 비디오 찍기 / 파일 선택» 을 반드시 한 번 띄우고, 이걸 건너뛰는 속성은 없다
       *    (`accept="image/*"` 를 줘도 그대로 뜬다). 그러니 **우리가 없앨 수 있는 겹은 우리 줄뿐이다.**
       * ⇒ 사진과 파일이 어차피 같은 시트로 가므로 두 줄을 **한 줄로 합쳤다**(「사진·파일 고르기」).
       *    카메라는 `capture` 가 있어 진짜 1depth 라 그대로 남긴다.
       */}
      <input ref={camRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { void upload(Array.from(e.target.files ?? [])); e.target.value = '' }} />
      {phone ? <div className="cchips">{modeBtn}{modelBtn}{effortBtn}</div> : null}
      <div inert={filling} className={`composer glassb ${text.includes('\n') || text.length > (phone ? 24 : 40) ? 'multi' : ''} ${phone ? 'ph' : ''} ${drop ? 'dropping' : ''}`}
        onPaste={(e) => { const fromItems = Array.from(e.clipboardData.items).filter((i) => i.type.startsWith('image/')).map((i) => i.getAsFile()).filter((f): f is File => !!f); const imgs = fromItems.length ? fromItems : Array.from(e.clipboardData.files ?? []).filter((f) => f.type.startsWith('image/'));   /* N-4 · 폰 클립보드는 files 로 온다 */ if (imgs.length) { e.preventDefault(); void upload(imgs.map((f) => { const n = pasteName(f.name, f.type); return n === f.name ? f : new File([f], n, { type: f.type }) })) } }}>
        {popEl}
        {/* 폴더 개요 한 장의 [이 부분 묻기] — 붙은 덩이. 보내면 이 덩이의 줄이 내 말 아래 인용으로 간다(`core/overviewPage.withAskRef`) */}
        {oref ? <div className="oref" role="status"><Icon n="chev" size={9} /><b>{oref.title}</b><span>{oref.lines[0] ?? '비어 있는 덩이'}</span><button className="x" aria-label="붙인 덩이 떼기" title="떼기" onClick={() => onOref(null)}><Icon n="x" size={11} /></button></div> : null}
        {citeOn && !todoBusy && !filling ? <CiteChip at={citeAt} hold={hold} onUnhold={() => setHold(null)} /> : null}
        {todoBusy || filling ? <div className="tload" role="status"><span className="tck">☐</span><b>{todoBusy || cur?.name}</b><span>✨ 프롬프트 만드는 중…</span></div> : null}
        {/* AP2 · 붙인 그림은 위에 썸네일로, 글 속에는 같은 번호의 칩으로(2027-01-01 Dave · Orca 입력칸 참고). 끄는 동안에는 놓을 칸이 점선으로 선다 */}
        {!phone && (drop || nos.size) ? <div className="athumbs">{attach.filter((a) => nos.has(a.rel)).map((a) => { const c = chipsByName[attName(a)]; return <span key={a.thumb ?? a.rel} className={`ath ${a.uploading ? 'up' : ''}`}><button className="pv" ref={c?.preview && !a.uploading ? hoverRef(c.preview) : undefined} onClick={() => { if (!a.uploading) onFile(a.rel) }} aria-label={`이미지 #${nos.get(a.rel)} 열기 — ${attName(a)}`}>{c?.thumb ? <img src={c.thumb} alt="" draggable={false} /> : <Icon n="pic" size={18} />}{a.uploading ? <span className="ring"><Ring pct={a.pct ?? 0} size={20} stroke={2} /></span> : null}<span className="no">#{nos.get(a.rel)}</span></button><button className="x" onMouseDown={(e) => e.preventDefault()} onClick={() => dropAtt(a)} title="빼기" aria-label={`이미지 #${nos.get(a.rel)} 빼기`}><Icon n="x" size={10} /></button></span> })}
          {drop ? <div className="adrop" role="status"><span className="tile"><Icon n="pic" size={20} /></span><span className="tx"><b>{drop === 'files' && dropN > 1 ? `파일 ${dropN}개를 글 속 원하는 자리에 놓으세요` : '글 속 원하는 자리에 놓으세요'}</b>{drop === 'files' ? <small>볼트 밖의 파일은 <span className="mono">첨부/</span> 에 복사해요</small> : null}</span></div> : null}</div> : null}
        {phone && attach.length ? <div className="achips">{attach.map((a) => <span key={a.rel} className={`achip ${a.uploading ? 'up' : ''}`} title={a.abs || a.name}>{a.thumb ? <img src={a.thumb} alt="" /> : <span className="ai"><Icon n={a.dir ? 'folder' : 'doc'} size={14} /></span>}{a.uploading ? <span className="ring"><Ring pct={a.pct ?? 0} size={16} stroke={2} /></span> : null}{nos.has(a.rel) ? <span className="no">#{nos.get(a.rel)}</span> : null}<span className="nm">{attName(a)}</span><button className="x" onClick={() => dropAtt(a)} title="빼기"><Icon n="x" size={11} /></button></span>)}</div> : null}
        {/* Q-1 (2026-09-19 Dave: «+ 하나만 있는 UX가 더 좋아 · 2스텝 안에 카메라/이미지첨부») — 📷 단추는 뺐다. 카메라·사진은 + 메뉴 첫 두 줄 */}
        {phone ? <div className="cleft">{plusBtn}</div> : null}
        <div className={phone ? 'ctext' : 'crow'}>
          <InlineInput ref={taRef} placeholder={oref && !drill ? '이 부분에 대해 묻기…' : drill ? '원래 세션으로 보내요 — 이 안에는 직접 말을 걸 수 없어요' : cur && takeoverMode(cur) === 'fork' ? '여기 쓰면 새 세션으로 이어서 열려요' : running ? (touch ? '보내면 대기열에 들어가요' : `보내면 대기열에 들어가요 (${sendKey})`) : state === 'awaiting_input' ? '답을 기다리는 중 — 보내면 대기열에' : starter || (cur?.task && bare) ? '이 일에 대해 말하기' : cell || (phone && bot.orchestrator) ? `${bot.orchestrator ? '관리자' : `${bot.displayName || bot.name} 봇`}에게 말하기` : enterSends ? '메시지…  ⏎ 보내기 · ⇧⏎ 줄 바꿈 · / 스킬 · @ 파일' : '메시지…  / 스킬 · @ 파일'} value={text} chips={chipsByName} onChange={(t, c) => { setText(t); setCaret(c) }} onCaret={setCaret} onKeyDown={onKey} onFocus={() => { if (phone) { stickBottom(); setCinFocus(true) } }} onBlur={() => { if (phone) setTimeout(() => { if (document.activeElement !== taRef.current?.el()) setCinFocus(false) }, 250) }} onChipClick={(name) => { const a = attach.find((x) => attName(x) === name); if (a && !a.uploading && !a.dir) onFile(a.rel) }} onAdopt={adoptChips} />
        </div>
        {phone ? <div className={`cright ${uploading ? 'dis' : ''}`}>{clipEl}{ringBtn}{sendEl}</div> : null}
        {!phone ? <div className="cbar">{modeBtn}{plusBtn}{clipEl}{attach.length ? <span className="acount">첨부 {attach.length}개 · 봇이 읽어서 참고</span> : null}<span className="sp" />{modelBtn}{effortBtn}{ringBtn}{sendEl}</div> : null}
      </div>
      {!phone ? <div className="cfoot"><span className={`dot ${cur?.alive || running ? 'done' : 'none'}`} style={{ width: 5, height: 5 }} /><span>{cur?.hibernated && !running ? `${s.hostName} · 절전 (첫 답이 몇 초 늦어요)` : s.hostName}</span>{cur?.restartPending ? <span>· 턴이 끝나면 새 설정으로 재시작</span> : cur?.modeApplied === 'now' ? <span>· 권한 모드 바로 적용됨</span> : null}<span className="sp" />{uploading ? <span>올리는 중…</span> : null}</div> : null}
    </div>
    {pickOpen ? <FilePickModal bot={bot} onClose={() => setPickOpen(false)} onPick={(rel) => { addAtt({ rel, abs: `${bot.abs}/${rel}` }); setPickOpen(false) }} /> : null}
    {/* EA · 폰의 «뒤에서 도는 일» 바닥 시트 — 진행 줄의 단추가 연다. [열기] 는 시트를 닫고 그 서브에이전트를 열어 본다 */}
    {bgSheet && cur ? <TaskSheet sid={cur.id} tasks={tasks} openIds={subIds} onOpen={(id) => setDrill(id)} onClose={() => setBgSheet(false)} say={say} /> : null}
  </div></>
}

function Ring({ pct, size = 18, stroke = 2 }: { pct: number; size?: number; stroke?: number }) {
  const r = (size - stroke) / 2; const c = 2 * Math.PI * r
  return <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ flex: 'none' }}><circle cx={size / 2} cy={size / 2} r={r} stroke="var(--line2)" strokeWidth={stroke} fill="none" /><circle cx={size / 2} cy={size / 2} r={r} stroke="currentColor" strokeWidth={stroke} fill="none" strokeDasharray={`${(c * Math.max(0, pct)) / 100} ${c}`} strokeLinecap="round" /></svg>
}

/** 입력창 위 링크 칩 — 아이콘이 도착하면 갈아 끼운다 */
function LinkChip({ url }: { url: string }) {
  const [ic, setIc] = useState<string | null | undefined>(() => faviconNow(url))
  useEffect(() => onFavicon(url, setIc), [url])
  let host = url
  try { host = new URL(url).host } catch { /* 그대로 */ }
  // 오버하면 제목·설명·썸네일 카드 — 보내기 전에 «이 주소가 맞나» 를 눈으로 확인한다
  return <span className="chip lchip" title={url} ref={hoverRef({ kind: 'link', url })}><img className="fvic" alt="" width={13} height={13} src={ic || GLOBE} /><span>{host}</span></span>
}

/**
 * 진행 줄 — 🔴 **폴더봇 · 시간 · 짧은 행동**, 그리고 오른쪽 끝에 중단 (2026-09-13 Dave 확정).
 *  ⚠ **시간이 먼저다** — 기다리는 사람이 제일 먼저 보는 값이라 오른쪽 끝이 아니라 왼쪽에 둔다.
 *  ⛔ 도구 이름·파일 이름을 여기 쓰지 않는다. 무엇을 하는지는 **바로 위 접힌 줄**이 말하고,
 *     그 줄이 도는 동안 물결친다(`core/work.ts` 머리말).
 *  ⛔ 맥박 점(·)은 뺐다 — 마스코트가 이미 같은 말을 한다.
 */
/**
 * 대기 줄 하나 — 눌러서 고친다 (2026-09-14 Dave: *«현재 대기 메시지 수정이 안돼»*).
 *
 * 🔴 **아직 안 보낸 말이다.** 못 고치면 지우고 처음부터 다시 쓰는 수밖에 없었다 — 긴 지시문일수록
 *    아프다. 그래서 줄을 그대로 입력칸으로 바꾼다(자리·높이가 안 변해 목록이 안 출렁인다).
 * ⚠ **여기의 ⏎ 는 «고치기 끝»** 이다 — 보내기가 아니다(보내기 계약은 입력칸에 있다).
 * ⚠ ⎋ 는 되돌리기. ⛔ 빈 글로 두고 나가면 그 줄은 **사라진다** — 「지우기」를 따로 찾지 않게.
 */
/**
 * 대기 말 한 줄 — 카드 (2026-10-02 Dave: «큐 편집화면도 키워줘»).
 * 보기: 세 줄까지 · 누르면 고치기. 고치기: 글에 맞춰 커지는 글 상자(최대 화면 40%) — ⏎ 는 줄바꿈, **⌘⏎ 저장 · ⎋ 취소**.
 * ⛔ 빈 글로 저장하면 그 줄은 빠진다. ⚠ 밖을 눌러도(blur) 저장한다 — 고친 말을 잃지 않게.
 */
function QueueRow({ n, text, who, cite, onSave, onDrop, onSend, sendWhy, sendTip }: { n: number; text: string; who?: string; /** VD · 함께 갈 문서 */ cite?: string; onSave: (v: string) => void; onDrop: () => void; /** EF · [지금 보내기] — 끼워 넣을 수 있으면 끼워 넣고, 아니면 바로(필요하면 멈추고) 보낸다 */ onSend?: () => void; /** 지금 보낼 수 없는 까닭(카드가 걸림) — 있으면 단추가 흐려지고, 누르면 이 말을 한다(폰에는 올리기가 없다) */ sendWhy?: string; /** 누르면 무엇이 되는지 — title */ sendTip?: string }) {
  const [edit, setEdit] = useState(false)
  const [v, setV] = useState(text)
  const ta = useRef<HTMLTextAreaElement>(null)
  useEffect(() => { if (!edit) setV(text) }, [text, edit])
  const fit = () => { const el = ta.current; if (!el) return; el.style.height = 'auto'; el.style.height = `${Math.min(el.scrollHeight + 2, Math.round(window.innerHeight * 0.4))}px` }
  useEffect(() => { if (edit) { fit(); const el = ta.current; el?.setSelectionRange(el.value.length, el.value.length) } }, [edit])
  const save = () => { setEdit(false); if (v !== text) onSave(v) }
  const cancel = () => { setV(text); setEdit(false) }
  return <div className={`queue${edit ? ' editing' : ''}`}>
    <div className="qh">
      <span className="qn">대기 {n}</span>{who ? <span className="qwho">{who}</span> : null}{cite ? <span className="qwho">{cite} 와 함께</span> : null}
      <span style={{ flex: 1 }} />
      {/* EF · [지금 보내기] 하나 + 그림만 있는 [✎][✕] (2026-11-17 Dave: «고치기와 빼기는 한글 단어 없이 이모지로만»).
          EC(11/11)의 [끼워 넣기] [멈추고 보내기] 둘을 합쳤다 — 어느 길로 갈지는 부모가 정한다(위 `sendV`).
          그림만 남은 두 단추는 title · aria-label 로 이름을 갖는다(올리면 보이고, 화면 읽기도 읽는다).
          ⚠ 지금 보낼 수 없을 때도 단추는 선다(흐리게) — 사라지면 «왜 없지» 가 되고, 폰에서는 눌러야 까닭을 들을 수 있다
          🔴 이 단추들은 **초점을 뺏지 않는다**(보내기 단추와 같은 까닭 · 2026-09-22 실측) — 폰에서 입력칸에 초점을 둔 채 누르면 초점이 빠지며 키보드가 닫히고,
             그 바람에 줄이 움직여 **click 이 아예 안 난다**(EC 스모크 P1 이 처음에 여기서 빨갰다 — 눌러도 아무 일도 없었다) */}
      <span className="qacts">
        {edit || !onSend ? null : <button className={`qb send${sendWhy ? ' off' : ''}`} aria-disabled={!!sendWhy} title={sendWhy ?? sendTip ?? '지금 바로 보내요'} onMouseDown={(e) => e.preventDefault()} onClick={onSend}><span>지금 보내기</span></button>}
        {edit ? null : <button className="qb ic" title="고치기" aria-label="고치기" onClick={() => setEdit(true)}><Icon n="edit" size={13} /></button>}
        <button className="qb ic drop" title="대기열에서 빼기" aria-label="빼기" onMouseDown={(e) => e.preventDefault()} onClick={onDrop}><Icon n="x" size={13} /></button>
      </span>
    </div>
    {edit
      ? <>
          <textarea ref={ta} className="qin" autoFocus value={v} rows={3} onChange={(e) => { setV(e.target.value); fit() }}
            onBlur={(e) => { if (!(e.relatedTarget as HTMLElement | null)?.closest('.queue.editing')) save() }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); save() }
              if (e.key === 'Escape') { e.preventDefault(); cancel() }
            }} />
          <div className="qbtns"><span className="qhint">⌘⏎ 저장 · ⎋ 취소 · 비우면 빠져요</span><span style={{ flex: 1 }} />
            <button className="btn ghost" onMouseDown={(e) => e.preventDefault()} onClick={cancel}>취소</button>
            <button className="btn primary" onMouseDown={(e) => e.preventDefault()} onClick={save}>저장</button></div>
        </>
      : <button className="tx" title="눌러서 고치기" onClick={() => setEdit(true)}>{text}</button>}
  </div>
}

/**
 * AB · **대기 줄** (2026-09-23 Dave 「B안」) — 마지막 말 **뒤**에 붙는 한 줄. 말풍선이 아니고 복사·되돌리기가 없어
 * **«아직 안 끝났다» 가 생김새로** 보인다. 누가 · 무엇을 · **얼마나 됐나** 를 적는다.
 * 🔴 **턴이 끝나도 남이 일하면 남아 있는다**(`bg`) — 종전에는 그 순간 이 줄이 통째로 사라져 「끝났나?」가 됐다.
 * 🔴 **2분이 넘으면 화면이 먼저 «가도 된다» 고 말한다** — 기다림에서 가장 필요한 한 마디다.
 */
function Live({ cur, state, color, onOpenBg, onBgDown, onStop, hint, bgN = 0, onGrow }: { cur: SessionInfo; state: string; color: string; onOpenBg?: () => void; onBgDown?: () => void; onStop?: () => void; hint?: boolean; /** EA · 지금 도는 맡긴 일 수 — 0 보다 크면 «뒤에서 도는 일 N» 단추가 선다 */ bgN?: number; /** EA · 이 줄이 키가 컸다(좁은 폭에서 단추가 다음 줄로 내려감) — 대화가 맨 아래를 따라가게 */ onGrow?: () => void }) {
  /**
   * EA · 단추가 하나 늘어, 좁은 폭에서는 이 줄이 두세 줄로 접힌다(`.live:has(.bgo)`). 줄이 커지는 순간 아래쪽이 입력칸 뒤로 숨으므로
   * (폰 실측 · 2분 넘은 대기 줄) 키가 커지면 부모에게 알려 맨 아래를 따라가게 한다. 작아질 때는 알리지 않는다.
   */
  const rootRef = useRef<HTMLDivElement>(null); const growRef = useRef(onGrow); growRef.current = onGrow
  /**
   * 🔴 **멈추기는 진행 줄 바로 옆** (2026-10-19 Dave · CleanShot 01:00:16 — *«스탑버튼은 이거 옆에 보이면 충분해»*).
   *    Claude Code 의 «esc to interrupt» 처럼 무엇이 돌고 있는지 읽는 그 자리에서 멈춘다. 2026-09-14 의 «중단은 입력줄 하나» 를 뒤집었다 —
   *    이제 입력줄에는 ⏹ 가 없다(단추 하나 · 보내기). 오른쪽 끝이 아니라 글 바로 뒤라 눈을 옮기지 않는다.
   */
  const stopEl = onStop ? <button className="stop" onMouseDown={(e) => e.preventDefault()} onClick={onStop} title="멈추기 (⎋)" aria-label="멈추기"><Icon n="stop" size={8} /><span className="w">멈추기</span>{hint ? <span className="k">esc</span> : null}</button> : null
  /**
   * 🔴 **EA · «뒤에서 도는 일 N»** (2026-11-11) — 종전의 [그 봇 보기] 는 넘겨받는 쪽이 없어 한 번도 안 떴다(`onOpenBg` 를 아무도 안 줬다).
   *    이제 맡긴 일이 도는 동안에는 어느 상태의 진행 줄에도 이 단추가 서고, 누르면 목록이 열린다(폰은 바닥 시트 · 그 밖은 오른쪽 패널).
   * ⚠ 클래스는 `.hact` 가 아니라 `.bgo` 다 — 대기 줄의 [알림 켜기] 와 헷갈리지 않게(스모크가 `.hact` 의 글을 읽는다).
   */
  const bgEl = bgN > 0 && onOpenBg ? <button className="bgo" onMouseDown={(e) => { e.preventDefault(); onBgDown?.() }} onClick={onOpenBg} title="뒤에서 도는 일 보기 · 하나씩 멈추기" aria-label={`뒤에서 도는 일 ${bgN}개 보기`}><Icon n="sub" size={11} /><span className="w">뒤에서 도는 일</span><span className="sh">뒤에서</span><b>{bgN}</b></button> : null
  const [, tick] = useState(0)
  const from = cur.turnStartedAt ?? cur.inflight?.since ?? cur.lastActivity ?? Date.now()
  const holder = holderOf(state as SessionState, cur.inflight, Date.now(), cur.bg ?? 0)
  // 1초마다 다시 그린다 — 경과와 «30초 · 2분» 단계가 시간으로 바뀐다
  useEffect(() => { if (holder === 'none') return; const t = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(t) }, [holder])
  useEffect(() => {
    const el = rootRef.current; if (!el || typeof ResizeObserver === 'undefined') return
    let h = el.offsetHeight
    const ro = new ResizeObserver(() => { const n = el.offsetHeight; if (n > h + 1) growRef.current?.(); h = n })
    ro.observe(el); return () => ro.disconnect()
  }, [holder, bgN > 0])
  // EA · 턴은 끝났고 기다릴 에이전트도 없는데 뒤에서 도는 것(셸)이 남았다 — 조용한 한 줄로 들어갈 문만 둔다(기다리라는 말이 아니다)
  if (holder === 'none') return bgEl ? <div className="live bgline" ref={rootRef}><span className="tx">뒤에서 도는 일이 있어요</span>{bgEl}<span className="sp" /></div> : null
  if (holder === 'you') return <div className="live" ref={rootRef}><span className="glow" /><span className="tx">내 답 기다림 — 위 요청에 답해 주세요</span><span className="el"><Elapsed from={cur.turnStartedAt} /></span>{stopEl}{bgEl}</div>
  const ms = Math.max(0, Date.now() - from)
  const a = cur.activity ?? ''
  if (holder === 'me') return <div className="live run work" ref={rootRef}>
    <FolderBot color={color} size={22} mood="work" work={workMood(a)} mono />
    <span className="el mono"><Elapsed from={cur.turnStartedAt} /></span>
    <span className="sl">·</span>
    <span className="tx">{workLabel(a)}</span>
    {stopEl}
    <span className="sp" />
    {bgEl}
  </div>
  const L = holdLine(holder, cur.inflight, ms, cur.bg ?? 0)
  return <div className="live hold" ref={rootRef}>
    <FolderBot color={color} size={22} mood="hold" mono />
    <span className="bounce"><i /><i /><i /></span>
    <span className="tx">{L.text}</span>
    {L.elapsed ? <span className="el mono">{L.elapsed}</span> : null}
    {stopEl}
    <span className="sp" />
    {bgEl}
    {/* 「알림 켜기」 — 끝났을 때 폰으로 알리도록 설정의 알림 칸을 연다(자리를 떠도 되게 하는 것이 이 단추의 일이다) */}
    {L.action === 'notify' ? <button className="hact" onClick={() => window.dispatchEvent(new CustomEvent('fb:settings', { detail: 'notify' }))}>{L.actionLabel}</button> : null}
  </div>
}

/**
 * 파일 칩 (B안, 2026-09-15 Dave 선택) — **이름이 본체, 폴더는 뒤의 작은 표식**, 전체 경로는 올렸을 때 툴팁.
 * 손댄 파일(답 아래) · 첨부(입력창 위) · 내 말풍선 아래가 **같은 칩**이다 — 세 자리가 다르게 생기면 «같은 파일인가» 를
 * 사람이 대조해야 한다. 조각 나누기는 core/chipName 이 한다(유닛테스트).
 */
function FileChip({ abs, dir, label, botAbs, botId, rel, onClick, tail, busy }: { abs: string; /** AP2 · 이름 대신 «이미지 #1» — 아래 미리보기의 번호와 같다 */ label?: string; dir?: boolean; botAbs: string; botId?: string; rel?: string; onClick?: () => void; tail?: ReactNode; busy?: boolean }) {
  const p = chipParts(abs, botAbs, !!dir)
  const r = rel ?? (abs.startsWith(botAbs + '/') ? abs.slice(botAbs.length + 1) : undefined)
  const present = usePresent()   // 보여 주는 동안은 이름만 — 폴더 경로 · 전체 경로 말풍선 · 미리 보기를 띄우지 않는다
  return <button type="button" className={`chip fchip ${dir ? 'dir' : ''} ${busy ? 'busy' : ''}`} data-tip={busy || present ? undefined : abs} onClick={onClick} ref={!dir && !busy && !present && r && botId ? hoverRef({ kind: 'file', botId, rel: r }) : undefined}>
    {busy ? <span className="spin" /> : <Icon n={dir ? 'folder' : 'doc'} size={11} color="var(--t3)" />}<span className="nm">{label ?? p.name}</span>{p.folder && !present && !label ? <span className="fb">{p.folder}</span> : null}{tail}
  </button>
}
/**
 * 🔴 **CL-1 B · 이전 시도** — 고쳐 다시(되감기)로 대화에서 빠진 멈춘 턴. 접어 두고, 그 턴이 고친 파일은 접어도 칩으로 보인다
 *    (파일은 되돌리지 않는다 — ⇄ 로 무엇이 바뀌었는지 본다 · 기획안 §5).
 */
function PriorTry({ items, files, bot, onFile }: { items: ChatItem[]; files: string[]; bot: Bot; onFile: (p: string) => void }) {
  const [open, setOpen] = useState(false)
  const first = items.find((x) => x.kind === 'user') as Extract<ChatItem, { kind: 'user' }> | undefined
  const said = items.filter((x): x is Extract<ChatItem, { kind: 'user' | 'assistant' }> => x.kind === 'user' || x.kind === 'assistant')
  const tools = items.filter((x) => x.kind === 'tool').length
  return <div className="prior" role="group" aria-label="이전 시도">
    <button type="button" className="ph" onClick={() => setOpen(!open)} aria-expanded={open}><Icon n={open ? 'chevd' : 'chev'} size={9} /><span className="lb">이전 시도</span><span className="q">«{(first?.text ?? '').split('\n')[0].slice(0, 60)}»</span><span className="why">멈춘 요청 · 세션에서 뺐어요{tools ? ` · 도구 ${tools}번` : ''}</span></button>
    {files.length ? <div className="files"><span className="fl">이때 고친 파일 — 되돌리지 않았어요</span>{files.map((p) => <span key={p} className="fpair"><FileChip abs={p} botAbs={bot.abs} botId={bot.id} onClick={() => onFile(p)} /><DiffBtn abs={p} onOpen={() => onFile(p)} /></span>)}</div> : null}
    {open ? <div className="pb">{said.map((x) => <div key={x.id} className={x.kind === 'user' ? 'pu' : 'pa'}>{x.kind === 'user' ? peelDocRef(x.text).text : x.text}</div>)}</div> : null}
  </div>
}
/** CO · 이 앱을 켠 뒤 «여기부터 새 답» 자리를 이미 정한 세션 — 그때의 마지막 답 시각과 표시 자리 */
const ANCHORED = new Map<string, { at: number; id: string | null }>()
/** 어느 세션의 줄인가 — 「전후 diff」 가 «전» 을 찾을 때 쓴다. 줄마다 prop 으로 내리면 ToolLine·Item 셋을 다 바꿔야 한다 */
const SidCtx = createContext<{ sid: string; botId: string }>({ sid: '', botId: '' })
/** EA · 서브에이전트 카드의 [멈추기] — 그 작업 하나만 멈춘다. 답이 올 때까지 다시 못 누른다 */
function SubStop({ sid, taskId, name, say }: { sid: string; taskId: string; name: string; say: Say }) {
  const [busy, setBusy] = useState(false)
  return <button className="sstop" disabled={busy} title="이 작업 하나만 멈춰요" aria-label="이 작업 멈추기" onClick={async () => { setBusy(true); await stopOneTask(sid, taskId, say, name); setBusy(false) }}><Icon n="stop" size={8} /><span className="w">{busy ? '멈추는 중' : '멈추기'}</span></button>
}
function DiffBtn({ abs, onOpen }: { abs: string; onOpen: () => void }) {
  const { sid, botId } = useContext(SidCtx)
  return <button type="button" className="dchip" title="전후 비교" onClick={() => showDiff({ botId, sid, abs, onOpen })}><Icon n="diff" size={11} /></button>
}
function Item({ it, bot, items, onFile, onReveal, onDrill, state, say, isLastAssistant, isLastUser, userRef, onRetry }: { it: ChatItem; bot: Bot; items: ChatItem[]; onFile: (p: string) => void; onReveal: (rel: string) => void; onDrill: (id: string) => void; state: string; say: Say; isLastAssistant: boolean; isLastUser: boolean; userRef: React.MutableRefObject<HTMLDivElement | null>; onRetry?: () => void }) {
  const [open, setOpen] = useState(false)
  const { sid } = useContext(SidCtx)
  switch (it.kind) {
    case 'user': {
      /**
       * 🔴 **내가 붙인 첨부는 글자가 아니라 칩이다** (2026-09-15 Dave: «채팅 안의 폴더 및 파일 칩도 구현이 안되어
       *    있어»). 봇에게는 «첨부 파일 (읽어서 참고해): - /abs/…» 가 글자로 가지만, 사람에게 그 꼬리를 그대로
       *    보여 주면 지시문 아래 경로 목록이 늘어선다. 꼬리는 떼어 칩으로, 본문의 `@이름` 도 그 칩과 같은 칩으로.
       */
      const { text: said, ref: cited } = peelDocRef(it.text); const { body, files } = splitAttach(said)
      const relOfAbs = (abs: string) => (abs.startsWith(bot.abs + '/') ? abs.slice(bot.abs.length + 1) : abs === bot.abs ? '' : null)
      const openRef = (f: { abs: string; dir: boolean }) => { if (f.dir) { const r = relOfAbs(f.abs); if (r !== null) onReveal(r) } else onFile(f.abs) }
      /**
       * 🔴 **AW · 같은 파일은 한 번, 하단 칩 디자인으로** (2026-09-25 Dave: *«구지 칩이 두번 보일 필요 있나? 그리고 하단 칩
       *    디자인이 더 마음에 들어. 디자인은 하단 칩 디자인으로 하고, 하단에 첨부만 따로 모아서 칩을 보여줄 필요는 없을것 같아»*).
       *    종전엔 글 속 `@이름` 은 단순한 알약(`.pchip`)으로, 그 아래에 같은 파일이 `FileChip`(아이콘·이름·폴더) 줄로 **또** 나왔다.
       * ⇒ 글 속 자리에 **`FileChip` 을 그대로** 세우고, 아래 줄에는 **글 속에 안 나온 첨부만** 남긴다.
       * ⚠ 아래 줄을 통째로 없애지 않는 이유 — `+` 로 붙이고 글에는 `@` 로 안 부른 첨부도 있다. 그걸 지우면 **무엇을
       *    붙였는지가 화면에서 사라진다.** 보통은(전부 글 속에 있으면) 아래 줄이 아예 안 생긴다.
       */
      /*
       * 🔴 **BM-1 · 내 말도 마크다운으로** (2026-10-07 Dave: «채팅창 안에서도 기본적인 마크다운 포맷이 적용되었으면 좋겠고 …
       *    이미 보내진 채팅 안에서도 그대로 반영»). 종전에는 글자 그대로(pre-wrap) 그려서 목록·굵게·링크·코드가 안 보였고
       *    링크에 파비콘도 없었다. 봇의 답과 같은 `Md` 로 그린다 — 화면에서 그리므로 **지난 메시지도 그대로** 바뀐다.
       *    글 속 `@이름` 칩(AW)은 자리 표시(`chipMark`)로 바꿔 두고 `Md` 가 그 자리에 칩을 세운다.
       */
      const isPic = (f: { abs: string; dir: boolean }) => !f.dir && mediaKind(f.abs) === 'image'
      const chips: ReactNode[] = []
      const inline = new Set<string>()
      let mdText = body
      if (files.length) {
        // CB · 보낸 말도 같은 함수로 — 공백이 든 이름도 칩으로 선다
        let acc = ''; let last = 0
        const hits = findChips(body, files.map((x) => x.name))
        // DZ · 그림은 상자 아래에 미리보기로 선다 — 줄 끝에 붙기만 한 그림 칩은 글에서 뺀다(AW «같은 파일은 한 번»). 문장 속 `@이름` 은 말이라 남긴다
        const trail = (k: number) => { let e = hits[k].end; for (let j = k + 1; j < hits.length && !body.slice(e, hits[j].index).trim() && !body.slice(e, hits[j].index).includes('\n'); j++) e = hits[j].end; return !(body.slice(e).split('\n')[0]).trim() }
        for (const [k, h] of hits.entries()) {
          const f = files.find((x) => x.name === h.name)!
          inline.add(f.abs)
          if (isPic(f) && trail(k)) { acc += body.slice(last, h.index); last = h.end; continue }
          chips.push(<FileChip abs={f.abs} dir={f.dir} label={f.no ? `이미지 #${f.no}` : undefined} botAbs={bot.abs} botId={bot.id} onClick={() => openRef(f)} />)
          acc += body.slice(last, h.index) + chipMark(chips.length - 1); last = h.end
        }
        mdText = acc + body.slice(last)
      }
      const pics = files.filter(isPic)
      const rest = files.filter((f) => !inline.has(f.abs) && !isPic(f))
      const chipOf = (f: { abs: string; dir: boolean }, k: string) => <FileChip key={k} abs={f.abs} dir={f.dir} botAbs={bot.abs} botId={bot.id} onClick={() => openRef(f)} />
      /* DZ · 질문은 오른쪽 말풍선 (2026-12-21 Dave 카드 «오른쪽 말풍선»). 기기 이름은 말이 아니라 상자 밖 아래에 둔다 */
      return <div className="uw"><div className={`umsg ${isLastUser ? 'last' : ''}`} data-id={it.id} data-steer={it.steer ? '1' : undefined} ref={isLastUser ? userRef : undefined}>{/* EC · 턴을 멈추지 않고 도는 중에 끼워 넣은 말 */}{it.steer ? <span className="steertag" title="하던 일을 멈추지 않고, 도는 턴에 끼워 넣은 말이에요">끼워 넣음</span> : null}<Md text={mdText} user chips={chips} botId={bot.id} onPath={onFile} onDir={onReveal} />{pics.length ? <Asked files={pics} at={{ botId: bot.id, botAbs: bot.abs, stamp: it.t }} onOpen={onFile} chip={(abs) => chipOf({ abs, dir: false }, abs)} /> : null}{rest.length ? <div className="files uatt">{rest.map((f, i) => chipOf(f, `a${i}`))}</div> : null}</div>
        {cited ? <Cited r={cited} onOpen={() => { const l = citeLine(cited); if (l) askJump(absKey(cited.abs), l, citeWords(cited)); onFile(cited.abs) }} /> : null}
        {/* J-4 · 어느 기기에서 보냈나 — 호스트가 아닌 기기만 표시 */}{it.from && !it.from.main ? <span className="dev" title={`${it.from.device} 에서 보냄`}><Icon n={it.from.tier === 'phone' ? 'phone' : 'panel'} size={10} />{it.from.tier === 'phone' ? '폰' : '원격'} · {it.from.device}</span> : null}</div>
    }
    case 'assistant': return <div className="amsg"><Md text={it.text || ' '} streaming={!!it.streaming} botId={bot.id} onPath={onFile} onDir={onReveal} visual />{/* 답 아래 줄 — 🔴 **아이콘만** (2026-09-13 Dave: «복사 및 기능들을 아이콘으로»). 글자를 빼면
            답과 답 사이가 조용해지고, 무엇을 하는지는 툴팁이 말한다. ⚠ 시각은 남긴다(언제 온 답인지) */}
        {!it.streaming && isLastAssistant && state !== 'running' ? <div className="acts-row"><button className="ib" onClick={() => void copySay(it.text, say)} title="답 복사"><Icon n="copy" size={14} /></button>{onRetry ? <button className="ib" onClick={onRetry} title="같은 질문 다시"><Icon n="undo" size={14} /></button> : null}<span>{fmtTime(it.t)}</span></div> : null}</div>
    case 'thinking': return <div><button className={`meta think ${open ? 'open' : ''}`} onClick={() => setOpen(!open)}><span className="lb">생각</span>{!open ? <span className="tx">· {it.text.trim() ? it.text.replace(/\s+/g, ' ').slice(0, 100) : it.streaming ? '생각 중…' : '(내용 없음)'}</span> : null}<Icon n={open ? 'chevd' : 'chev'} size={9} /></button>{open ? <div className="think">{it.text.trim() ? it.text : it.streaming ? '생각 중…' : 'Claude Code 가 headless 출력에서는 생각 내용을 주지 않아요 (서명만 와요).'}</div> : null}</div>
    /* 답한 질문은 도구 줄 대신 «내가 답한 것» 요약으로 (2026-11-12) — 못 읽는 답·취소·아직 답 전이면 종전 도구 줄 */
    /* ON · 폴더 봇에게 맡긴 일은 작업 카드로 — 맡긴 세션의 지금 상태 · 걸린 승인을 카드 안에서 바로(한 줄기 오케스트레이터 · 2026-12-03) */
    case 'tool': return isBotSend(it) ? <TaskCard it={it} later={laterSends(items).has(it.id)} fromSid={sid} perm={(p, s2) => <PermCard p={p} sid={s2} />} /> : askDoneOf(it) ? <AskDone it={it} /> : <ToolLine it={it} onFile={onFile} base={bot.abs} />
    /* ON · 압축 경계는 구분선 — 앞 대화는 위에 그대로, 봇의 기억만 요약됐다 */
    case 'system': return isCompactLine(it) ? <CompactLine /> : <div className={`meta ${it.text.includes('\n') ? 'many' : ''}`}><span className="tx">{it.text}</span></div>   /* AO · 줄바꿈이 든 안내(끊긴 질문)는 자르지 않는다 */
    case 'subagent': {
      /**
       * 🔴 **EA · 카드에서 멈추고, 결과는 자르지 않는다** (2026-11-11). 종전에는 결과를 300자에서 잘랐고(그 뒤를 볼 길이 없었다)
       *    멈추기는 턴 전체뿐이었다. 펼친 카드는 앞머리(600자·12줄)를 보이고, 넘치면 [전체 보기] 가 열어 보는 화면으로 간다.
       * ⚠ 사람이 멈춘 것은 «실패» 가 아니라 «멈춤» 이다(`stopped`) — 빨간 ✕ 대신 회색 ■.
       */
      const kids = items.filter((x) => x.kind === 'tool' && x.parentId === it.id) as Tool[]
      const pv = resultPreview(it.result)
      const label = it.status === 'run' ? '일하는 중' : it.stopped ? '멈춤' : it.status === 'error' ? '실패' : '끝남'
      return <div className="sub" data-sub={it.id}><div className="l"><button className="ib" style={{ width: 18, height: 18, marginLeft: -4 }} onClick={() => setOpen(!open)}><Icon n={open ? 'chevd' : 'sub'} size={12} /></button><span className="nm">{it.name}</span>{it.status === 'run' ? <span className="spin run" /> : it.stopped ? <Icon n="stop" size={10} color="var(--t3)" /> : <Icon n={it.status === 'error' ? 'x' : 'check'} size={11} color={it.status === 'error' ? 'var(--err)' : 'var(--done)'} />}<span className="m"><span className="w">{label} · 도구 {it.tools}회</span><span className="ic" title={`도구 ${it.tools}회`}><Icon n="task" size={11} />{it.tools}</span>{it.last ? <> · <span className="mono">{it.last}</span></> : null}</span>{it.status === 'run' && it.taskId && sid ? <SubStop sid={sid} taskId={it.taskId} name={it.name} say={say} /> : null}<button className="op" onClick={() => onDrill(it.id)} title="열기"><span className="w">열기</span><Icon n="chev" size={10} /></button></div>{open ? <div className="in">{kids.slice(-4).map((k) => <ToolLine key={k.id} it={k} onFile={onFile} base={bot.abs} />)}{it.result && it.status !== 'run' ? <div className="meta subres" style={{ whiteSpace: 'pre-wrap' }}>{pv.text}</div> : null}{pv.more && it.status !== 'run' ? <button className="submore" onClick={() => onDrill(it.id)}>전체 보기<Icon n="chev" size={9} /></button> : null}{!kids.length ? <div className="meta">아직 도구를 안 썼어요</div> : null}</div> : null}</div> }
    case 'todos': return <TodoWidget it={it} stopped={state !== 'running'} />
    // 루프 6/10 — 칩 옆의 ⇄ 가 «이 턴이 손대기 전 ↔ 지금» 을 연다
    // DZ · 이 턴이 새로 쓴 글 · 그림 · PDF · html 은 카드로 펼친다(`cards` — 무엇이 카드인지는 `core/chatRows`). 카드의 아래 줄이 같은 칩이다
    case 'files': {
      const pair = (p: string) => <span key={p} className="fpair"><FileChip abs={p} botAbs={bot.abs} botId={bot.id} onClick={() => onFile(p)} /><DiffBtn abs={p} onOpen={() => onFile(p)} /></span>
      const cards = it.cards ?? []; const rest = it.paths.filter((p) => !cards.includes(p)); const list = open ? rest : rest.slice(0, 4)
      const stamp = Math.max(0, ...items.filter((x) => x.kind === 'tool' && x.name === 'Write' && cards.includes(String(x.input?.file_path ?? ''))).map((x) => x.t))
      return <div className="files">{cards.length ? <div className="mkcs">{cards.map((p) => <Made key={p} at={{ botId: bot.id, botAbs: bot.abs, stamp }} abs={p} onOpen={() => onFile(p)} foot={pair(p)} />)}</div> : null}{list.map(pair)}{rest.length > list.length ? <button type="button" className="chip more" onClick={() => setOpen(true)} title="나머지 펼치기">+{rest.length - list.length}</button> : null}</div>
    }
    case 'result': return it.ok ? null : <div className="meta err" style={{ color: 'var(--err)' }}><Icon n="warn" size={11} /><span className="tx">{it.error || '오류로 끝남'}</span></div>
    default: return <div className="meta"><span className="tx">{(it as unknown as { text: string }).text}</span></div>
  }
}

/** 도구 줄의 이름 — 사람 말로(원래 이름은 올리면 보인다). 없는 도구는 이름 그대로 */
const TOOL_KO: Record<string, string> = { Read: '읽음', Write: '새로 씀', Edit: '고침', MultiEdit: '고침', NotebookEdit: '고침', Bash: '명령', Grep: '글 찾음', Glob: '파일 찾음', LS: '목록 봄', WebSearch: '웹에서 찾음', WebFetch: '페이지 읽음', Skill: '스킬', AskUserQuestion: '질문' }
function ToolLine({ it, onFile, base }: { it: Tool; onFile: (p: string) => void; base?: string }) {
  const rel = (t: string) => (base ? t.split(base + '/').join('').split(base).join('.') : t)
  const [open, setOpen] = useState(false)
  const kind = /^(Read|Glob|LS)$/.test(it.name) ? 'read' : /^Grep$/.test(it.name) ? 'grep' : /^(Write|Edit|MultiEdit|NotebookEdit)$/.test(it.name) ? 'edit' : /^Bash$/.test(it.name) ? 'run' : /Web/.test(it.name) ? 'web' : /^mcp__/.test(it.name) ? 'plug' : 'task'
  const label = it.name.startsWith('mcp__') ? it.name.replace(/^mcp__(claude_ai_)?/, '').replace(/__/g, ' ') : TOOL_KO[it.name] ?? it.name
  const fp = typeof it.input?.file_path === 'string' ? (it.input.file_path as string) : null
  const diff = it.name === 'Edit' && typeof it.input?.old_string === 'string' && typeof it.input?.new_string === 'string' ? { a: (it.input.old_string as string).split('\n').length, b: (it.input.new_string as string).split('\n').length } : null
  return <div className="tl"><button className="l" onClick={() => setOpen(!open)}>{it.result === undefined && !it.isError ? <span className="spin" /> : it.isError ? <Icon n="x" size={11} color="var(--err)" /> : <Icon n="check" size={11} color="var(--t3)" />}<Icon n={kind as 'read'} size={12} color="var(--t3)" /><span className="nm" title={it.name}>{label}</span><span className="sm">{rel(it.summary)}</span>{diff ? <span className="diff"><span style={{ color: 'var(--done)' }}>+{diff.b}</span> <span style={{ color: 'var(--err)' }}>−{diff.a}</span></span> : null}</button>
    {open ? <div className="det">{fp ? <span className="fpair" style={{ marginBottom: 6 }}><button className="chip" onClick={() => onFile(fp)}><span>{fp.split('/').pop()}</span></button>{kind === 'edit' ? <DiffBtn abs={fp} onOpen={() => onFile(fp)} /> : null}</span> : null}{diff ? <>{(it.input?.old_string as string).split('\n').map((l, i) => <div key={`a${i}`} style={{ color: 'var(--err)' }}>- {l}</div>)}{(it.input?.new_string as string).split('\n').map((l, i) => <div key={`b${i}`} style={{ color: 'var(--done)' }}>+ {l}</div>)}</> : JSON.stringify(it.input, null, 1).slice(0, 1200)}{it.result ? `\n\n${it.result}` : ''}</div> : null}</div>
}
function TodoWidget({ it, stopped }: { it: Extract<ChatItem, { kind: 'todos' }>; stopped: boolean }) {
  const [open, setOpen] = useState(true)
  const done = it.items.filter((x) => x.status === 'completed').length; const left = it.items.length - done
  if (!it.items.length || (left === 0 && !open)) return null
  const st = stopped && left > 0
  return <div className="todow"><button className="h" onClick={() => setOpen(!open)}><Icon n={open ? 'chevd' : 'chev'} size={9} /><span style={{ color: 'var(--t2)' }}>작업 목록</span><span className="mono">{done}/{it.items.length}</span><span className={`bar ${st ? 'st' : ''}`}><i style={{ width: `${(done / it.items.length) * 100}%` }} /></span>{st ? <span style={{ color: 'var(--wait)' }}>멈춤</span> : null}</button>
    {open ? <div className="rows">{it.items.map((x, i) => <div key={i} className={`r ${x.status === 'completed' ? 'done' : x.status === 'in_progress' ? 'run' : 'wait'}`}>{x.status === 'completed' ? <Icon n="check" size={11} color="var(--t3)" /> : x.status === 'in_progress' ? (st ? <Icon n="pause" size={10} color="var(--wait)" /> : <span className="spin run" />) : <span className="empty" />}<span>{x.status === 'in_progress' && x.activeForm && !st ? x.activeForm : x.content}</span></div>)}</div> : null}
    {open && st ? <div className="ft">남은 {left}개는 진행되지 않았어요</div> : null}</div>
}

function FilePickModal({ bot, onClose, onPick }: { bot: Bot; onClose: () => void; onPick: (rel: string) => void }) {
  const [tree, setTree] = useState<{ name: string; rel: string; dir: boolean; mtime: number; children?: unknown[] }[]>([])
  const [q, setQ] = useState('')
  useEsc(onClose)
  useEffect(() => { void api<typeof tree>(`/bots/${bot.id}/files?depth=4`).then(setTree) }, [bot.id])
  const flat: { rel: string; mtime: number }[] = []
  const walk = (n: typeof tree) => { for (const x of n) { if (!x.dir) flat.push({ rel: x.rel, mtime: x.mtime }); if (x.children) walk(x.children as typeof tree) } }
  walk(tree)
  const list = flat.filter((f) => scoreName(q, f.rel.split('/').pop() ?? f.rel, f.rel) > 0).sort((a, b) => b.mtime - a.mtime).slice(0, 200)
  return <>
    <div className="backdrop" onClick={onClose} />
    <div className="modal" style={{ width: 'min(560px,calc(100% - 24px))' }}>
      <div className="modal-h"><div className="t"><b>{bot.orchestrator ? '볼트' : bot.name}에서 파일 고르기</b><small>고른 파일의 경로가 메시지에 붙고, 봇이 읽어요</small></div><button className="ib" onClick={onClose}><Icon n="x" size={14} /></button></div>
      <div className="search"><Icon n="search" size={13} /><input placeholder="파일 이름으로 찾기" value={q} onChange={(e) => setQ(e.target.value)} autoFocus /></div>
      <div className="modal-b" style={{ maxHeight: '55vh' }}>{list.map((f) => <button key={f.rel} className="trow" style={{ ['--pad' as string]: '18px' }} onClick={() => onPick(f.rel)}><Icon n="doc" size={12} color="var(--t3)" /><span className="n">{f.rel}</span><time style={{ visibility: 'visible' }}>{fmtTime(f.mtime)}</time></button>)}{!list.length ? <div className="empty">파일이 없어요</div> : null}</div>
    </div>
  </>
}

/**
 * DL · 질문 카드 안의 «보낼 글» 블록 — 줄바꿈을 지키고 접지 않는다(긴 글도 다 보인다). [고치기] 를 누르면 그 자리에서 여러 줄 편집 칸이 된다.
 * ⚠ 편집 칸의 ⎋ 는 편집만 닫는다 — 대화 열의 ⎋(턴 멈추기)로 새면 답을 기다리던 세션이 멈춘다. ⏎ 도 줄바꿈이지 보내기가 아니다.
 */
function PreviewBox({ block, text, editing, onEditing, onText }: { block: PreviewBlock; text: string | undefined; editing: boolean; onEditing: (v: boolean) => void; onText: (t: string | undefined) => void }) {
  const cur = text ?? block.text; const fixed = text != null && !sameText(text, block.text); const mono = monoText(block.text)
  const ta = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => { const t = ta.current; if (!t) return; fitArea(t); if (document.activeElement === t) revealAreaCaret(t) }, [editing, cur])
  return <div className={`pvw ${fixed ? 'ed' : ''}`}>
    <div className="pvh"><span className="pvl">{block.owner ? `보낼 글 · ${block.owner}` : '보낼 글'}</span>{fixed ? <span className="pvtag">고친 글</span> : null}<span style={{ flex: 1 }} />
      {editing ? <>{fixed ? <button className="pvb" onClick={() => onText(undefined)}>되돌리기</button> : null}<button className="pvb on" onClick={() => onEditing(false)}>다 고침</button></> : <button className="pvb" onClick={() => onEditing(true)}><Icon n="edit" size={11} />고치기</button>}</div>
    {editing ? <textarea ref={ta} className={`pvt ${mono ? 'mono' : ''}`} value={cur} autoFocus spellCheck={false} onChange={(e) => onText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onEditing(false) } }} />
      : <div className={`pvx ${mono ? 'mono' : ''}`}>{cur}</div>}
  </div>
}

/**
 * 승인·질문 카드.
 * 🔴 **EC · 카드의 키** (2026-11-11) — 승인 카드에 **초점이 있을 때** ↩ 는 허용이다. ⎋(거부)는 대화 열의 ⎋ 처리기가 맡는다 — 카드가 걸려 있으면
 *    그 카드의 [거부] 를 누르고 턴은 멈추지 않는다(위 `EC · 승인 카드가 걸려 있으면`).
 *    ⚠ ↩ 는 **카드 자신**에 초점이 있을 때만 허용이다 — 입력칸의 ↩(보내기 · 한글 조합 끝내기)는 이 카드까지 오지 않고, 카드 안 단추의 ↩ 는
 *      그 단추의 일이다([거부] 에 초점을 두고 누른 ↩ 가 허용으로 새면 안 된다).
 *    질문 카드(AskUserQuestion)는 ↩/⎋ 로 답하지 않는다 — 선택지를 골라야 한다. 초점만 받는다(`tabIndex`).
 *    `keys` — 키 안내를 보일지(자판이 있는 화면만 · 폰에는 안 보인다).
 */
function PermCard({ p, sid, keys }: { p: PermissionRequest; sid: string; keys?: boolean }) {
  const present = usePresent()
  const [busy, setBusy] = useState(false); const [sent, setSent] = useState(false)
  /**
   * 🔴 **「기타」 칸은 질문마다 따로다** (2026-09-15 Dave: *«AskUserQuestion 에서 추가 Text를 입력하면
   *    위에 전체에 나오네»* — 한 칸에 친 글이 **모든 질문의 기타 줄에 똑같이** 떴다).
   *    글 상자가 하나뿐이었다. 게다가 보낼 때도 그 글을 **첫 질문의 답**으로 넣어서, 세 번째 질문에
   *    쓴 말이 첫 질문의 답으로 갔다(조용히 틀리는 쪽이라 더 나쁘다).
   */
  /**
   * 🔴 **여러 개 고르는 질문(`multiSelect`)은 여러 개가 켜진다** (2026-09-20 Dave: *«AskUserQuestion 에서 중복 선택이 안되네»*).
   *    종전에는 답이 질문당 **글자 하나**라 새로 고르면 앞의 것이 꺼졌다 — `multiSelect: true` 인 질문도 하나만 갔다.
   *    이제 답은 질문당 **목록**이고, 여럿 질문은 토글(다시 누르면 꺼짐) · 하나 질문은 라디오처럼 갈아탄다.
   *    ⚠ 「기타」 도 갈린다 — 여럿이면 고른 것들 **뒤에 덧붙고**, 하나면 종전처럼 고른 것을 **대신한다**.
   */
  const [pick, setPick] = useState<Record<string, string[]>>({}); const [other, setOther] = useState<Record<string, string>>({})
  /**
   * DL · 미리보기 블록 (2026-10-26 Dave: *«미리 확인하는 내용이 블록에 들어가 예쁘게 보였으면 · 내가 수정도 가능했으면 · 수정한 게 바로 반영돼서»*).
   *    `edits` = 블록마다(질문 + 그 글이 붙은 선택지) 고친 글 · `shown` = 질문마다 마지막으로 보인 블록의 주인 — 글 없는 선택지(«고쳐서 실행»)를
   *    골라도 고치던 블록이 그대로 남는다 · 고쳤으면 답에 « (고친 글로)» 와 `annotations[질문] = { preview, notes }` 가 같이 간다(`core/askPreview`).
   */
  const [edits, setEdits] = useState<Record<string, string>>({}); const [editing, setEditing] = useState<Record<string, boolean>>({}); const [shown, setShown] = useState<Record<string, string>>({})
  /* ⚠ 실패는 카드 안에서 말한다 — 워커가 다시 떠 기다리던 질문이 사라지면 호스트가 400 을 준다. 종전에는 catch 가 없어 카드만 말없이 남았다 (리뷰) */
  const [err, setErr] = useState('')
  const act = async (body: Record<string, unknown>, path: 'permission' | 'ask') => { setBusy(true); setErr(''); try { await api(`/sessions/${sid}/${path}`, { body: { requestId: p.requestId, ...body } }); setSent(true) } catch (e) { setErr((e as Error).message || '보내지 못했어요') } finally { setBusy(false) } }
  if (sent) return <div className="meta"><Icon n="check" size={11} color="var(--done)" /><span>보냈어요</span></div>
  if (p.ask) {
    const qs = (p.input.questions as AskQuestion[] | undefined) ?? []
    const keyOf = (q: { question?: string }, i: number) => q.question ?? String(i)
    const picksOf = (key: string) => pick[key] ?? []
    const toggle = (key: string, label: string, multi: boolean) => setPick((prev) => { const cur = prev[key] ?? []; if (!multi) return { ...prev, [key]: cur[0] === label ? [] : [label] }; return { ...prev, [key]: cur.includes(label) ? cur.filter((x) => x !== label) : [...cur, label] } })
    const answerOf = (q: { question?: string; multiSelect?: boolean }, i: number) => { const key = keyOf(q, i); const free = (other[key] ?? '').trim(); const ps = picksOf(key); return q.multiSelect ? [...ps, ...(free ? [free] : [])].join(', ') : free || ps[0] || '' }
    // DL · 질문마다 지금 보이는 미리보기 블록과, 그 블록에서 고친 글
    const blockOf = (q: AskQuestion, i: number) => activePreview(q, picksOf(keyOf(q, i)), shown[keyOf(q, i)])
    const editKey = (key: string, owner: string) => `${key}\u0000${owner}`
    const reply = () => {
      const base = Object.fromEntries(qs.map((q, i) => [keyOf(q, i), answerOf(q, i)]).filter(([, v]) => v))
      const ed = Object.fromEntries(qs.map((q, i) => { const bl = blockOf(q, i); const t = bl ? edits[editKey(keyOf(q, i), bl.owner)] : undefined; return [keyOf(q, i), bl && t != null ? { block: bl, text: t } : undefined] }))
      return askReply(base, ed)
    }
    const ready = qs.every((q, i) => !!answerOf(q, i))
    const send = () => { const r = reply(); void act({ answers: r.answers, ...(r.annotations ? { annotations: r.annotations } : {}) }, 'ask') }
    return <div className="card" data-req={p.requestId} data-kind="ask" tabIndex={-1}><div className="lab">봇의 질문{qs[0]?.header ? ` · ${qs[0].header}` : ''}</div>
      {qs.map((q, i) => { const key = keyOf(q, i); const multi = !!q.multiSelect; const on = (label: string) => picksOf(key).includes(label); const bl = blockOf(q, i); return <div key={i} style={{ display: 'flex', flexDirection: 'column' }}><div className="q">{q.question}{multi ? <span className="mhint">여러 개 고를 수 있어요</span> : null}</div>
        {bl ? <PreviewBox block={bl} text={edits[editKey(key, bl.owner)]} editing={!!editing[key]} onEditing={(v) => { setEditing((m) => ({ ...m, [key]: v })); setShown((m) => ({ ...m, [key]: bl.owner })) }} onText={(t) => setEdits((m) => { const k = editKey(key, bl.owner); if (t == null) { const { [k]: _, ...rest } = m; return rest } return { ...m, [k]: t } })} /> : null}
        {(q.options ?? []).map((o) => <button key={o.label} className={`opt ${on(o.label ?? '') ? 'on' : ''}`} onClick={() => { toggle(key, o.label ?? '', multi); if (o.preview?.trim() && !editing[key]) setShown((m) => ({ ...m, [key]: o.label ?? '' })) }}><span className={`r ${multi ? 'sq' : ''}`}>{multi && on(o.label ?? '') ? <Icon n="check" size={9} color="var(--bg)" /> : null}</span><div><div>{o.label}{o.preview?.trim() && bl && bl.owner !== (o.label ?? '') ? <span className="pvhas">미리보기 있음</span> : null}</div>{o.description ? <div className="d">{o.description}</div> : null}</div></button>)}<div className={`opt ${(other[key] ?? '').trim() ? 'on' : ''}`}><span className={`r ${multi ? 'sq' : ''}`} style={{ marginTop: 7 }}>{multi && (other[key] ?? '').trim() ? <Icon n="check" size={9} color="var(--bg)" /> : null}</span><input placeholder={multi ? '기타 — 직접 입력해 덧붙이기…' : '기타 — 직접 입력…'} value={other[key] ?? ''} onChange={(e) => setOther({ ...other, [key]: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && !busy && ready) send() }} /></div></div> })}
      {err ? <div className="meta perr" role="alert">{err}</div> : null}<div className="btns"><button className="btn ghost" disabled={busy} onClick={() => act({ allow: false }, 'permission')}>취소 ⎋</button><span style={{ flex: 1 }} /><button className="btn primary" disabled={busy || !ready} onClick={send}>보내기</button></div></div>
  }
  const i = p.input; const cmd = typeof i.command === 'string' ? i.command : typeof i.file_path === 'string' ? i.file_path : typeof i.url === 'string' ? i.url : JSON.stringify(i).slice(0, 400)
  // 보여 주는 동안은 CLI 가 준 설명도 쓰지 않는다 — 명령과 경로가 그대로 들어 있을 때가 있다(`permLinePlain`)
  const human = present ? permLinePlain(p.toolName, p.displayName, i) : p.description || (typeof i.command === 'string' ? `명령을 실행해요` : typeof i.file_path === 'string' ? `파일을 ${/Write|Edit/.test(p.toolName) ? '고쳐요' : '읽어요'} — ${String(i.file_path).split('/').pop()}` : `${p.displayName} 를 써요`)
  const onCardKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Enter' || e.target !== e.currentTarget || e.nativeEvent.isComposing || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return
    e.preventDefault(); e.stopPropagation(); if (!busy) void act({ allow: true }, 'permission')
  }
  return <div className="card" data-req={p.requestId} data-kind="perm" tabIndex={-1} onKeyDown={onCardKey}><div className="lab">권한 · {p.displayName}</div><div className="q">{human}</div>{present ? null : <div className="cmd">{cmd}</div>}
    {err ? <div className="meta perr" role="alert">{err}</div> : null}{/* 🔴 [허용] 은 **오른쪽 끝** (2026-11-13 Dave 카드 «오른쪽 끝으로» · 부품 넷) — 창의 발 · 질문 카드와 같은 자리. 종전에는 왼쪽 첫 자리였다. ⏎ 허용 · ⎋ 거부는 그대로.
        순서: [거부] 키 안내 … [이 세션에서 항상 허용] [허용] */}
    <div className="btns perm-btns"><button className="btn ghost" data-act="deny" disabled={busy} onClick={() => act({ allow: false }, 'permission')}>거부</button>
      {/* 키 안내 — 카드에 초점이 있으면 «↩ 허용 · ⎋ 거부», 없으면 ↩ 는 입력칸의 것이라 «⌘J 로 초점 · ⎋ 거부» 만 말한다 */}
      {keys ? <span className="pkeys" aria-hidden="true"><span className="pk-on">⏎ 허용 · ⎋ 거부</span><span className="pk-off">⌘J 초점 · ⎋ 거부</span></span> : null}<span className="sp" />
      {p.suggestions.length ? <button className="btn" disabled={busy} title={present ? undefined : rulesLabel(p.suggestions)} onClick={() => act({ allow: true, always: true }, 'permission')}>이 세션에서 항상 허용</button> : null}<button className="btn primary" data-act="allow" disabled={busy} onClick={() => act({ allow: true }, 'permission')}>허용</button></div>
    {p.suggestions.length ? <div className="meta rule">항상 허용 = {rulesLabel(p.suggestions) || '이 도구'}</div> : null}</div>
}
