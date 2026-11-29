import { createSSRApp, h } from 'vue'
import { renderToString } from '@vue/server-renderer'
import { describe, expect, it } from 'vitest'
import { ANIMAL_IDS, type AnimalId } from '../src/domain/model'
import { STATE_ART, resolvePetArt } from '../src/domain/petArt'
import PetGraphic from '../src/components/PetGraphic.vue'

describe('12-animal Warm Ink asset resolver (petArt)', () => {
  it('exports valid state illustrations via STATE_ART', () => {
    expect(STATE_ART.restTeacup).toContain('states/rest-teacup.webp')
    expect(STATE_ART.failMelt).toContain('states/fail-melt.webp')
    expect(STATE_ART.emptyNotebook).toContain('states/empty-notebook.webp')
    expect(STATE_ART.ghostFail).toContain('pets/common/ghost-fail.webp')
  })

  it('resolves unique stage-3/standby WebP art for all 12 species and shared ghost-fail for failed', () => {
    const stage3Srcs = new Set<string>()
    const failedSrc = resolvePetArt('black-cat', 'failed').src
    expect(failedSrc).toContain('pets/common/ghost-fail.webp')

    for (const animalId of ANIMAL_IDS) {
      const s3 = resolvePetArt(animalId, 3)
      const sb = resolvePetArt(animalId, 'standby')
      const sf = resolvePetArt(animalId, 'failed')
      const sfStrict = resolvePetArt(animalId, 'failed', 'default', { strictMode: true })

      expect(s3.src).toContain(`pets/${animalId}/`)
      expect(s3.src).toMatch(/\.webp$/)
      expect(s3.scale).toBe(1)
      expect(sb).toEqual(s3)
      expect(sf).toEqual({ src: failedSrc, scale: 1, variant: 'failed' })
      expect(sfStrict).toEqual(sf)

      stage3Srcs.add(s3.src)
    }

    expect(stage3Srcs.size).toBe(12)
  })

  it('covers black-cat 3 stages, win/rest/strict states, strictMode override, and cow/siamese skins', () => {
    const s1 = resolvePetArt('black-cat', 1)
    const s2 = resolvePetArt('black-cat', 2)
    const s3 = resolvePetArt('black-cat', 3)
    const cow = resolvePetArt('black-cat', 3, 'cow')
    const siamese = resolvePetArt('black-cat', 'standby', 'siamese')
    const win = resolvePetArt('black-cat', 'win')
    const rest = resolvePetArt('black-cat', 'rest')
    const strict = resolvePetArt('black-cat', 'strict')

    expect(s1).toEqual({ src: expect.stringContaining('pets/black-cat/stage-1.webp'), scale: 1, variant: 'stage-1' })
    expect(s2).toEqual({ src: expect.stringContaining('pets/black-cat/stage-2.webp'), scale: 1, variant: 'stage-2' })
    expect(s3).toEqual({ src: expect.stringContaining('pets/black-cat/stage-3.webp'), scale: 1, variant: 'stage-3' })
    expect(cow).toEqual({ src: expect.stringContaining('pets/black-cat/skin-cow-s3.webp'), scale: 1, variant: 'skin-cow' })
    expect(siamese).toEqual({
      src: expect.stringContaining('pets/black-cat/skin-siamese-s3.webp'),
      scale: 1,
      variant: 'skin-siamese',
    })
    expect(win).toEqual({ src: expect.stringContaining('pets/black-cat/state-win.webp'), scale: 1, variant: 'win' })
    expect(rest).toEqual({ src: expect.stringContaining('pets/black-cat/state-rest.webp'), scale: 1, variant: 'rest' })
    expect(strict).toEqual({ src: expect.stringContaining('pets/black-cat/state-strict.webp'), scale: 1, variant: 'strict' })

    // strictMode option switches stages 1, 2, 3 of black-cat to state-strict, but NOT standby or failed
    for (const stage of [1, 2, 3] as const) {
      expect(resolvePetArt('black-cat', stage, 'cow', { strictMode: true })).toEqual(strict)
    }
    expect(resolvePetArt('black-cat', 'standby', 'cow', { strictMode: true })).toEqual(cow)
  })

  it('resolves yellow-chick egg-crack stage 1, 0.78-scaled skin-aware stage 2, and chestnut/snow stage 3', () => {
    const eggSrc = resolvePetArt('yellow-chick', 1)
    expect(eggSrc).toEqual({
      src: expect.stringContaining('pets/common/egg-crack.webp'),
      scale: 1,
      variant: 'stage-1',
    })

    const defS3 = resolvePetArt('yellow-chick', 3, 'default')
    const chestS3 = resolvePetArt('yellow-chick', 'standby', 'chestnut')
    const snowS3 = resolvePetArt('yellow-chick', 3, 'snow')
    expect(defS3).toEqual({ src: expect.stringContaining('pets/yellow-chick/stage-3.webp'), scale: 1, variant: 'stage-3' })
    expect(chestS3).toEqual({
      src: expect.stringContaining('pets/yellow-chick/skin-chestnut-s3.webp'),
      scale: 1,
      variant: 'skin-chestnut',
    })
    expect(snowS3).toEqual({
      src: expect.stringContaining('pets/yellow-chick/skin-snow-s3.webp'),
      scale: 1,
      variant: 'skin-snow',
    })

    const defS2 = resolvePetArt('yellow-chick', 2, 'default')
    const chestS2 = resolvePetArt('yellow-chick', 2, 'chestnut')
    const snowS2 = resolvePetArt('yellow-chick', 2, 'snow')
    expect(defS2).toEqual({ src: defS3.src, scale: 0.78, variant: 'stage-2-scaled' })
    expect(chestS2).toEqual({ src: chestS3.src, scale: 0.78, variant: 'stage-2-scaled' })
    expect(snowS2).toEqual({ src: snowS3.src, scale: 0.78, variant: 'stage-2-scaled' })
  })

  it('resolves stage 1 (dedicated & D4 shared) and 0.78-scaled stage 2 for the remaining 10 species', () => {
    const dedicatedS1: AnimalId[] = [
      'white-goose',
      'orange-cat',
      'pixel-bird',
      'patch-bear',
      'balloon-dog',
      'black-dragon',
    ]
    const eggSharedS1: AnimalId[] = ['green-parrot', 'flying-pig', 'light-deer']

    const commonEgg = resolvePetArt('yellow-chick', 1).src
    const blackCatS1 = resolvePetArt('black-cat', 1).src

    for (const id of dedicatedS1) {
      const s1 = resolvePetArt(id, 1)
      expect(s1.src).toContain(`pets/${id}/stage-1.webp`)
      expect(s1.scale).toBe(1)
      expect(s1.variant).toBe('stage-1')
    }

    for (const id of eggSharedS1) {
      const s1 = resolvePetArt(id, 1)
      expect(s1.src).toBe(commonEgg)
      expect(s1.scale).toBe(1)
      expect(s1.variant).toBe('stage-1-shared')
    }

    const angelS1 = resolvePetArt('angel-cat', 1)
    expect(angelS1.src).toBe(blackCatS1)
    expect(angelS1.scale).toBe(1)
    expect(angelS1.variant).toBe('stage-1-shared')

    const nonCatIds = ANIMAL_IDS.filter((id) => id !== 'black-cat')
    for (const id of nonCatIds) {
      const s2 = resolvePetArt(id, 2)
      const s3 = resolvePetArt(id, 3)
      expect(s2.src).toBe(s3.src)
      expect(s2.scale).toBe(0.78)
      expect(s2.variant).toBe('stage-2-scaled')

      // strictMode does not turn non-black-cat species into black-cat strict art
      expect(resolvePetArt(id, 2, 'default', { strictMode: true })).toEqual(s2)
      expect(resolvePetArt(id, 'win')).toEqual(s3)
      expect(resolvePetArt(id, 'rest')).toEqual(s3)
      expect(resolvePetArt(id, 'strict')).toEqual(s3)
    }
  })
})

describe('PetGraphic Warm Ink WebP component', () => {
  it('renders <img> with draggable="false", semantic attributes, skins, and accurate aria-label across stages', async () => {
    const chickHtml = await renderToString(
      createSSRApp({
        render: () => h(PetGraphic, { animalId: 'yellow-chick', skinId: 'chestnut', stage: 'standby', size: 92 }),
      }),
    )
    expect(chickHtml).toMatch(/^<img\b/)
    expect(chickHtml).not.toContain('<svg')
    expect(chickHtml).toContain('draggable="false"')
    expect(chickHtml).toContain('role="img"')
    expect(chickHtml).toContain('aria-label="小黄鸡（待机）"')
    expect(chickHtml).toContain('data-animal-id="yellow-chick"')
    expect(chickHtml).toContain('data-skin-id="chestnut"')
    expect(chickHtml).toContain('data-stage="standby"')
    expect(chickHtml).toContain('data-art-variant="skin-chestnut"')
    expect(chickHtml).toContain('pets/yellow-chick/skin-chestnut-s3.webp')
    expect(chickHtml).toContain('width="92"')
    expect(chickHtml).toContain('height="92"')

    const dogFailedHtml = await renderToString(
      createSSRApp({
        render: () => h(PetGraphic, { animalId: 'balloon-dog', stage: 'failed' }),
      }),
    )
    expect(dogFailedHtml).toContain('aria-label="气球小狗（翻车）"')
    expect(dogFailedHtml).toContain('data-art-variant="failed"')
    expect(dogFailedHtml).toContain('pets/common/ghost-fail.webp')

    const dragonHtml = await renderToString(
      createSSRApp({
        render: () => h(PetGraphic, { animalId: 'black-dragon', stage: 3 }),
      }),
    )
    expect(dragonHtml).toContain('aria-label="小黑龙（阶段3）"')
    expect(dragonHtml).toContain('data-art-variant="stage-3"')
    expect(dragonHtml).toContain('pets/black-dragon/stage-3.webp')
  })

  it('supports win/rest/strict states, strictMode override on black-cat, stage-2 0.78 scale, and bounce/reduced-motion classes', async () => {
    const winHtml = await renderToString(
      createSSRApp({ render: () => h(PetGraphic, { animalId: 'black-cat', stage: 'win' }) }),
    )
    expect(winHtml).toContain('pets/black-cat/state-win.webp')
    expect(winHtml).toContain('aria-label="小黑猫（庆祝）"')
    expect(winHtml).toContain('data-art-variant="win"')

    const restHtml = await renderToString(
      createSSRApp({ render: () => h(PetGraphic, { animalId: 'black-cat', stage: 'rest' }) }),
    )
    expect(restHtml).toContain('pets/black-cat/state-rest.webp')
    expect(restHtml).toContain('aria-label="小黑猫（休息）"')
    expect(restHtml).toContain('data-art-variant="rest"')

    const strictHtml = await renderToString(
      createSSRApp({ render: () => h(PetGraphic, { animalId: 'black-cat', stage: 2, strictMode: true }) }),
    )
    expect(strictHtml).toContain('pets/black-cat/state-strict.webp')
    expect(strictHtml).toContain('data-art-variant="strict"')
    expect(strictHtml).toContain('监工')

    const gooseS2Html = await renderToString(
      createSSRApp({ render: () => h(PetGraphic, { animalId: 'white-goose', stage: 2, bouncing: true }) }),
    )
    expect(gooseS2Html).toContain('pets/white-goose/stage-3.webp')
    expect(gooseS2Html).toContain('data-art-variant="stage-2-scaled"')
    expect(gooseS2Html).toContain('scale(0.78)')
    expect(gooseS2Html).toContain('pet-bounce')
    expect(gooseS2Html).not.toContain('pet-reduced')

    const reducedHtml = await renderToString(
      createSSRApp({
        render: () => h(PetGraphic, { animalId: 'black-cat', stage: 2, bouncing: true, reducedMotion: true }),
      }),
    )
    expect(reducedHtml).toContain('pets/black-cat/stage-2.webp')
    expect(reducedHtml).toContain('data-art-variant="stage-2"')
    expect(reducedHtml).not.toContain('scale(0.78)')
    expect(reducedHtml).not.toContain('pet-bounce')
    expect(reducedHtml).toContain('pet-reduced')
  })
})
