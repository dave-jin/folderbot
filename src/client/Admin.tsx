import { useMemo, useState, type ReactNode } from 'react'
import { BridgeRail } from './Bridges'
import { ContextLine } from './Context'
import { FolderBot, Icon } from './FolderBot'
import { GoCtx, OrchTasks } from './OneThread'
import { OrchTopics } from './SessionStrip'
import { useRoutineCounts } from './Routines'
import { AskStrip } from './askUi'
import { GroupHd, stateLine } from './Work'
import type { Say } from './Sheets'
import { fmtTime, useStore } from './store'
import { sessArea } from '../core/autoArea'
import { stateOf } from '../core/taskSess'
import type { PeerView } from '../core/bridgeView'
import type { Bot, SessionInfo } from '../core/types'

/**
 * 관리자 (OT · 2027-01-02 Dave «관리자 자동 대화와 프로젝트 없는 대화(할일)세션을 적당히 구분하고 싶어» · 시안 `할일-대화-시안_2.html`).
 *
 * 메뉴 넷 가운데 마지막. 내가 시작하지 않은 것은 모두 여기에 산다 — 자동으로 돈 대화, 프로젝트 사이의 일, 바깥 상대와 주고받은 편지.
 * 그중 내 답이 필요한 것만 «오늘» 에 올라온다(`core/oneTask` worksOf). 상황판 · 루틴 · 알림 · 설정 · 맥처럼 가끔 여는 것도 여기서 연다.
 * 맥에서는 옆 칸에 관리자와의 대화가 함께 서고, 폰은 이 화면이 먼저 나오고 «관리자에게 말하기» 로 대화에 들어간다.
 */
export interface AdminP {
  bot: Bot; sessions: SessionInfo[]; sessionId?: string; phone: boolean; say: Say
  go: (botId: string, sid?: string) => void
  onTalk: () => void
  onPeer: (p: PeerView) => void; peerId?: string
  openCtx: (g?: { bot: string; task?: string }) => void
  setModal: (m: 'notify' | 'routines' | 'settings' | 'sessions') => void
  /** 볼트의 파일과 정리 대기 — 이 칸 안에서 바꿔 보인다 */
  sub: (v: 'files' | 'todo') => void
  onPresent: () => void
  back?: { name: string; run: () => void }
  collapse?: () => void
  /** 폰 — 남은 사용량 */
  usage?: ReactNode
  /** 맥 바꾸기 · 판 · 업데이트 */
  foot: ReactNode
}
const SHOW = 8
export function Admin(p: AdminP) {
  const { s } = useStore(), { phone, go, bot } = p, rt = useRoutineCounts(), [all, setAll] = useState(false)
  const unread = s.notifications.filter((n) => !n.read).length, bad = s.notifications.find((n) => !n.read)?.kind === 'error'
  const day0 = new Date().setHours(0, 0, 0, 0)
  const auto = useMemo(() => Object.values(s.sessionsByBot).flat().filter((x) => sessArea(x) === 'auto').sort((a, b) => b.lastActivity - a.lastActivity), [s.sessionsByBot])
  const today = auto.filter((x) => x.lastActivity >= day0), shown = all ? auto.slice(0, 60) : (today.length ? today : auto).slice(0, SHOW)
  const tile = (k: string, name: string, icon: Parameters<typeof Icon>[0]['n'], run: () => void, n = 0, tone = '') => <button className="btn" data-ad={k} onClick={run} aria-label={n ? `${name} ${n}` : name}><Icon n={icon} size={phone ? 16 : 13} />{name}{n ? <b className={tone}>{n}</b> : null}</button>
  return <div className={`col side ad ${phone ? 'ph' : ''}`} data-admin>
    <div className="hdr">{p.back ? <button className="rb glassb" data-th-back onClick={p.back.run} title={`${p.back.name}로`} aria-label={`${p.back.name}로`}><Icon n="back" size={20} /></button> : null}<span className="ttl pj-n"><FolderBot color={bot.color} size={18} mono mood="idle" /><span className="el">관리자</span></span><span className="sp" />{p.collapse ? <div className="acts"><button className="ib on" onClick={p.collapse} title="칸 접기 (⌘⇧B)"><Icon n="panelr" size={14} /></button></div> : null}</div>
    <div className="ad-b">
      <p className="ad-p">프로젝트 사이의 일을 맡고, 자동으로 도는 일을 지켜봐요. 내 답이 필요할 때만 «오늘» 에 올라와요.</p>
      <button className="btn primary" data-ad-talk onClick={p.onTalk}>관리자에게 말하기</button>
      <div className="ad-t">
        {tile('board', '상황판', 'eye', () => p.openCtx())}
        {tile('routines', '루틴', 'cal', () => p.setModal('routines'), rt?.bad ?? 0, 'bad')}
        {tile('notify', '알림', 'bell', () => p.setModal('notify'), unread, bad ? 'bad' : '')}
        {tile('files', '볼트 파일', 'folder', () => p.sub('files'))}
        {tile('inbox', '정리 대기', 'inbox', () => p.sub('todo'), s.inbox)}
        {tile('clean', '대화 정리', 'trash', () => p.setModal('sessions'))}
        {tile('present', '보여 주기', 'eye', p.onPresent)}
        {tile('settings', '설정', 'gear', () => p.setModal('settings'))}
      </div>
      <div className="ad-c"><ContextLine open={p.openCtx} /></div>
      <AskStrip go={go} phone={phone} />
      <GoCtx.Provider value={go}><OrchTasks fromSid={p.sessionId} extra={<OrchTopics bot={bot} sessions={p.sessions} sessionId={p.sessionId} go={go} say={p.say} />} /></GoCtx.Provider>
      <section className="wg" data-g="ad-auto"><GroupHd name="자동으로 한 일"><span className="c">오늘 {today.length}건</span></GroupHd>
        {shown.map((x) => { const k = stateOf(x), b = s.bots.find((v) => v.id === x.botId); return <button key={x.id} className={`wr ${x.id === p.sessionId ? 'on' : ''}`} data-sid={x.id} data-state={k} onClick={() => go(x.botId, x.id)}><FolderBot color={b?.color ?? 'var(--t3)'} size={phone ? 24 : 18} mono mood="idle" /><span className="b"><span className="n el">{x.name}</span><span className={`st el k-${k}`}>{stateLine(x)}</span></span><time>{fmtTime(x.lastActivity)}</time></button> })}
        {auto.length ? null : <p className="ad-p">아직 자동으로 한 일이 없어요. 루틴을 만들면 여기에 남아요.</p>}
        {auto.length > shown.length || all ? <button className="wg-more" onClick={() => setAll(!all)}>{all ? '접기' : '지난 것도 보기'}</button> : null}</section>
      <BridgeRail active={p.peerId} onOpen={p.onPeer} phone={phone} />
      {p.usage}
      {phone ? <div className="ad-f sb-foot two">{p.foot}</div> : null}
    </div>
    {phone ? null : <div className="ad-f sb-foot two">{p.foot}</div>}
  </div>
}
