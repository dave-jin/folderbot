// TS 를 묶어 바로 돌린다 — 앱 빌드에는 들어가지 않는다
import { build } from 'esbuild'
import { mkdtempSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
const here = dirname(fileURLToPath(import.meta.url)), out = join(mkdtempSync(join(tmpdir(), 'fb-ak-')), 'run.mjs')
await build({ entryPoints: [join(here, 'run.ts')], outfile: out, bundle: true, platform: 'node', format: 'esm', target: 'node20', logLevel: 'error', banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" } })
await import(out)
