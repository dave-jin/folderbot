import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import type { AddressInfo } from 'node:net'
import { afterEach, describe, expect, it } from 'vitest'
const req = createRequire(import.meta.url)
const { catchLogin, stopLogin } = req('../../desktop/loginCatch.js') as { catchLogin(p: number, s: string, ms?: number): Promise<{ ok: boolean; back?: string; own?: boolean }>; stopLogin(): void }
const STATE = 'state-0123456789abcdef'
const freePort = () => new Promise<number>((r) => { const s = createServer(); s.listen(0, '127.0.0.1', () => { const p = (s.address() as AddressInfo).port; s.close(() => r(p)) }) })
const hit = async (url: string) => { for (let i = 0; ; i++) { try { return await fetch(url) } catch (e) { if (i > 40) throw e; await new Promise((r) => setTimeout(r, 25)) } } }
afterEach(() => stopLogin())

describe('구글에서 돌아온 주소 받기 — 메인이 아닌 맥 (GC)', () => {
  it('state 가 맞는 주소 하나를 받아 그대로 넘기고 문을 닫는다', async () => {
    const p = await freePort(); const got = catchLogin(p, STATE)
    const r = await hit(`http://127.0.0.1:${p}/?state=${STATE}&code=abc`)
    expect(r.status).toBe(200); expect(await r.text()).toContain('Folder Bot 으로 돌아가세요')
    expect(await got).toEqual({ ok: true, back: `http://127.0.0.1:${p}/?state=${STATE}&code=abc` })
    await expect(fetch(`http://127.0.0.1:${p}/?state=${STATE}`)).rejects.toThrow()
  })
  it('state 가 다르면 받지 않고 계속 기다린다', async () => {
    const p = await freePort(); const got = catchLogin(p, STATE)
    expect((await hit(`http://127.0.0.1:${p}/?state=other&code=x`)).status).toBe(404)
    await hit(`http://127.0.0.1:${p}/?state=${STATE}&code=ok`)
    expect((await got).back).toContain('code=ok')
  })
  it('그 포트를 이미 쓰고 있으면(이 맥이 메인) 비켜선다', async () => {
    const s = createServer((_q, r) => r.end()); await new Promise<void>((r) => s.listen(0, '127.0.0.1', r))
    expect(await catchLogin((s.address() as AddressInfo).port, STATE)).toEqual({ ok: false, own: true })
    await new Promise((r) => s.close(r))
  })
  it('새로 시작하면 앞의 기다림은 끝난다 · 시간이 지나도 끝난다', async () => {
    const a = catchLogin(await freePort(), STATE); const b = catchLogin(await freePort(), STATE, 40)
    expect(await a).toEqual({ ok: false }); expect(await b).toEqual({ ok: false })
  })
  it('이상한 포트와 짧은 state 는 열지 않는다', async () => {
    expect(await catchLogin(80, STATE)).toEqual({ ok: false }); expect(await catchLogin(50000, 'x')).toEqual({ ok: false })
  })
})
