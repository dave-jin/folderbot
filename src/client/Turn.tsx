import { useEffect, useRef, useState, type ReactNode } from 'react'
import { docGist, procHead, stepTools, type ProcRow, type Step } from '../core/chatRows'
import { mediaKind } from '../core/media'
import type { ChatItem } from '../core/types'
import { api, token } from './api'
import { Icon } from './FolderBot'

/**
 * DZ · 한 턴의 모양 (2026-12-21 Dave «질문과 답이 명확하지 못한것 같아» · 목업 `PARA/2. Area/제품_FolderBot/03_디자인/2026-12-21_채팅-질문과-답-목업`).
 *   `Proc`  답 앞의 과정 — 회색 줄. 머리 줄을 누르면 전부, 줄 하나를 누르면 그 단계의 도구만 펼친다
 *   `Shots` 봇이 읽은 그림 · PDF 첫 쪽 · html 첫 화면 — 답 바로 위
 *   `Made`  새로 쓴 파일 — 답 아래 카드
 *   `Asked` 질문에 붙인 그림 — 질문 상자 안
 * 무엇이 진행 글이고 무엇이 답인지는 여기서 정하지 않는다(`core/chatRows.buildRows`).
 * ⚠ 미리보기는 **화면 가까이 왔을 때** 받고 자리는 미리 잡는다. 지워진 파일은 자리를 접는다.
 */
/** 진행 글이 이보다 많으면 앞쪽을 접고 마지막 셋만 보인다 (실측 — 4개를 넘는 턴이 16.2%) */
const SHOW = 4
const nameOf = (p: string) => p.split('/').pop() ?? p
/** 봇 폴더 기준 길 — 폴더 밖이면 `../` 로 거슬러 간다(호스트 `docPath` 가 비밀 자리를 막는다) */
const relTo = (base: string, abs: string) => (abs.startsWith(base + '/') ? abs.slice(base.length + 1) : '../'.repeat(base.split('/').filter(Boolean).length) + abs.replace(/^\/+/, ''))

export function Proc({ r, phone, line, shots }: { r: ProcRow; phone: boolean; line: (it: ChatItem) => ReactNode; shots?: ReactNode }) {
  const [all, setAll] = useState(false)
  const [more, setMore] = useState(false)
  const [one, setOne] = useState<string[]>([])
  const said = r.steps.filter((s) => s.text)
  const cut = said.length > SHOW && !more ? said.length - SHOW + 1 : 0
  const bad = (s: Step) => stepTools(s).filter((t) => t.isError).length
  const fails = r.steps.reduce((a, s) => a + bad(s), 0)
  return <div className={`grp proc ${r.live ? 'live-on' : ''}`} data-proc={r.id}>
    <button type="button" className={`mach ${all ? 'open' : ''}`} aria-expanded={all} onClick={() => setAll(!all)}>
      {r.live ? <span className="spin" /> : null}
      <span className={`n${r.live ? ' flow' : ''}`}>{procHead(r)}</span>
      {/* 실패는 접힌 채로도 말하되 답보다 먼저 눈에 띄지 않게 회색으로 — 빨강은 펼친 도구 줄에서 */}
      {fails ? <span className="bad">실패 {fails}</span> : null}
      <Icon n={all ? 'chevd' : 'chev'} size={9} />
    </button>
    {all ? <div className="tls">{r.steps.map((s) => <div key={s.id} className="stp">{s.text ? <div className="gist">{s.text}</div> : null}{s.items.map(line)}</div>)}</div>
      : <>{cut ? <button type="button" className="nt more" onClick={() => setMore(true)}>앞 {cut}단계 더 보기</button> : null}
        {said.slice(cut).map((s, i, l) => {
          const n = stepTools(s).length, f = bad(s), open = one.includes(s.id)
          return <div key={s.id} className="stp">
            <button type="button" className={`nt ${r.live && i === l.length - 1 ? 'cur' : ''} ${open ? 'open' : ''}`} title={s.text} aria-expanded={phone ? undefined : open}
              onClick={() => (phone ? setAll(true) : setOne(open ? one.filter((x) => x !== s.id) : [...one, s.id]))}>
              <span className="tx">{s.text}</span><span className="k">{f ? <span>실패 {f}</span> : null}{n ? <span>도구 {n}</span> : null}{phone ? null : <Icon n={open ? 'chevd' : 'chev'} size={9} />}</span>
            </button>
            {open && s.items.length ? <div className="tls">{s.items.map(line)}</div> : null}
          </div>
        })}</>}
    {shots}
  </div>
}

/** 화면 가까이 왔나 — 한 번 오면 계속 참 */
function useNear() {
  const ref = useRef<HTMLDivElement>(null); const [near, setNear] = useState(false)
  useEffect(() => {
    const el = ref.current; if (!el || near) return
    if (typeof IntersectionObserver === 'undefined') { setNear(true); return }
    const io = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) setNear(true) }, { rootMargin: '600px' })
    io.observe(el); return () => io.disconnect()
  }, [near])
  return { ref, near }
}
/** 받은 작은 그림 — `gone` 지워진 파일 · `none` 그림으로 못 만드는 파일. 같은 파일을 다시 받지 않는다(실패는 기억하지 않는다) */
const got = new Map<string, string>()
async function thumb(botId: string, rel: string, stamp: number): Promise<string> {
  const key = `${botId}|${rel}|${stamp}`; const hit = got.get(key); if (hit) return hit
  const r = await fetch(`/api/bots/${botId}/thumb?rel=${encodeURIComponent(rel)}`, { headers: { authorization: `Bearer ${token()}` } })
  if (r.status !== 200) return r.headers.get('x-thumb') === 'gone' ? 'gone' : 'none'
  const src = URL.createObjectURL(await r.blob()); got.set(key, src); return src
}
interface At { botId: string; botAbs: string; /** 그 턴의 시각 — 같은 이름을 다시 쓴 턴이 옛 그림을 보이지 않게 */ stamp: number }
/** 그림 한 칸 — 그림은 못 줄이면 원본으로, PDF · html 은 종이 모양으로 */
function useShot(at: At, abs: string, near: boolean): string {
  const [src, setSrc] = useState('')
  const rel = relTo(at.botAbs, abs)
  useEffect(() => {
    if (!near) return
    let on = true
    void thumb(at.botId, rel, at.stamp).catch(() => 'none').then((s) => { if (on) setSrc(s === 'none' && mediaKind(abs) === 'image' ? `/api/bots/${at.botId}/raw?rel=${encodeURIComponent(rel)}&token=${encodeURIComponent(token())}` : s) })
    return () => { on = false }
  }, [near, at.botId, rel, at.stamp, abs])
  return src
}
function Pic({ src, abs, onBad }: { src: string; abs: string; onBad: () => void }) {
  if (!src) return null
  return src === 'none' ? <span className="paper"><Icon n="doc" size={18} /><b>{(/\.(\w+)$/.exec(abs)?.[1] ?? '').toUpperCase()}</b></span> : <img src={src} alt="" decoding="async" draggable={false} onError={onBad} />
}

function Shot({ at, abs, near, onOpen, onGone, label, no }: { /** AP2 · 그림 번호 — 둘 이상일 때만 */ no?: number; at: At; abs: string; near: boolean; onOpen: () => void; onGone: () => void; label?: boolean }) {
  const src = useShot(at, abs, near)
  useEffect(() => { if (src === 'gone') onGone() }, [src]) // eslint-disable-line react-hooks/exhaustive-deps
  return <button type="button" className={`shot ${mediaKind(abs) ?? ''}`} onClick={onOpen} title={nameOf(abs)} aria-label={`${nameOf(abs)} 열기`}><span className="im"><Pic src={src === 'gone' ? '' : src} abs={abs} onBad={onGone} />{no ? <span className="no">#{no}</span> : null}</span>{label ? <span className="nm">{nameOf(abs)}</span> : null}</button>
}
export function Shots({ paths, at, onOpen }: { paths: string[]; at: At; onOpen: (abs: string) => void }) {
  const { ref, near } = useNear()
  const [gone, setGone] = useState<string[]>([]); const [all, setAll] = useState(false)
  const left = paths.filter((p) => !gone.includes(p)); const show = all ? left : left.slice(0, 4)
  // «+N» 이 지워진 파일까지 세지 않게 — 가려진 것도 미리 받아 본다(펼치면 바로 보인다 · 많으면 앞 여덟만)
  const rest = show.length < left.length ? left.slice(4, 12).join('\n') : ''
  useEffect(() => { if (near && rest) for (const p of rest.split('\n')) void thumb(at.botId, relTo(at.botAbs, p), at.stamp).then((s) => { if (s === 'gone') setGone((g) => (g.includes(p) ? g : [...g, p])) }).catch(() => {}) }, [near, rest]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!left.length) return null
  return <div className="shots" ref={ref}>{show.map((p) => <Shot key={p} at={at} abs={p} near={near} label onOpen={() => onOpen(p)} onGone={() => setGone((g) => [...g, p])} />)}{left.length > show.length ? <button type="button" className="shmore" onClick={() => setAll(true)}>+{left.length - show.length}</button> : null}</div>
}
/** 질문에 붙인 그림 — 그림을 못 받으면 그 파일의 칩으로 돌아간다(무엇을 붙였는지는 늘 보인다) */
export function Asked({ files, at, onOpen, chip }: { files: { abs: string; no?: number }[]; at: At; onOpen: (abs: string) => void; chip: (abs: string) => ReactNode }) {
  const { ref, near } = useNear()
  const [gone, setGone] = useState<string[]>([])
  const left = files.filter((f) => !gone.includes(f.abs))
  return <><div ref={ref} className="uth" hidden={!left.length}>{left.map((f) => <Shot key={f.abs} no={files.length > 1 ? f.no : undefined} at={at} abs={f.abs} near={near} onOpen={() => onOpen(f.abs)} onGone={() => setGone((g) => [...g, f.abs])} />)}</div>{gone.length ? <div className="files uatt">{gone.map(chip)}</div> : null}</>
}

/** 새로 쓴 파일 카드 — 그림 · PDF · html 은 첫 장, 글은 제목과 앞머리. 아래 줄은 평소의 파일 칩(`foot`) 그대로다 */
export function Made({ at, abs, onOpen, foot }: { at: At; abs: string; onOpen: () => void; foot: ReactNode }) {
  const { ref, near } = useNear()
  const media = !!mediaKind(abs)
  const src = useShot(at, abs, near && media)
  const [doc, setDoc] = useState<{ title: string; body: string } | null>(null); const [gone, setGone] = useState(false)
  useEffect(() => {
    if (!near || media) return
    let on = true
    void api<{ text?: string; kind?: string }>(`/bots/${at.botId}/peek?rel=${encodeURIComponent(relTo(at.botAbs, abs))}`).then((r) => { if (on) { if (r.kind === 'none') setGone(true); else setDoc(docGist(r.text ?? '')) } }).catch(() => { if (on) setGone(true) })
    return () => { on = false }
  }, [near, media, at.botId, at.botAbs, abs])
  if (gone || src === 'gone') return <>{foot}</>
  return <div className="mkc" ref={ref}><button type="button" className={media ? 'pv' : 'tx'} onClick={onOpen} aria-label={`${nameOf(abs)} 열기`}>{media ? <Pic src={src} abs={abs} onBad={() => setGone(true)} /> : doc ? <><b>{doc.title || nameOf(abs)}</b><span>{doc.body}</span></> : null}</button><div className="mkf">{foot}</div></div>
}
