import { useEffect, useRef, useState } from 'react'
import { Icon } from './FolderBot'
import { Float, anchorOf, type Anchor } from './Float'

/**
 * 섹션 머리 (TD · 2026-12-26 Dave «섹션 기능 추가(Things 처럼)») — 플래너의 폴더 묶음과 폴더의 할 일 칸이 같이 쓴다.
 * 섹션은 todo.md 의 `## 제목` 그대로다. 지워도 그 안의 할 일은 남아 섹션 없는 자리로 간다.
 * 차례는 메뉴의 위로 · 아래로로 바꾼다(폰에서도 된다).
 */
export type SecAct = (body: Record<string, unknown>, msg: string) => Promise<unknown>
export function SecHead({ name, n, secs, phone, on, toggle, act }: { name: string; n: number; /** 이 폴더의 섹션들 — 파일 차례 */ secs: string[]; phone?: boolean; /** 접을 수 있는 자리면 펴졌는지 */ on?: boolean; toggle?: () => void; act: SecAct }) {
  const [at, setAt] = useState<Anchor | null>(null), [edit, setEdit] = useState<string | null>(null), i = secs.indexOf(name), out = useRef(false)
  const save = () => { if (out.current || edit === null) return; out.current = true; const v = edit.trim(); setEdit(null); if (v && v !== name) void act({ act: 'section-name', from: name, name: v }, '섹션 이름을 바꿨어요') }
  const run = (f: () => void) => () => { setAt(null); f() }, move = (before: string | null) => run(() => void act({ act: 'section-move', name, before }, '섹션을 옮겼어요'))
  const start = () => { out.current = false; setEdit(name) }
  return <div className="sech2" data-sec={name}>
    {edit !== null ? <input autoFocus value={edit} aria-label="섹션 이름" onFocus={(e) => e.target.select()} onChange={(e) => setEdit(e.target.value)} onBlur={save} onKeyDown={(e) => { if (e.nativeEvent.isComposing) return; if (e.key === 'Enter') save(); if (e.key === 'Escape') { e.stopPropagation(); out.current = true; setEdit(null) } }} />
      : <button className="t" onClick={toggle} onDoubleClick={toggle ? undefined : start} aria-expanded={toggle ? on : undefined}>{toggle ? <Icon n={on ? 'chevd' : 'chev'} size={10} /> : null}<b>{name}</b>{n ? <span>{n}</span> : null}</button>}
    <button className="ib op" title="섹션 메뉴" aria-label={`«${name}» 섹션 메뉴`} aria-expanded={!!at} onClick={(e) => setAt(at ? null : anchorOf(e.currentTarget, { right: true }))}><Icon n="more" size={phone ? 18 : 14} /></button>
    {at ? <Float at={at} onClose={() => setAt(null)} className="menu" width={180}>
      <button onClick={run(start)}><Icon n="edit" size={13} />이름 바꾸기</button>
      {i > 0 ? <button onClick={move(secs[i - 1])}><Icon n="chevu" size={13} />위로</button> : null}
      {i >= 0 && i < secs.length - 1 ? <button onClick={move(secs[i + 2] ?? null)}><Icon n="chevd" size={13} />아래로</button> : null}
      <button className="warn" onClick={run(() => void act({ act: 'section-drop', name }, n ? '섹션을 지웠어요. 할 일은 그대로 있어요' : '섹션을 지웠어요'))}><Icon n="trash" size={13} />섹션 지우기</button>
    </Float> : null}
  </div>
}
/** 섹션 추가 — 누르면 그 자리에서 이름을 적는다. `now` 면 처음부터 적는 칸이다 */
export function SecAdd({ have, act, now, done }: { have: string[]; act: SecAct; now?: boolean; done?: () => void }) {
  const [v, setV] = useState<string | null>(now ? '' : null), out = useRef(false); useEffect(() => { if (v === null) out.current = false }, [v])
  const end = () => { setV(null); done?.() }
  const save = () => { if (out.current || v === null) return; out.current = true; const n = v.trim(); end(); if (n && !have.includes(n)) void act({ act: 'section-add', name: n }, `«${n}» 섹션을 만들었어요`) }
  return v === null ? <button className="secadd" onClick={() => setV('')}><Icon n="plus" size={12} />섹션 추가</button>
    : <div className="sech2 new"><input autoFocus value={v} placeholder="섹션 이름" aria-label="새 섹션 이름" onChange={(e) => setV(e.target.value)} onBlur={save} onKeyDown={(e) => { if (e.nativeEvent.isComposing) return; if (e.key === 'Enter') save(); if (e.key === 'Escape') { e.stopPropagation(); out.current = true; end() } }} /></div>
}
