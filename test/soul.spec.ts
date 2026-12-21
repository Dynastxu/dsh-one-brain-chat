import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import {
  readSoulFile,
  SOUL_FILE_NAME,
  SOUL_MAX_BYTES,
  SoulCache,
  type SoulLoadResult,
  type SoulLogger,
} from '../src/soul.ts'

const testRoot = dirname(fileURLToPath(import.meta.url))
const tempDirs: string[] = []

async function makeTempDir(): Promise<string> {
  const dir = await mkdtemp(join(testRoot, '.soul-tmp-'))
  tempDirs.push(dir)
  return dir
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map(dir => rm(dir, { recursive: true, force: true })))
})

function createLogger() {
  const infos: string[] = []
  const warnings: Array<{ message: string; error?: unknown }> = []
  const logger: SoulLogger = {
    info(message) { infos.push(message) },
    warn(message, error) {
      warnings.push(error === undefined ? { message } : { message, error })
    },
  }
  return { logger, infos, warnings }
}

describe('readSoulFile', () => {
  it('reads only the root SOUL.md, strips a UTF-8 BOM, trims outer whitespace, and preserves body text', async () => {
    const parent = await makeTempDir()
    const child = join(parent, 'character')
    await mkdir(child)
    await writeFile(join(parent, SOUL_FILE_NAME), 'parent soul\n', 'utf8')
    await writeFile(join(parent, 'AGENTS.md'), 'parent agents\n', 'utf8')
    await writeFile(join(child, 'AGENTS.md'), 'child agents\n', 'utf8')
    await writeFile(join(child, 'CLAUDE.md'), 'child claude\n', 'utf8')
    const raw = '\uFEFF  # Character\n\nLine with {{literal}}.\n\n  '
    await writeFile(join(child, SOUL_FILE_NAME), raw, 'utf8')
    await expect(readSoulFile(child)).resolves.toEqual({
      kind: 'content',
      text: '# Character\n\nLine with {{literal}}.',
      bytes: Buffer.byteLength(raw, 'utf8'),
    })
  })

  it('does not search ancestors or nested directories, and never falls back to AGENTS.md or CLAUDE.md', async () => {
    const parent = await makeTempDir()
    const child = join(parent, 'character')
    const nested = join(child, 'nested')
    await mkdir(nested, { recursive: true })
    await writeFile(join(parent, SOUL_FILE_NAME), 'parent soul\n', 'utf8')
    await writeFile(join(child, 'AGENTS.md'), 'agents instructions\n', 'utf8')
    await writeFile(join(child, 'CLAUDE.md'), 'claude instructions\n', 'utf8')
    await writeFile(join(nested, SOUL_FILE_NAME), 'nested soul\n', 'utf8')
    await expect(readSoulFile(child)).resolves.toEqual({ kind: 'missing' })
    await expect(readSoulFile('')).resolves.toEqual({ kind: 'missing' })
    await expect(readSoulFile('   ')).resolves.toEqual({ kind: 'missing' })
  })

  it('treats missing, empty, BOM-only, and whitespace-only files as no soul', async () => {
    const dir = await makeTempDir()
    await expect(readSoulFile(dir)).resolves.toEqual({ kind: 'missing' })
    for (const contents of ['', '\uFEFF', ' \n\t\r\n']) {
      await writeFile(join(dir, SOUL_FILE_NAME), contents, 'utf8')
      await expect(readSoulFile(dir)).resolves.toEqual({ kind: 'empty' })
    }
    await rm(join(dir, SOUL_FILE_NAME))
    await expect(readSoulFile(dir)).resolves.toEqual({ kind: 'missing' })
  })

  it('accepts exactly 64 KiB and rejects larger files without returning partial content', async () => {
    const dir = await makeTempDir()
    const path = join(dir, SOUL_FILE_NAME)
    await writeFile(path, Buffer.alloc(SOUL_MAX_BYTES, 0x61))
    const exact = await readSoulFile(dir)
    expect(exact).toMatchObject({ kind: 'content', bytes: SOUL_MAX_BYTES })
    if (exact.kind !== 'content') throw new Error('expected content')
    expect(exact.text).toHaveLength(SOUL_MAX_BYTES)

    await writeFile(path, Buffer.alloc(SOUL_MAX_BYTES + 1, 0x62))
    await expect(readSoulFile(dir)).resolves.toEqual({ kind: 'too-large', bytes: SOUL_MAX_BYTES + 1 })

    const multibyte = '角'.repeat(21_846)
    await writeFile(path, multibyte, 'utf8')
    await expect(readSoulFile(dir)).resolves.toEqual({
      kind: 'too-large',
      bytes: Buffer.byteLength(multibyte, 'utf8'),
    })
  })

  it('reports a non-regular SOUL.md target as an error', async () => {
    const dir = await makeTempDir()
    await mkdir(join(dir, SOUL_FILE_NAME))
    const result = await readSoulFile(dir)
    expect(result.kind).toBe('error')
    if (result.kind === 'error') expect(result.error).toBeInstanceOf(Error)
  })
})

describe('SoulCache', () => {
  it('caches per Session key and reflects added, updated, empty, and deleted files', async () => {
    const first = await makeTempDir()
    const second = await makeTempDir()
    const { logger, infos, warnings } = createLogger()
    const cache = new SoulCache(logger)
    await cache.refresh('session-a', first)
    expect(cache.text('session-a')).toBeUndefined()
    expect(warnings).toEqual([])
    expect(infos).toEqual([])

    await writeFile(join(first, SOUL_FILE_NAME), 'first soul\n')
    await cache.refresh('session-a', first)
    expect(cache.text('session-a')).toBe('first soul')
    await cache.refresh('session-a', first)
    expect(cache.text('session-a')).toBe('first soul')
    expect(infos).toHaveLength(1)

    await writeFile(join(second, SOUL_FILE_NAME), 'second soul\n')
    await cache.refresh('session-b', second)
    expect(cache.text('session-a')).toBe('first soul')
    expect(cache.text('session-b')).toBe('second soul')

    await writeFile(join(first, SOUL_FILE_NAME), 'updated soul\n')
    await cache.refresh('session-a', first)
    expect(cache.text('session-a')).toBe('updated soul')
    expect(cache.text('session-b')).toBe('second soul')

    await writeFile(join(first, SOUL_FILE_NAME), ' \n\t ')
    await cache.refresh('session-a', first)
    expect(cache.text('session-a')).toBeUndefined()
    await cache.refresh('session-a', first)
    expect(cache.text('session-a')).toBeUndefined()

    await writeFile(join(first, SOUL_FILE_NAME), 'restored soul\n')
    await cache.refresh('session-a', first)
    expect(cache.text('session-a')).toBe('restored soul')
    await rm(join(first, SOUL_FILE_NAME))
    await cache.refresh('session-a', first)
    expect(cache.text('session-a')).toBeUndefined()
    expect(cache.text('session-b')).toBe('second soul')
    expect(warnings).toEqual([])
  })

  it('ignores oversized files without partial injection, warns once, and keeps the last known good soul', async () => {
    const dir = await makeTempDir()
    const path = join(dir, SOUL_FILE_NAME)
    const { logger, infos, warnings } = createLogger()
    const cache = new SoulCache(logger)
    await writeFile(path, Buffer.alloc(SOUL_MAX_BYTES + 1, 0x78))
    await cache.refresh('session', dir)
    expect(cache.text('session')).toBeUndefined()
    expect(warnings).toHaveLength(1)
    expect(warnings[0]?.message).toContain(SOUL_FILE_NAME)
    expect(warnings[0]?.message).toContain('上限')
    await cache.refresh('session', dir)
    expect(warnings).toHaveLength(1)

    await writeFile(path, 'good soul\n')
    await cache.refresh('session', dir)
    expect(cache.text('session')).toBe('good soul')
    await writeFile(path, 'x'.repeat(SOUL_MAX_BYTES + 5))
    await cache.refresh('session', dir)
    expect(cache.text('session')).toBe('good soul')
    expect(warnings).toHaveLength(2)
    await cache.refresh('session', dir)
    expect(warnings).toHaveLength(2)
    await writeFile(path, 'recovered soul\n')
    await cache.refresh('session', dir)
    expect(cache.text('session')).toBe('recovered soul')
    await writeFile(path, 'x'.repeat(SOUL_MAX_BYTES + 5))
    await cache.refresh('session', dir)
    expect(cache.text('session')).toBe('recovered soul')
    expect(warnings).toHaveLength(3)
    expect(infos).toHaveLength(2)
  })

  it('keeps the last known good soul on read errors, deduplicates warnings, and survives reader exceptions', async () => {
    const { logger, warnings } = createLogger()
    let mode: 'content' | 'error' | 'throw' = 'content'
    const reader = async (): Promise<SoulLoadResult> => {
      if (mode === 'content') return { kind: 'content', text: 'known good soul', bytes: 15 }
      if (mode === 'error') {
        const error = Object.assign(new Error('permission denied'), { code: 'EACCES' })
        return { kind: 'error', error }
      }
      throw new Error('reader exploded')
    }
    const cache = new SoulCache(logger, reader)
    await cache.refresh('session', '/character')
    expect(cache.text('session')).toBe('known good soul')
    mode = 'error'
    await cache.refresh('session', '/character')
    expect(cache.text('session')).toBe('known good soul')
    expect(warnings).toHaveLength(1)
    expect(warnings[0]?.message).toContain('继续使用上一次有效的角色设定')
    expect(warnings[0]?.error).toBeInstanceOf(Error)
    await cache.refresh('session', '/character')
    expect(warnings).toHaveLength(1)
    mode = 'throw'
    await cache.refresh('session', '/character')
    expect(cache.text('session')).toBe('known good soul')
    expect(warnings).toHaveLength(2)
    mode = 'content'
    await cache.refresh('session', '/character')
    expect(cache.text('session')).toBe('known good soul')
    mode = 'error'
    await cache.refresh('session', '/character')
    expect(cache.text('session')).toBe('known good soul')
    expect(warnings).toHaveLength(3)
  })

  it('clears the cached soul without warnings when the working directory is unavailable', async () => {
    const dir = await makeTempDir()
    const { logger, warnings } = createLogger()
    const cache = new SoulCache(logger)
    await writeFile(join(dir, SOUL_FILE_NAME), 'soul\n')
    await cache.refresh('session', dir)
    expect(cache.text('session')).toBe('soul')
    await cache.refresh('session', undefined)
    expect(cache.text('session')).toBeUndefined()
    await cache.refresh('session', '   ')
    expect(cache.text('session')).toBeUndefined()
    expect(warnings).toEqual([])
  })
})
