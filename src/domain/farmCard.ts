import { duration } from './dates'
import { roundedRectPath } from './canvasShapes'
import { layoutFarmHillside } from './farmLayout'
import type { AnimalId } from './model'
import type { WeekFarmSlice } from './pet'
import { resolvePetArt, STATE_ART } from './petArt'
import farmHillBg from '../assets/ink/backgrounds/farm-hill-bg.webp'

const CARD_WIDTH = 1080
const CARD_HEIGHT = 1350
const DEFAULT_IMAGE_TIMEOUT_MS = 2500
const JSDOM_IMAGE_TIMEOUT_MS = 40

const BG_PAPER = '#FAF8F4'
const BG_PAPER_DEEP = '#F3EFE8'
const SURFACE_CARD = '#FFFFFF'
const SURFACE_SOFT = '#EFECE5'
const HILL_NEAR = '#E7E2D8'
const INK_PRIMARY = '#1E1D1B'
const INK_SECONDARY = '#6E6A63'
const INK_SECONDARY_SURFACE = '#5E5A53'
const INK_LINE = 'rgba(30, 29, 27, 0.10)'
const FRAME_LINE = 'rgba(30, 29, 27, 0.12)'
const ACCENT_VERMILION = '#E84D38'

function parseYmd(dateStr: string): [number, number, number] {
  const [y, m, d] = dateStr.split('-').map(Number)
  return [y || 2026, m || 1, d || 1]
}

/** Formats a natural week Monday..Sunday range concisely per docs/ux-spec.md §5.5.2. */
export function formatWeekRangeLabel(weekStartDate: string, weekEndDate: string): string {
  const [y1, m1, d1] = parseYmd(weekStartDate)
  const [y2, m2, d2] = parseYmd(weekEndDate)
  if (y1 !== y2) return `${y1} 年 ${m1} 月 ${d1} 日–${y2} 年 ${m2} 月 ${d2} 日`
  if (m1 === m2) return `${m1} 月 ${d1} 日–${d2} 日`
  return `${m1} 月 ${d1} 日–${m2} 月 ${d2} 日`
}

/**
 * Loads an image without rejecting or hanging in headless/jsdom environments
 * where `Image` is missing or `onload` never fires.
 */
export function loadImageSafe(
  src: string,
  timeoutMs = DEFAULT_IMAGE_TIMEOUT_MS,
): Promise<HTMLImageElement | null> {
  if (!src || typeof Image === 'undefined') {
    return Promise.resolve(null)
  }

  const isJsdom = typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent ?? '')
  const effectiveTimeout = isJsdom ? Math.min(timeoutMs, JSDOM_IMAGE_TIMEOUT_MS) : timeoutMs

  return new Promise((resolve) => {
    let img: HTMLImageElement
    try {
      img = new Image()
    } catch {
      resolve(null)
      return
    }

    let settled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const finish = (result: HTMLImageElement | null) => {
      if (settled) return
      settled = true
      if (timer !== undefined) clearTimeout(timer)
      img.onload = null
      img.onerror = null
      resolve(result)
    }

    timer = setTimeout(() => finish(null), effectiveTimeout)
    img.onload = () => finish(img)
    img.onerror = () => finish(null)

    try {
      img.src = src
    } catch {
      finish(null)
      return
    }

    if (img.complete && img.naturalWidth > 0) {
      finish(img)
    }
  })
}

async function preloadImageMap(
  urls: readonly string[],
  canDrawImages: boolean,
): Promise<Map<string, HTMLImageElement>> {
  const map = new Map<string, HTMLImageElement>()
  if (!canDrawImages || typeof Image === 'undefined') return map

  const unique = [...new Set(urls.filter(Boolean))]
  const loaded = await Promise.all(unique.map(async (src) => [src, await loadImageSafe(src)] as const))
  for (const [src, img] of loaded) {
    if (img) map.set(src, img)
  }
  return map
}

function drawFallbackHillside(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  // Warm sky sun accent
  ctx.save()
  ctx.beginPath()
  ctx.arc(x + w * 0.66, y + h * 0.18, 28, 0, Math.PI * 2)
  ctx.fillStyle = ACCENT_VERMILION
  ctx.fill()

  // Far hill
  ctx.beginPath()
  ctx.moveTo(x, y + h * 0.56)
  ctx.quadraticCurveTo(x + w * 0.3, y + h * 0.44, x + w * 0.62, y + h * 0.54)
  ctx.quadraticCurveTo(x + w * 0.84, y + h * 0.46, x + w, y + h * 0.52)
  ctx.lineTo(x + w, y + h)
  ctx.lineTo(x, y + h)
  ctx.closePath()
  ctx.fillStyle = BG_PAPER_DEEP
  ctx.fill()
  ctx.strokeStyle = INK_SECONDARY
  ctx.lineWidth = 2.5
  ctx.stroke()

  // Mid hill
  ctx.beginPath()
  ctx.moveTo(x, y + h * 0.72)
  ctx.quadraticCurveTo(x + w * 0.45, y + h * 0.58, x + w, y + h * 0.69)
  ctx.lineTo(x + w, y + h)
  ctx.lineTo(x, y + h)
  ctx.closePath()
  ctx.fillStyle = SURFACE_SOFT
  ctx.fill()
  ctx.strokeStyle = INK_PRIMARY
  ctx.lineWidth = 2.5
  ctx.stroke()

  // Foreground slope
  ctx.beginPath()
  ctx.moveTo(x, y + h * 0.82)
  ctx.quadraticCurveTo(x + w * 0.35, y + h * 0.75, x + w, y + h * 0.86)
  ctx.lineTo(x + w, y + h)
  ctx.lineTo(x, y + h)
  ctx.closePath()
  ctx.fillStyle = HILL_NEAR
  ctx.fill()
  ctx.strokeStyle = INK_PRIMARY
  ctx.lineWidth = 2.5
  ctx.stroke()
  ctx.restore()
}

function drawFallbackInkMarker(
  ctx: CanvasRenderingContext2D,
  size: number,
  animalId: AnimalId,
): void {
  const r = size * 0.32
  const isDarkCoat =
    animalId === 'black-cat' ||
    animalId === 'patch-bear' ||
    animalId === 'flying-pig' ||
    animalId === 'angel-cat' ||
    animalId === 'black-dragon'

  // Soft ground shadow
  ctx.beginPath()
  ctx.ellipse(0, r * 0.92, r * 0.85, r * 0.24, 0, 0, Math.PI * 2)
  ctx.fillStyle = 'rgba(30, 29, 27, 0.12)'
  ctx.fill()

  // Round dango body
  ctx.beginPath()
  ctx.arc(0, 0, r, 0, Math.PI * 2)
  ctx.fillStyle = isDarkCoat ? INK_PRIMARY : SURFACE_CARD
  ctx.fill()
  ctx.strokeStyle = INK_PRIMARY
  ctx.lineWidth = 3
  ctx.stroke()

  // Subtle vermilion collar/scarf accent dot
  ctx.beginPath()
  ctx.arc(0, r * 0.45, r * 0.18, 0, Math.PI * 2)
  ctx.fillStyle = ACCENT_VERMILION
  ctx.fill()
}

/**
 * Renders the Warm Ink Weekly Farm check-in PNG card onto `canvas` and returns a `image/png` data URL.
 * Loads `farm-hill-bg.webp` and resolved animal WebP stickers asynchronously when running in a browser,
 * and falls back cleanly to Warm Ink hillside arcs and ink markers in headless/no-image environments.
 */
export async function renderWeeklyFarmCard(
  canvas: HTMLCanvasElement,
  slice: WeekFarmSlice,
): Promise<string> {
  canvas.width = CARD_WIDTH
  canvas.height = CARD_HEIGHT

  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('无法初始化画布导出环境')

  const pad = 64
  const contentW = CARD_WIDTH - pad * 2
  const fontSans = '-apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", sans-serif'
  const fontNum = `Nunito, ${fontSans}`

  // Warm-paper canvas (#FAF8F4)
  ctx.fillStyle = BG_PAPER
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT)

  // Header
  ctx.fillStyle = INK_PRIMARY
  ctx.textBaseline = 'top'
  ctx.textAlign = 'left'
  ctx.font = `750 48px ${fontSans}`
  ctx.fillText('一周农场', pad, 44)

  const [y1] = parseYmd(slice.weekStartDate)
  const [y2] = parseYmd(slice.weekEndDate)
  const weekRangeText = formatWeekRangeLabel(slice.weekStartDate, slice.weekEndDate)
  ctx.fillStyle = INK_SECONDARY
  ctx.font = `500 26px ${fontSans}`
  ctx.fillText(y1 !== y2 ? weekRangeText : `${y1} 年 · ${weekRangeText}`, pad, 104)

  // Pure-white stat cards (#FFFFFF) with subtle ink border
  const cardTop = 156
  const cardGap = 24
  const cardW = (contentW - cardGap) / 2
  const cardH = 124

  for (let i = 0; i < 2; i++) {
    const cx = pad + i * (cardW + cardGap)
    roundedRectPath(ctx, cx, cardTop, cardW, cardH, 24)
    ctx.fillStyle = SURFACE_CARD
    ctx.fill()
    ctx.strokeStyle = INK_LINE
    ctx.lineWidth = 2
    ctx.stroke()

    ctx.fillStyle = INK_SECONDARY_SURFACE
    ctx.font = `500 24px ${fontSans}`
    ctx.fillText(i === 0 ? '本周养成' : '累计专注', cx + 28, cardTop + 22)

    ctx.fillStyle = INK_PRIMARY
    ctx.font = `850 44px ${fontNum}`
    const valueText =
      i === 0
        ? `${slice.weekTotalCount} 只`
        : slice.totalDurationMs > 0
          ? duration(slice.totalDurationMs)
          : '0 分钟'
    ctx.fillText(valueText, cx + 28, cardTop + 60)
  }

  // Exact 3:4 hillside stage frame (708 x 944)
  const meadowW = 708
  const meadowH = 944
  const meadowX = (CARD_WIDTH - meadowW) / 2
  const meadowY = 312
  const meadowRadius = 32

  const placements = [...layoutFarmHillside(slice.instances)].sort((a, b) => a.zIndex - b.zIndex)
  const canDrawImages = typeof ctx.drawImage === 'function'
  const urlsToLoad: string[] = [farmHillBg]
  if (placements.length === 0) {
    urlsToLoad.push(STATE_ART.emptyNotebook)
  } else {
    for (const p of placements) {
      urlsToLoad.push(resolvePetArt(p.instance.animalId, 3, p.instance.skinId).src)
    }
  }
  const imageMap = await preloadImageMap(urlsToLoad, canDrawImages)

  ctx.save()
  roundedRectPath(ctx, meadowX, meadowY, meadowW, meadowH, meadowRadius)
  if (typeof ctx.clip === 'function') {
    ctx.clip()
  }

  ctx.fillStyle = BG_PAPER
  ctx.fillRect(meadowX, meadowY, meadowW, meadowH)

  const bgImg = imageMap.get(farmHillBg)
  if (bgImg && canDrawImages) {
    ctx.drawImage(bgImg, meadowX, meadowY, meadowW, meadowH)
  } else {
    drawFallbackHillside(ctx, meadowX, meadowY, meadowW, meadowH)
  }

  if (placements.length === 0) {
    const emptyImg = imageMap.get(STATE_ART.emptyNotebook)
    if (emptyImg && canDrawImages) {
      const artSize = 220
      ctx.drawImage(
        emptyImg,
        CARD_WIDTH / 2 - artSize / 2,
        meadowY + meadowH * 0.42 - artSize / 2,
        artSize,
        artSize,
      )
    }
    ctx.fillStyle = INK_SECONDARY_SURFACE
    ctx.textAlign = 'center'
    ctx.font = `500 28px ${fontSans}`
    ctx.fillText(
      '本周还没有养大的小动物',
      CARD_WIDTH / 2,
      emptyImg ? meadowY + meadowH * 0.42 + 132 : meadowY + meadowH / 2 - 18,
    )
  } else {
    const baseStickerSize = 92
    for (const placement of placements) {
      const cx = meadowX + (placement.xPercent / 100) * meadowW
      const cy = meadowY + (placement.yPercent / 100) * meadowH
      const art = resolvePetArt(placement.instance.animalId, 3, placement.instance.skinId)
      const petImg = imageMap.get(art.src)

      ctx.save()
      ctx.translate(cx, cy)
      ctx.scale(placement.flipX ? -placement.scale : placement.scale, placement.scale)
      if (petImg && canDrawImages) {
        ctx.drawImage(petImg, -baseStickerSize / 2, -baseStickerSize / 2, baseStickerSize, baseStickerSize)
      } else {
        drawFallbackInkMarker(ctx, baseStickerSize, placement.instance.animalId)
      }
      ctx.restore()
    }

    if (slice.weekTotalCount > slice.instances.length) {
      ctx.fillStyle = INK_SECONDARY_SURFACE
      ctx.textAlign = 'center'
      ctx.font = `500 22px ${fontSans}`
      ctx.fillText(
        `展示抽样 ${slice.instances.length} 只 · 本周共养成 ${slice.weekTotalCount} 只`,
        CARD_WIDTH / 2,
        meadowY + meadowH - 44,
      )
    }
  }

  ctx.restore()

  // Subtle border around hillside frame
  roundedRectPath(ctx, meadowX, meadowY, meadowW, meadowH, meadowRadius)
  ctx.strokeStyle = FRAME_LINE
  ctx.lineWidth = 2
  ctx.stroke()

  // Footer
  ctx.fillStyle = INK_SECONDARY
  ctx.textAlign = 'center'
  ctx.font = `500 24px ${fontSans}`
  ctx.fillText('小猫专注 · 专注此刻，陪小猫一起长大', CARD_WIDTH / 2, CARD_HEIGHT - 56)

  return canvas.toDataURL('image/png')
}
