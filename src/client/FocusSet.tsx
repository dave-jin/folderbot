import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useStore } from './store'
import { api } from './api'
import { Modal, Seg, Sw } from './Modal'
import { Icon } from './FolderBot'
import { player, type Bed } from './focusSound'
import { ENDS, RESTS, TICKS, type AskLevel, type FocusCfg } from '../core/focusCfg'
import type { Say } from './Sheets'

/** 포커스 모드 설정 창 (FM · 2026-12-27 · 시안의 «포커스 설정» 장면 그대로). 값은 호스트에 하나라 어느 화면에서 고쳐도 같다. */
type Put = (p: Partial<FocusCfg>) => void
/** 누른 값을 화면에 먼저 세우고 보낸다 — 빨리 여러 번 눌러도 한 번씩 다 센다 */
export function useFocusCfg(say: Say): [FocusCfg, Put] {
  const { s, dispatch } = useStore(), cur = useRef(s.focusCfg); cur.current = s.focusCfg
  return [s.focusCfg, (p) => {
    const was = cur.current; cur.current = { ...was, ...p }; dispatch({ type: 'frame', f: { ev: 'focuscfg', cfg: cur.current } })
    void api('/focus', { body: { act: 'cfg', cfg: p } }).catch(() => { dispatch({ type: 'frame', f: { ev: 'focuscfg', cfg: was } }); say('설정을 저장하지 못했어요') })
  }]
}
/** − 값 + */
export function Step({ v, unit, by = 1, min, max, set, label }: { v: number; unit: string; by?: number; min: number; max: number; set: (n: number) => void; label: string }) {
  const to = (d: number) => set(Math.min(max, Math.max(min, d > 0 ? Math.floor(v / by) * by + by : Math.ceil(v / by) * by - by)))
  return <span className="fo-stp num" role="group" aria-label={label}><button type="button" onClick={() => to(-1)} disabled={v <= min} aria-label={`${label} 줄이기`}>−</button><span>{v}{unit}</span><button type="button" onClick={() => to(1)} disabled={v >= max} aria-label={`${label} 늘리기`}>+</button></span>
}

export function LenPick({ v, set }: { v: number; set: (n: number) => void }) {
  return <><Seg label="집중 시간" value={String(v)} options={[['25', '25'], ['45', '45'], ['50', '50']]} onChange={(x) => set(Number(x))} /><Step label="집중 시간" v={v} unit="분" by={5} min={5} max={120} set={set} /></>
}

/** 들어 보기 — 이어지는 소리는 4초만. 집중하는 중이면 끝나고 하던 소리로 돌아간다 */
function useHear(vol: number): { bed: (k: Bed) => void; once: (f: () => void) => void } {
  useEffect(() => () => player.unhear(), [])
  return {
    bed: (k) => { player.wake(); player.vol(vol); player.hear(k) },
    once: (f) => { player.wake(); player.vol(vol); f() }
  }
}
function Vol({ cfg, put }: { cfg: FocusCfg; put: Put }) {
  const [v, setV] = useState(cfg.vol); useEffect(() => setV(cfg.vol), [cfg.vol])
  const save = () => { if (v !== cfg.vol) put({ vol: v }) }
  return <><Icon n="snd" size={16} /><input type="range" min={0} max={100} value={v} onChange={(e) => { const n = Number(e.target.value); setV(n); player.vol(n) }} onPointerUp={save} onKeyUp={save} onBlur={save} aria-label="음량" /><span className="num fo-pc">{v}%</span></>
}
const Pick = <T extends string>({ l, v, set, label }: { l: [T, string][]; v: T; set: (v: T) => void; label: string }) => <select className="ssel" aria-label={label} value={v} onChange={(e) => set(e.target.value as T)}>{l.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
/** 시작 창의 소리 줄 — 고르면 바로 들려준다 */
export function TickPick({ cfg, put }: { cfg: FocusCfg; put: Put }) {
  const hear = useHear(cfg.vol)
  return <><Pick label="집중하는 동안 나는 소리" l={TICKS} v={cfg.tick} set={(tick) => { put({ tick }); hear.bed(tick) }} /><button type="button" className="btn sm" onClick={() => hear.bed(cfg.tick)} disabled={cfg.tick === 'none'}><Icon n="play" size={12} />들어 보기</button><Vol cfg={cfg} put={put} /></>
}

const ASK: Record<AskLevel, string> = { soft: '맨 위 한 줄만 보여요', ask: '지금 하는 일을 매번 보여 주고 물어요', hard: '이유를 한 줄 적어야 넘어가요' }
export function FocusSet({ onClose, say }: { onClose: () => void; say: Say }) {
  const [c, put] = useFocusCfg(say), hear = useHear(c.vol)
  const R = (t: string, d: string, x: ReactNode) => <div className="setr" data-t={t}><span className="tx"><span className="t">{t}</span>{d ? <span className="d">{d}</span> : null}</span><span className="c">{x}</span></div>
  const H = (t: string, f: () => void, off = false) => <button type="button" className="btn sm" onClick={f} disabled={off} aria-label={`${t} 듣기`}><Icon n="play" size={12} />듣기</button>
  const G = (t: string) => <div className="sgrp"><span>{t}</span></div>
  return <Modal size="m" cls="fo-set" title="포커스 모드 설정" onClose={onClose}>
    {G('시간')}
    {R('집중', '', <LenPick v={c.len} set={(len) => put({ len })} />)}
    {R('짧은 휴식', '', <Step label="짧은 휴식" v={c.rest} unit="분" min={1} max={30} set={(rest) => put({ rest })} />)}
    {R('긴 휴식', `${c.every}번 집중할 때마다`, <><Step label="긴 휴식까지" v={c.every} unit="번" min={2} max={8} set={(every) => put({ every })} /><Step label="긴 휴식" v={c.long} unit="분" by={5} min={5} max={60} set={(long) => put({ long })} /></>)}
    {R('시간이 끝나면', '', <Seg label="시간이 끝나면" value={c.end} options={[['rest', '저절로 쉬기'], ['count', '계속 세기'], ['ask', '물어보기']]} onChange={(end) => put({ end })} />)}
    {R('쉬고 나면 저절로 다시 집중', '긴 휴식 뒤에는 멈춰요', <Sw on={c.auto} label="쉬고 나면 저절로 다시 집중" flip={() => put({ auto: !c.auto })} />)}
    {G('되묻기')}
    {R('다른 폴더로 갈 때', ASK[c.ask], <Seg label="다른 폴더로 갈 때" value={c.ask} options={[['soft', '조용히'], ['ask', '되묻기'], ['hard', '단단히']]} onChange={(ask) => put({ ask })} />)}
    {R('들르는 시간', '지나면 한 번 더 알려 줘요', <Step label="들르는 시간" v={c.visit} unit="분" min={1} max={30} set={(visit) => put({ visit })} />)}
    {G('소리')}
    {R('음량', '', <Vol cfg={c} put={put} />)}
    {R('집중하는 동안', '회의 시간과 마이크를 쓰는 동안에는 저절로 꺼져요', <><Pick label="집중하는 동안" l={TICKS} v={c.tick} set={(tick) => { put({ tick }); hear.bed(tick) }} />{H('집중하는 동안', () => hear.bed(c.tick), c.tick === 'none')}</>)}
    {R('끝나기 전에 알리기', c.pre ? '작은 종 한 번' : '알리지 않아요', <><Step label="끝나기 전에 알리기" v={c.pre} unit="분 전" min={0} max={5} set={(pre) => put({ pre })} />{H('끝나기 전에 알리기', () => hear.once(() => player.once('bell')))}</>)}
    {R('끝날 때', '', <><Pick label="끝날 때" l={ENDS} v={c.fin} set={(fin) => { put({ fin }); hear.once(() => player.end(fin)) }} />{H('끝날 때', () => hear.once(() => player.end(c.fin)), c.fin === 'none')}</>)}
    {R('쉬는 동안', '', <><Pick label="쉬는 동안" l={RESTS} v={c.restS} set={(restS) => { put({ restS }); hear.bed(restS) }} />{H('쉬는 동안', () => hear.bed(c.restS), c.restS === 'none')}</>)}
    {R('10분마다 짧은 소리', '지금 하는 일을 떠올리게 해요', <><Sw on={c.pulse} label="10분마다 짧은 소리" flip={() => put({ pulse: !c.pulse })} />{H('10분마다 짧은 소리', () => hear.once(() => player.once('nudge')))}</>)}
    {G('알림과 표시')}
    {R('다른 봇 소식 모아 두기', '일정 알림과 장애는 바로 알려요', <Sw on={c.hold} label="다른 봇 소식 모아 두기" flip={() => put({ hold: !c.hold })} />)}
    {R('메뉴 막대에 하는 일과 남은 시간', '포커스 모드일 때만 보여요', <Sw on={c.menu} label="메뉴 막대에 하는 일과 남은 시간" flip={() => put({ menu: !c.menu })} />)}
  </Modal>
}
