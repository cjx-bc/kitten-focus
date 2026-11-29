import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const INK_ROOT = path.resolve(process.cwd(), 'src/assets/ink')

const EXPECTED_PRODUCTION_FILES = [
  'backgrounds/farm-hill-bg.webp',
  'icons/feature/affection-heart.webp',
  'icons/feature/export-camera.webp',
  'icons/feature/lock-padlock.webp',
  'icons/feature/manual-pencil.webp',
  'icons/feature/study-shield.webp',
  'icons/nav/calendar.webp',
  'icons/nav/cat.webp',
  'icons/nav/focus.webp',
  'icons/nav/settings-paw.webp',
  'icons/nav/statistics.webp',
  'icons/white-noise/bird.webp',
  'icons/white-noise/fire.webp',
  'icons/white-noise/rain.webp',
  'icons/white-noise/stream.webp',
  'icons/white-noise/wave.webp',
  'pets/angel-cat/stage-3.webp',
  'pets/balloon-dog/stage-1.webp',
  'pets/balloon-dog/stage-3.webp',
  'pets/black-cat/catalog-s3.webp',
  'pets/black-cat/skin-cow-s3.webp',
  'pets/black-cat/skin-siamese-s3.webp',
  'pets/black-cat/stage-1.webp',
  'pets/black-cat/stage-2.webp',
  'pets/black-cat/stage-3.webp',
  'pets/black-cat/state-rest.webp',
  'pets/black-cat/state-strict.webp',
  'pets/black-cat/state-win.webp',
  'pets/black-dragon/stage-1.webp',
  'pets/black-dragon/stage-3.webp',
  'pets/common/egg-crack.webp',
  'pets/common/ghost-fail.webp',
  'pets/flying-pig/stage-3.webp',
  'pets/green-parrot/stage-3.webp',
  'pets/light-deer/stage-3.webp',
  'pets/orange-cat/stage-1.webp',
  'pets/orange-cat/stage-3.webp',
  'pets/patch-bear/stage-1.webp',
  'pets/patch-bear/stage-3.webp',
  'pets/pixel-bird/stage-1.webp',
  'pets/pixel-bird/stage-3.webp',
  'pets/white-goose/stage-1.webp',
  'pets/white-goose/stage-3.webp',
  'pets/yellow-chick/skin-chestnut-s3.webp',
  'pets/yellow-chick/skin-snow-s3.webp',
  'pets/yellow-chick/stage-3.webp',
  'states/empty-notebook.webp',
  'states/fail-melt.webp',
  'states/rest-teacup.webp',
] as const

function walkFiles(dir: string): string[] {
  const entries = fs.readdirSync(dir, { withFileTypes: true })
  const out: string[] = []
  for (const entry of entries) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...walkFiles(full))
    else if (entry.isFile()) out.push(full)
  }
  return out
}

describe('Warm Ink production WebP asset inventory', () => {
  it('bundles only the 49 production WebP assets totaling <= 600 KB in src/assets/ink/', () => {
    expect(fs.existsSync(INK_ROOT)).toBe(true)

    const files = walkFiles(INK_ROOT)
    const relative = files
      .map((f) => path.relative(INK_ROOT, f).replace(/\\/g, '/'))
      .sort()

    expect(relative).toHaveLength(49)
    expect(relative).toEqual([...EXPECTED_PRODUCTION_FILES].sort())
    expect(relative.every((p) => p.endsWith('.webp'))).toBe(true)
    expect(relative.some((p) => p.endsWith('-raw.webp'))).toBe(false)
    expect(relative.some((p) => p.includes('overlay-cat-stop'))).toBe(false)
    expect(relative.some((p) => p.startsWith('app-icon') || p.startsWith('qa') || p.startsWith('assets'))).toBe(false)

    const totalBytes = files.reduce((sum, f) => sum + fs.statSync(f).size, 0)
    expect(totalBytes).toBeGreaterThan(0)
    expect(totalBytes).toBeLessThanOrEqual(600 * 1024)
  })
})
