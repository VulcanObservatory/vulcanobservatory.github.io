<template>
  <div class="dp">
    <div class="dp-canvas-wrap">
      <canvas ref="cv" class="dp-canvas" role="img" :aria-label="L('Mapa em ASCII das 16 estruturas do planalto alcalino: três da INB em Caldas, nove áreas de resíduo de bauxita da Alcoa, três reservatórios do DME e a Campo do Meio', 'ASCII map of the 16 structures of the alkaline plateau: three from INB in Caldas, nine Alcoa bauxite residue areas, three DME reservoirs and Campo do Meio')" />
    </div>
    <div class="dp-leg">
      <ul>
        <li><i style="background:#ffb020" />{{ L('INB · 3 (duas em Emergência 1)', 'INB · 3 (two at Emergency 1)') }}</li>
        <li><i style="background:#5fd08f" />{{ L('Alcoa · 9 áreas de bauxita', 'Alcoa · 9 bauxite areas') }}</li>
        <li><i style="background:#f5efe8" />{{ L('DME · 3 reservatórios', 'DME · 3 reservoirs') }}</li>
        <li><i style="background:#7d7570" />{{ L('Curimbaba · 1, sem coordenada', 'Curimbaba · 1, no coordinate') }}</li>
      </ul>
      <p class="dp-note">{{ L('As nove áreas de resíduo de bauxita da Alcoa dividem o centroide da planta', "Alcoa's nine bauxite residue areas share the plant centroid") }} (<code>geo_precision: planta</code>): {{ L('no mapa viram um marcador só, com o número dentro. As três da INB e os três reservatórios do DME têm ponto próprio.', 'on the map they become a single marker with the count inside. The three INB structures and the three DME reservoirs each have their own point.') }}</p>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { Dam, DamGeo, DamPath } from '~/composables/useDamRegistry'

const props = defineProps<{
  dams: Dam[]
  towns: { name: string; lat: number; lon: number }[]
  route: DamPath | null
  geo: DamGeo | null
}>()
const { locale } = useLocale()
const en = computed(() => locale.value === 'en')
const L = (pt: string, enTxt: string) => (en.value ? enTxt : pt)

const cv = ref<HTMLCanvasElement | null>(null)
let ctx: CanvasRenderingContext2D | null = null
let W = 0
let H = 0
const FALLBACK_BBOX = { w: -46.75, e: -46.4, n: -21.7, s: -22.06 }
// enquadramento a partir dos pontos reais, com folga, para nada encostar na borda
function fitBox(narrow: boolean) {
  const pts = [
    ...props.dams.filter((d) => d.lat != null && d.lon != null).map((d) => [d.lat as number, d.lon as number]),
    ...(narrow ? props.towns.filter((t) => ['Caldas', 'Poços de Caldas'].includes(t.name)) : props.towns).map((t) => [t.lat, t.lon]),
  ]
  if (!pts.length) return { ...FALLBACK_BBOX }
  const lats = pts.map((p) => p[0])
  const lons = pts.map((p) => p[1])
  const padLat = (Math.max(...lats) - Math.min(...lats)) * 0.12
  const padLon = (Math.max(...lons) - Math.min(...lons)) * 0.1
  return { n: Math.max(...lats) + padLat, s: Math.min(...lats) - padLat, w: Math.min(...lons) - padLon, e: Math.max(...lons) + padLon }
}
let BBOX = { ...FALLBACK_BBOX }
const SHORT: Record<string, string> = {
  'Bacia Nestor Figueiredo - BNF': 'BNF',
  'Barragem de Rejeitos - BAR': 'BAR',
  'BARRAGEM D4': 'D4',
  'Barragem do Cipó (Lindolpho Pio da Silva Dias)': 'CIPÓ',
  'Barragem Saturnino de Brito': 'SATURNINO',
  'CGH José Togni - Barragem Bortolan': 'BORTOLAN',
}

function size() {
  const el = cv.value
  if (!el) return
  const r = el.getBoundingClientRect()
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  W = r.width
  H = r.height
  el.width = Math.round(W * dpr)
  el.height = Math.round(H * dpr)
  ctx = el.getContext('2d')
  if (!ctx) return
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  draw()
}

function draw() {
  if (!ctx) return
  const narrow0 = W < 480
  BBOX = fitBox(narrow0)
  const f = W < 620 ? 9 : 10.5
  const cw = f * 0.62
  const ch = f * 1.06
  ctx.clearRect(0, 0, W, H)
  ctx.font = `${f}px 'Space Mono', ui-monospace, monospace`
  ctx.textBaseline = 'top'
  const P = (lat: number, lon: number): [number, number] => [
    ((lon - BBOX.w) / (BBOX.e - BBOX.w)) * (W - 24) + 12,
    ((BBOX.n - lat) / (BBOX.n - BBOX.s)) * (H - 24) + 12,
  ]

  for (let j = 0; j < H; j += ch * 4) {
    for (let i = 0; i < W; i += cw * 8) {
      ctx.fillStyle = 'rgba(245,239,232,.045)'
      ctx.fillText('+', i, j)
    }
  }

  if (props.route) {
    ctx.fillStyle = 'rgba(95,208,143,.3)'
    for (const p of props.route.path) {
      const [x, y] = P(p[1], p[0])
      if (x > 0 && x < W && y > 0 && y < H) ctx.fillText('~', x, y)
    }
  }
  const verde = props.geo?.rivers?.Verde
  if (verde) {
    ctx.fillStyle = 'rgba(95,208,143,.22)'
    for (const seg of verde) {
      for (const pt of seg) {
        const [x, y] = P(pt[1], pt[0])
        if (x > 0 && x < W && y > 0 && y < H) ctx.fillText('~', x, y)
      }
    }
  }

  const narrow = W < 480
  const placed: { x0: number; x1: number; y0: number; y1: number }[] = []
  ctx.font = `${f - 1}px 'Space Mono', ui-monospace, monospace`
  for (const m of props.towns) {
    const [x, y] = P(m.lat, m.lon)
    ctx.fillStyle = 'rgba(245,239,232,.45)'
    ctx.fillText('+', x - cw / 2, y - ch / 2)
    if (narrow && !['Caldas', 'Poços de Caldas'].includes(m.name)) continue
    const t = m.name.toUpperCase()
    const tw = ctx.measureText(t).width
    const lx = x + 7 + tw > W - 6 ? Math.max(6, x - 7 - tw) : x + 7
    const ly = Math.min(y - 1, H - ch - 2)
    placed.push({ x0: lx - 2, x1: lx + tw + 2, y0: ly - 1, y1: ly + ch })
    ctx.fillStyle = 'rgba(245,239,232,.3)'
    ctx.fillText(t, lx, ly)
  }

  const groups: { x: number; y: number; items: Dam[] }[] = []
  for (const d of props.dams) {
    if (d.lat == null || d.lon == null) continue
    const [x, y] = P(d.lat, d.lon)
    if (x < 6 || x > W - 6 || y < 6 || y > H - 6) continue
    const g = groups.find((q) => Math.abs(q.x - x) < cw * 2.6 && Math.abs(q.y - y) < ch * 1.1)
    if (g) g.items.push(d)
    else groups.push({ x, y, items: [d] })
  }
  for (const g of groups) {
    const d = g.items[0]
    const isAlcoa = /ALCOA/i.test(d.owner || '')
    const isDME = /^DME/i.test(d.owner || '')
    const col = isAlcoa ? '#5fd08f' : isDME ? '#f5efe8' : '#ffb020'
    const glyph = isAlcoa ? '▦' : isDME ? '▪' : d.level === 'Nível de Alerta' ? '◇' : '◆'
    ctx.font = `700 ${f + 3}px 'Space Mono', ui-monospace, monospace`
    ctx.fillStyle = col
    ctx.fillText(glyph, g.x - cw / 2, g.y - ch / 2)
    if (g.items.length > 1) {
      ctx.font = `700 ${f - 2}px 'Space Mono', ui-monospace, monospace`
      ctx.fillText(String(g.items.length), g.x + cw * 0.9, g.y - ch * 0.9)
    }
    const lbl = isAlcoa
      ? (narrow ? '9 ARB' : '9 ARB · ALCOA')
      : SHORT[d.name] || d.name.toUpperCase().slice(0, 18)
    ctx.font = `${f - 1}px 'Space Mono', ui-monospace, monospace`
    const tw = ctx.measureText(lbl).width
    const ly = Math.min(g.y + ch * 0.15, H - ch - 2)
    const others = groups
      .filter((q) => q !== g)
      .map((q) => ({ x0: q.x - cw * 0.8, x1: q.x + cw * 0.8, y0: q.y - ch * 0.6, y1: q.y + ch * 0.6 }))
    const overMark = (b: { x0: number; x1: number; y0: number; y1: number }) => others.some((q) => !(b.x1 < q.x0 || b.x0 > q.x1 || b.y1 < q.y0 || b.y0 > q.y1))
    let lx = g.x + 11
    if (lx + tw > W - 6 || overMark({ x0: lx - 2, x1: lx + tw + 2, y0: ly - 1, y1: ly + ch })) lx = Math.max(6, g.x - 11 - tw)
    const box = { x0: lx - 2, x1: lx + tw + 2, y0: ly - 1, y1: ly + ch }
    const clash = placed.some((q) => !(box.x1 < q.x0 || box.x0 > q.x1 || box.y1 < q.y0 || box.y0 > q.y1))
    if (!clash) {
      placed.push(box)
      ctx.fillStyle = 'rgba(6,6,6,.7)'
      ctx.fillRect(lx - 2, ly - 1, tw + 4, ch)
      ctx.fillStyle = col
      ctx.fillText(lbl, lx, ly)
    }
  }

  ctx.font = `${f - 1}px 'Space Mono', ui-monospace, monospace`
  ctx.fillStyle = 'rgba(245,239,232,.4)'
  ctx.fillText(L('CURIMBABA · CAMPO DO MEIO — SEM COORDENADA PÚBLICA', 'CURIMBABA · CAMPO DO MEIO — NO PUBLIC COORDINATE'), 12, H - ch - 4)
}

onMounted(() => {
  size()
  window.addEventListener('resize', size)
})
onBeforeUnmount(() => window.removeEventListener('resize', size))
watch(() => [props.geo, props.dams.length, props.towns.length, locale.value], () => nextTick(size))
</script>

<style scoped>
.dp { display: grid; grid-template-columns: minmax(0, 1.35fr) minmax(260px, 0.65fr); gap: clamp(16px, 2.4vw, 32px); align-items: start }
.dp-canvas-wrap { border: 1px solid var(--hair); border-radius: var(--r); overflow: hidden; background: #060606 }
.dp-canvas { display: block; width: 100%; height: clamp(320px, 46vh, 480px) }
.dp-leg ul { list-style: none; margin: 0 0 1rem; padding: 0; display: grid; gap: 10px; font-size: 0.875rem; color: var(--mut) }
.dp-leg li { display: flex; align-items: center; gap: 8px }
.dp-leg i { width: 9px; height: 9px; border-radius: 2px; display: inline-block }
.dp-note { font-size: 0.75rem; line-height: 1.55; color: var(--mut); margin: 0; text-transform: none; letter-spacing: 0 }
@media (max-width: 900px) {
  .dp { grid-template-columns: 1fr }
}
</style>
