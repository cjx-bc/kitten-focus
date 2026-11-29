import type { AnimalId } from './model'

import angelCatStage3 from '../assets/ink/pets/angel-cat/stage-3.webp'
import balloonDogStage1 from '../assets/ink/pets/balloon-dog/stage-1.webp'
import balloonDogStage3 from '../assets/ink/pets/balloon-dog/stage-3.webp'
import blackCatCatalogS3 from '../assets/ink/pets/black-cat/catalog-s3.webp'
import blackCatSkinCowS3 from '../assets/ink/pets/black-cat/skin-cow-s3.webp'
import blackCatSkinSiameseS3 from '../assets/ink/pets/black-cat/skin-siamese-s3.webp'
import blackCatStage1 from '../assets/ink/pets/black-cat/stage-1.webp'
import blackCatStage2 from '../assets/ink/pets/black-cat/stage-2.webp'
import blackCatStage3 from '../assets/ink/pets/black-cat/stage-3.webp'
import blackCatStateRest from '../assets/ink/pets/black-cat/state-rest.webp'
import blackCatStateStrict from '../assets/ink/pets/black-cat/state-strict.webp'
import blackCatStateWin from '../assets/ink/pets/black-cat/state-win.webp'
import blackDragonStage1 from '../assets/ink/pets/black-dragon/stage-1.webp'
import blackDragonStage3 from '../assets/ink/pets/black-dragon/stage-3.webp'
import commonEggCrack from '../assets/ink/pets/common/egg-crack.webp'
import commonGhostFail from '../assets/ink/pets/common/ghost-fail.webp'
import flyingPigStage3 from '../assets/ink/pets/flying-pig/stage-3.webp'
import greenParrotStage3 from '../assets/ink/pets/green-parrot/stage-3.webp'
import lightDeerStage3 from '../assets/ink/pets/light-deer/stage-3.webp'
import orangeCatStage1 from '../assets/ink/pets/orange-cat/stage-1.webp'
import orangeCatStage3 from '../assets/ink/pets/orange-cat/stage-3.webp'
import patchBearStage1 from '../assets/ink/pets/patch-bear/stage-1.webp'
import patchBearStage3 from '../assets/ink/pets/patch-bear/stage-3.webp'
import pixelBirdStage1 from '../assets/ink/pets/pixel-bird/stage-1.webp'
import pixelBirdStage3 from '../assets/ink/pets/pixel-bird/stage-3.webp'
import whiteGooseStage1 from '../assets/ink/pets/white-goose/stage-1.webp'
import whiteGooseStage3 from '../assets/ink/pets/white-goose/stage-3.webp'
import yellowChickSkinChestnutS3 from '../assets/ink/pets/yellow-chick/skin-chestnut-s3.webp'
import yellowChickSkinSnowS3 from '../assets/ink/pets/yellow-chick/skin-snow-s3.webp'
import yellowChickStage3 from '../assets/ink/pets/yellow-chick/stage-3.webp'
import emptyNotebook from '../assets/ink/states/empty-notebook.webp'
import failMelt from '../assets/ink/states/fail-melt.webp'
import restTeacup from '../assets/ink/states/rest-teacup.webp'

export type PetStage = 'standby' | 1 | 2 | 3 | 'failed'
export type PetArtStage = PetStage | 'win' | 'rest' | 'strict'

export type PetArtVariant =
  | 'stage-1'
  | 'stage-1-shared'
  | 'stage-2'
  | 'stage-2-scaled'
  | 'stage-3'
  | 'skin-cow'
  | 'skin-siamese'
  | 'skin-chestnut'
  | 'skin-snow'
  | 'win'
  | 'rest'
  | 'strict'
  | 'failed'

export interface ResolvedPetArt {
  src: string
  scale: number
  variant: PetArtVariant
}

export interface ResolvePetArtOptions {
  strictMode?: boolean
}

export const STATE_ART = {
  restTeacup,
  failMelt,
  emptyNotebook,
  ghostFail: commonGhostFail,
} as const

export const BLACK_CAT_CATALOG_ART = blackCatCatalogS3

const STAGE_2_TRANSITION_SCALE = 0.78

const STAGE_3_ART: Record<AnimalId, string> = {
  'black-cat': blackCatStage3,
  'yellow-chick': yellowChickStage3,
  'white-goose': whiteGooseStage3,
  'orange-cat': orangeCatStage3,
  'pixel-bird': pixelBirdStage3,
  'patch-bear': patchBearStage3,
  'green-parrot': greenParrotStage3,
  'flying-pig': flyingPigStage3,
  'balloon-dog': balloonDogStage3,
  'light-deer': lightDeerStage3,
  'angel-cat': angelCatStage3,
  'black-dragon': blackDragonStage3,
}

const STAGE_1_ART: Record<AnimalId, { src: string; variant: 'stage-1' | 'stage-1-shared' }> = {
  'black-cat': { src: blackCatStage1, variant: 'stage-1' },
  'yellow-chick': { src: commonEggCrack, variant: 'stage-1' },
  'white-goose': { src: whiteGooseStage1, variant: 'stage-1' },
  'orange-cat': { src: orangeCatStage1, variant: 'stage-1' },
  'pixel-bird': { src: pixelBirdStage1, variant: 'stage-1' },
  'patch-bear': { src: patchBearStage1, variant: 'stage-1' },
  'green-parrot': { src: commonEggCrack, variant: 'stage-1-shared' },
  'flying-pig': { src: commonEggCrack, variant: 'stage-1-shared' },
  'balloon-dog': { src: balloonDogStage1, variant: 'stage-1' },
  'light-deer': { src: commonEggCrack, variant: 'stage-1-shared' },
  'angel-cat': { src: blackCatStage1, variant: 'stage-1-shared' },
  'black-dragon': { src: blackDragonStage1, variant: 'stage-1' },
}

function resolveAdultArt(animalId: AnimalId, skinId: string): { src: string; variant: PetArtVariant } {
  if (animalId === 'black-cat') {
    if (skinId === 'cow') return { src: blackCatSkinCowS3, variant: 'skin-cow' }
    if (skinId === 'siamese') return { src: blackCatSkinSiameseS3, variant: 'skin-siamese' }
  } else if (animalId === 'yellow-chick') {
    if (skinId === 'chestnut') return { src: yellowChickSkinChestnutS3, variant: 'skin-chestnut' }
    if (skinId === 'snow') return { src: yellowChickSkinSnowS3, variant: 'skin-snow' }
  }
  return { src: STAGE_3_ART[animalId] ?? blackCatStage3, variant: 'stage-3' }
}

function resolveBlackCatArt(
  stage: Exclude<PetArtStage, 'failed'>,
  skinId: string,
  strictMode: boolean,
): ResolvedPetArt {
  if (stage === 'strict' || (strictMode && (stage === 1 || stage === 2 || stage === 3))) {
    return { src: blackCatStateStrict, scale: 1, variant: 'strict' }
  }
  if (stage === 'win') return { src: blackCatStateWin, scale: 1, variant: 'win' }
  if (stage === 'rest') return { src: blackCatStateRest, scale: 1, variant: 'rest' }
  if (stage === 1) return { src: blackCatStage1, scale: 1, variant: 'stage-1' }
  if (stage === 2) return { src: blackCatStage2, scale: 1, variant: 'stage-2' }

  const adult = resolveAdultArt('black-cat', skinId)
  return { src: adult.src, scale: 1, variant: adult.variant }
}

/**
 * Resolves the Warm Ink transparent WebP sticker URL, render scale, and semantic variant
 * for any companion animal across standby, growth stages, skins, and state feedback.
 */
export function resolvePetArt(
  animalId: AnimalId,
  stage: PetArtStage,
  skinId = 'default',
  options?: ResolvePetArtOptions,
): ResolvedPetArt {
  if (stage === 'failed') {
    return { src: commonGhostFail, scale: 1, variant: 'failed' }
  }

  const safeAnimalId: AnimalId = animalId in STAGE_3_ART ? animalId : 'black-cat'
  const safeSkinId = skinId || 'default'

  if (safeAnimalId === 'black-cat') {
    return resolveBlackCatArt(stage, safeSkinId, Boolean(options?.strictMode))
  }

  if (stage === 1) {
    const s1 = STAGE_1_ART[safeAnimalId]
    return { src: s1.src, scale: 1, variant: s1.variant }
  }

  const adult = resolveAdultArt(safeAnimalId, safeSkinId)
  if (stage === 2) {
    return { src: adult.src, scale: STAGE_2_TRANSITION_SCALE, variant: 'stage-2-scaled' }
  }

  return { src: adult.src, scale: 1, variant: adult.variant }
}
