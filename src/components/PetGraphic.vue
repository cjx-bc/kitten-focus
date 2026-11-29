<script setup lang="ts">
import { computed, type CSSProperties } from 'vue'
import type { AnimalId } from '../domain/model'
import { getAnimalMeta, getSkinMeta } from '../domain/pet'
import { resolvePetArt, type PetArtStage } from '../domain/petArt'

const props = withDefaults(
  defineProps<{
    animalId?: AnimalId
    skinId?: string
    stage: PetArtStage
    size?: number
    bouncing?: boolean
    reducedMotion?: boolean
    strictMode?: boolean
  }>(),
  {
    animalId: 'black-cat',
    skinId: 'default',
    size: 132,
    bouncing: false,
    reducedMotion: false,
    strictMode: false,
  },
)

const skin = computed(() => getSkinMeta(props.animalId, props.skinId))
const animal = computed(() => getAnimalMeta(props.animalId))
const resolved = computed(() =>
  resolvePetArt(animal.value.id, props.stage, skin.value.id, { strictMode: props.strictMode }),
)

const stageLabel = computed(() => {
  if (props.stage === 'failed') return '翻车'
  if (props.stage === 'standby') return '待机'
  if (props.stage === 'win') return '庆祝'
  if (props.stage === 'rest') return '休息'
  if (props.stage === 'strict') return '监工'
  if (resolved.value.variant === 'strict') return `阶段${props.stage} · 监工`
  return `阶段${props.stage}`
})

const ariaLabel = computed(() => `${animal.value.name}（${stageLabel.value}）`)

const imgStyle = computed(
  () =>
    ({
      width: `${props.size}px`,
      height: `${props.size}px`,
      '--pet-scale': String(resolved.value.scale),
      ...(resolved.value.scale !== 1 ? { transform: `scale(${resolved.value.scale})` } : {}),
    }) as CSSProperties,
)
</script>

<template>
  <img
    :src="resolved.src"
    :width="size"
    :height="size"
    :alt="ariaLabel"
    :aria-label="ariaLabel"
    role="img"
    draggable="false"
    class="pet-img"
    :class="{ 'pet-bounce': bouncing && !reducedMotion, 'pet-reduced': reducedMotion }"
    :style="imgStyle"
    :data-animal-id="animal.id"
    :data-skin-id="skin.id"
    :data-stage="String(stage)"
    :data-art-variant="resolved.variant"
  />
</template>

<style scoped>
.pet-img {
  display: block;
  object-fit: contain;
  transform-origin: center bottom;
  transform: scale(var(--pet-scale, 1));
  user-select: none;
  -webkit-user-drag: none;
}
.pet-bounce {
  animation: pet-hop 320ms cubic-bezier(0.22, 1.35, 0.36, 1);
}
@keyframes pet-hop {
  0% {
    transform: translateY(0) scale(var(--pet-scale, 1), var(--pet-scale, 1));
  }
  30% {
    transform: translateY(4px) scale(calc(var(--pet-scale, 1) * 1.06), calc(var(--pet-scale, 1) * 0.92));
  }
  65% {
    transform: translateY(-14px) scale(calc(var(--pet-scale, 1) * 0.96), calc(var(--pet-scale, 1) * 1.06));
  }
  100% {
    transform: translateY(0) scale(var(--pet-scale, 1), var(--pet-scale, 1));
  }
}
.pet-reduced {
  animation: none !important;
  transition: none !important;
}
@media (prefers-reduced-motion: reduce) {
  .pet-bounce {
    animation: none !important;
  }
}
</style>
