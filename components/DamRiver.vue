<template>
  <div class="dr">
    <div class="dr-left">
      <div class="dr-canvas-wrap">
        <canvas ref="cv" class="dr-canvas" role="img" :aria-label="L('Mapa em ASCII do trajeto da água entre a caldeira, em Poços de Caldas, e o estuário do Prata, com as cidades e barragens do caminho', 'ASCII map of the water route from the caldera in Poços de Caldas to the Prata estuary, with the cities and dams along the way')" />
      </div>
      <div class="dr-ruler">
        <label class="mono" for="dr-day">{{ L('dia', 'day') }}</label>
        <input id="dr-day" v-model.number="day" type="range" min="0" :max="maxDay" step="1" @input="draw" />
        <output class="mono">{{ kmLabel }}</output>
      </div>
    </div>
    <ol class="dr-nodes">
      <li v-for="n in route?.nodes || []" :key="n.name" :class="{ hit: n.km <= km }">
        <b class="mono">{{ nf.format(n.km) }} km</b>
        <span>{{ n.name }}</span>
        <i class="mono">{{ typeLabel(n.type) }}</i>
      </li>
    </ol>
  </div>
</template>

<script setup lang="ts">
import type { DamGeo, DamPath } from '~/composables/useDamRegistry'

const props = defineProps<{ route: DamPath | null; geo: DamGeo | null }>()
const { locale } = useLocale()
const en = computed(() => locale.value === 'en')
const L = (pt: string, enTxt: string) => (en.value ? enTxt : pt)
const TYPE_EN: Record<string, string> = { origem: 'origin', foz: 'mouth', barragem: 'dam', cidade: 'city' }
const typeLabel = (t: string) => (en.value ? TYPE_EN[t] || t : t)
const nf = computed(() => new Intl.NumberFormat(en.value ? 'en-US' : 'pt-BR'))
const SPEED_KMH = 1.7 // velocidade medida no Rio Doce depois de Mariana (Ibama, 663 km em 16 dias)
const cv = ref<HTMLCanvasElement | null>(null)
const day = ref(0)
const maxDay = computed(() => Math.ceil((props.route?.total_km ?? 3236) / (24 * SPEED_KMH)))
const km = computed(() => Math.min(props.route?.total_km ?? 3236, day.value * 24 * SPEED_KMH))
const kmLabel = computed(() => {
  const reached = (props.route?.nodes || []).filter((n) => n.km <= km.value).slice(-1)[0]
  return `${nf.value.format(Math.round(km.value))} km · ${reached ? reached.name : L('caldeira', 'caldera')}`
})

let ctx: CanvasRenderingContext2D | null = null
let W = 0
let H = 0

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
  if (!ctx || !props.route) return
  const f = W < 620 ? 9 : 10
  ctx.clearRect(0, 0, W, H)
  ctx.font = `${f}px 'Space Mono', ui-monospace, monospace`
  ctx.textBaseline = 'top'
  const b = { w: -59.8, e: -42.8, n: -19.9, s: -35.2 }
  const px = (lon: number) => ((lon - b.w) / (b.e - b.w)) * (W - 60) + 30
  const py = (lat: number) => ((b.n - lat) / (b.n - b.s)) * (H - 60) + 30

  // silhueta do cone sul em pontilhado
  for (const poly of props.geo?.brazil || []) {
    for (let lat = b.s; lat < b.n; lat += 0.22) {
      for (let lon = b.w; lon < b.e; lon += 0.22) {
        let inside = false
        for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
          const [xi, yi] = poly[i]
          const [xj, yj] = poly[j]
          if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside
        }
        if (!inside) continue
        const x = px(lon)
        const y = py(lat)
        if (x < 4 || x > W - 4 || y < 4 || y > H - 4) continue
        const r = Math.abs(Math.sin(lon * 91.7 + lat * 311.7) * 43758.5) % 1
        if (r > 0.34) {
          ctx.fillStyle = 'rgba(245,239,232,.15)'
          ctx.fillText('·', x, y)
        }
      }
    }
  }

  // o rio, interpolado em espaço de tela para o traço ficar contínuo
  const pts = props.route.path.map((p) => [px(p[0]), py(p[1])] as [number, number])
  const cum = props.route.cum
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1]
    const [x1, y1] = pts[i]
    const n = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / 4))
    const passed = (cum[i] ?? 0) <= km.value
    ctx.fillStyle = passed ? '#ff4b1f' : 'rgba(95,208,143,.5)'
    for (let k = 0; k < n; k++) {
      const t = k / n
      ctx.fillText('~', x0 + (x1 - x0) * t, y0 + (y1 - y0) * t)
    }
  }

  // nós
  const labels: { x0: number; x1: number; y0: number; y1: number }[] = []
  const named = ['Guaíra (PR)', 'Posadas', 'Rosario', 'Corrientes', 'Itaipu', 'Três Lagoas', 'São José do Rio Pardo', 'Foz do Iguaçu', 'Santa Fe']
  for (const node of props.route.nodes) {
    const idx = cum.findIndex((c) => c >= node.km)
    const p = props.route.path[Math.max(0, Math.min(props.route.path.length - 1, idx))]
    const x = px(p[0])
    const y = py(p[1])
    const passed = node.km <= km.value
    ctx.fillStyle = passed ? '#ffb020' : 'rgba(245,239,232,.5)'
    ctx.fillText(node.type === 'foz' ? '◈' : node.type === 'barragem' ? '▮' : '▪', x, y)
    const wants = node.type === 'origem' || node.name === 'Prata · Buenos Aires' || named.includes(node.name)
    if (wants && W > 560) {
      const t = node.name.toUpperCase()
      const tw = ctx.measureText(t).width
      const box = { x0: x + 9, x1: x + 13 + tw, y0: y - 2, y1: y + f + 1 }
      if (!labels.some((p2) => !(box.x1 < p2.x0 || box.x0 > p2.x1 || box.y1 < p2.y0 || box.y0 > p2.y1))) {
        labels.push(box)
        ctx.fillStyle = passed ? 'rgba(255,176,32,.92)' : 'rgba(245,239,232,.5)'
        ctx.fillText(t, Math.min(x + 10, W - tw - 6), y - 1)
      }
    }
  }

  // frente
  if (km.value > 0 && km.value < props.route.total_km) {
    const idx = Math.max(0, cum.findIndex((c) => c >= km.value))
    const p = props.route.path[idx]
    ctx.fillStyle = '#ff4b1f'
    ctx.font = `700 ${f + 2}px 'Space Mono', ui-monospace, monospace`
    ctx.fillText('◉', px(p[0]) - 4, py(p[1]) - 4)
  }

  ctx.font = `${f - 1}px 'Space Mono', ui-monospace, monospace`
  ctx.fillStyle = 'rgba(245,239,232,.45)'
  ctx.fillText(`${nf.value.format(Math.round(km.value))} km · ${L('dia', 'day')} ${day.value}`, 14, H - 20)
}

onMounted(() => {
  size()
  window.addEventListener('resize', size)
})
onBeforeUnmount(() => window.removeEventListener('resize', size))
watch(() => props.route, () => nextTick(size))
</script>

<style scoped>
.dr { display: grid; grid-template-columns: minmax(0, 1.5fr) minmax(240px, 0.7fr); gap: clamp(16px, 2.4vw, 32px); align-items: start }
.dr-canvas-wrap { border: 1px solid var(--hair); border-radius: var(--r); overflow: hidden; background: #060606 }
.dr-canvas { display: block; width: 100%; height: clamp(360px, 56vh, 600px) }
.dr-ruler { display: flex; align-items: center; gap: 14px; margin-top: 12px }
.dr-ruler label { font-size: 0.6875rem; letter-spacing: 0.12em; text-transform: uppercase; color: var(--mut) }
.dr-ruler input[type='range'] { flex: 1; accent-color: var(--acc) }
.dr-ruler output { font-size: 0.8125rem; color: var(--ink); min-width: 15rem; text-align: right }
.dr-nodes { list-style: none; margin: 0; padding: 0; border-left: 1px solid var(--hair); max-height: 600px; overflow: auto }
.dr-nodes li { display: grid; grid-template-columns: 5.6rem 1fr auto; gap: 10px; padding: 7px 0 7px 14px; border-bottom: 1px solid var(--hair); font-size: 0.875rem; align-items: baseline }
.dr-nodes b { font-size: 0.75rem; color: var(--mut); font-weight: 400 }
.dr-nodes i { font-size: 0.625rem; color: var(--mut); text-transform: uppercase; letter-spacing: 0.08em; font-style: normal }
.dr-nodes li.hit b, .dr-nodes li.hit span { color: var(--acc-t) }
@media (max-width: 900px) {
  .dr { grid-template-columns: 1fr }
  .dr-nodes { max-height: none; border-left: 0 }
  .dr-ruler { flex-wrap: wrap }
  .dr-ruler output { min-width: 0; text-align: left }
}
</style>
