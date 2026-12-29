import './style.css'
import { registerSW } from 'virtual:pwa-register'

declare const __BUILD_TIME__: string

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T

$('mode').textContent = matchMedia('(display-mode: standalone)').matches ? 'ホーム画面のアプリ' : 'ブラウザ'
$('built').textContent = new Date(__BUILD_TIME__).toLocaleString('ja-JP', { dateStyle: 'medium', timeStyle: 'short' })

const offline = $('offline')
if (import.meta.env.DEV) {
  offline.textContent = '公開URLで確認'
} else if (!('serviceWorker' in navigator)) {
  offline.textContent = '使えません'
} else {
  offline.textContent = '準備中'
  void navigator.serviceWorker.ready.then(() => (offline.textContent = '使えます'))
}

const pad = $<HTMLCanvasElement>('pad')
const pen = pad.getContext('2d')!
const last = new Map<number, { x: number; y: number }>()
const names: Record<string, string> = { touch: '指', pen: 'Apple Pencil', mouse: 'マウス' }

// 画面の向きが変わると大きさも変わるため、線は消える
new ResizeObserver(() => {
  const scale = devicePixelRatio
  pad.width = Math.round(pad.clientWidth * scale)
  pad.height = Math.round(pad.clientHeight * scale)
  pen.scale(scale, scale)
  pen.lineCap = 'round'
}).observe(pad)

function draw(e: PointerEvent) {
  const from = last.get(e.pointerId)
  if (!from) return
  const to = { x: e.offsetX, y: e.offsetY }
  pen.strokeStyle = getComputedStyle(pad).color
  pen.lineWidth = e.pointerType === 'pen' ? 1 + e.pressure * 10 : 6
  pen.beginPath()
  pen.moveTo(from.x, from.y)
  pen.lineTo(to.x, to.y)
  pen.stroke()
  last.set(e.pointerId, to)
}

pad.addEventListener('pointerdown', (e) => {
  pad.setPointerCapture(e.pointerId)
  last.set(e.pointerId, { x: e.offsetX, y: e.offsetY })
  $('hint').hidden = true
  const name = names[e.pointerType] ?? e.pointerType
  $('input').textContent = last.size > 1 ? `${name}（同時に${last.size}本）` : name
  draw(e)
})
pad.addEventListener('pointermove', draw)
for (const type of ['pointerup', 'pointercancel'] as const) {
  pad.addEventListener(type, (e) => last.delete(e.pointerId))
}
// iPadOS の Safari で、書いている途中に画面が動くのを防ぐ
pad.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false })

$('clear').addEventListener('click', () => {
  pen.clearRect(0, 0, pad.width, pad.height)
  $('hint').hidden = false
})

registerSW({ immediate: true })
