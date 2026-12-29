import type { EasyButtons } from './assist'
import type { Input } from './sim'

export type Mode = 'stick' | 'easy'
type Button = 'attack' | 'special' | 'jump' | 'shield' | 'dodge' | 'ult' | 'lock'
const KEYS: Record<string, Button> = { Space: 'jump', KeyJ: 'attack', KeyK: 'special', KeyL: 'shield', KeyO: 'dodge', KeyI: 'ult', KeyU: 'lock' }
const REACH = 54 // スティックを倒しきる長さ

/** 画面のボタンとキーボードから、今の入力を作る */
export class Controls {
  mode: Mode = 'stick'
  /** 3D では、かんたん操作でもスティックで歩く */
  free = false
  /** 右側をなぞった量（カメラを回す） */
  private drag = { x: 0, y: 0, from: { x: 0, y: 0 } }
  private touches = new Map<number, Button | 'move' | 'look'>()
  private keys = new Set<string>()
  private origin = { x: 0, y: 0 }
  private dir = { x: 0, y: 0 }
  // 1コマより短いタップも取りこぼさない
  private tapped = new Set<Button>()
  private stick: HTMLElement
  private knob: HTMLElement

  constructor(private root: HTMLElement) {
    this.stick = root.querySelector('#stick')!
    this.knob = root.querySelector('#knob')!
    root.addEventListener('pointerdown', (e) => this.down(e))
    root.addEventListener('pointermove', (e) => {
      const what = this.touches.get(e.pointerId)
      if (what === 'move') this.steer(e)
      else if (what === 'look') {
        this.drag.x += e.clientX - this.drag.from.x
        this.drag.y += e.clientY - this.drag.from.y
        this.drag.from = { x: e.clientX, y: e.clientY }
      }
    })
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
      root.addEventListener(type, (e) => this.up(e))
    root.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false })
    addEventListener('keydown', (e) => {
      if (e.repeat) return
      this.keys.add(e.code)
      if (KEYS[e.code]) this.tapped.add(KEYS[e.code])
    })
    addEventListener('keyup', (e) => this.keys.delete(e.code))
  }

  setMode(mode: Mode) {
    this.mode = mode
    this.root.dataset.mode = mode
    this.clear()
  }

  clear() {
    this.touches.clear()
    this.keys.clear()
    this.tapped.clear()
    this.release()
    this.paint()
  }

  private release() {
    this.dir = { x: 0, y: 0 }
    this.stick.style.transform = this.knob.style.transform = ''
    this.stick.classList.remove('on')
  }

  /** ボタンは見た目より広く反応させ、いちばん近いものを選ぶ */
  private nearest(e: PointerEvent): Button | null {
    let best: Button | null = null
    let score = 1.5
    for (const el of this.root.querySelectorAll<HTMLElement>('[data-button]')) {
      const r = el.getBoundingClientRect()
      if (!r.width) continue
      const d = Math.hypot(e.clientX - r.x - r.width / 2, e.clientY - r.y - r.height / 2) / (r.width / 2)
      if (d < score) {
        score = d
        best = el.dataset.button as Button
      }
    }
    return best
  }

  private down(e: PointerEvent) {
    if (e.pointerType === 'mouse' && e.button) return
    this.root.setPointerCapture(e.pointerId)
    const button = this.nearest(e)
    if (button) {
      this.touches.set(e.pointerId, button)
      this.tapped.add(button)
    } else if (e.clientX < innerWidth * 0.5 && ![...this.touches.values()].includes('move')) {
      this.touches.set(e.pointerId, 'move')
      if (this.mode === 'stick' || this.free) {
        // 触った場所をスティックの中心にする
        this.stick.style.transform = ''
        const r = this.stick.getBoundingClientRect()
        const half = r.width / 2
        this.origin = {
          x: Math.max(half + 6, e.clientX),
          y: Math.min(innerHeight - half - 6, e.clientY),
        }
        this.stick.style.transform = `translate(${this.origin.x - r.x - half}px, ${this.origin.y - r.y - half}px)`
        this.stick.classList.add('on')
      }
      this.steer(e)
    } else if (this.free) {
      this.touches.set(e.pointerId, 'look')
      this.drag.from = { x: e.clientX, y: e.clientY }
    }
    this.paint()
  }

  /** 前に聞かれてから、なぞった量 */
  takeDrag() {
    const { x, y } = this.drag
    this.drag.x = this.drag.y = 0
    return { x, y }
  }
  takeLock() {
    return this.tapped.delete('lock')
  }

  private steer(e: PointerEvent) {
    if (this.mode === 'easy' && !this.free) {
      const r = this.root.querySelector('#arrows')!.getBoundingClientRect()
      this.dir = { x: e.clientX < r.x + r.width / 2 ? -1 : 1, y: 0 }
      this.paint()
      return
    }
    const dx = e.clientX - this.origin.x
    const dy = e.clientY - this.origin.y
    const d = Math.hypot(dx, dy)
    const k = d > REACH ? REACH / d : 1
    this.knob.style.transform = `translate(${dx * k}px, ${dy * k}px)`
    this.dir = d < 9 ? { x: 0, y: 0 } : { x: (dx * k) / REACH, y: (dy * k) / REACH }
  }

  private up(e: PointerEvent) {
    if (this.touches.get(e.pointerId) === 'move') this.release()
    this.touches.delete(e.pointerId)
    this.paint()
  }

  private paint() {
    const held = [...this.touches.values()]
    for (const el of this.root.querySelectorAll<HTMLElement>('[data-button]'))
      el.classList.toggle('on', held.includes(el.dataset.button as Button))
    this.root.querySelector('#left')!.classList.toggle('on', this.mode === 'easy' && this.dir.x < 0)
    this.root.querySelector('#right')!.classList.toggle('on', this.mode === 'easy' && this.dir.x > 0)
  }

  private pressed(b: Button) {
    return (
      this.tapped.has(b) ||
      [...this.touches.values()].includes(b) ||
      Object.entries(KEYS).some(([code, name]) => name === b && this.keys.has(code))
    )
  }

  /** 1コマに1回だけ呼ぶ */
  read(): Input & EasyButtons {
    const key = (...codes: string[]) => (codes.some((c) => this.keys.has(c)) ? 1 : 0)
    const kx = key('ArrowRight', 'KeyD') - key('ArrowLeft', 'KeyA')
    const ky = key('ArrowDown', 'KeyS') - key('ArrowUp', 'KeyW')
    const input = {
      x: kx || this.dir.x,
      y: ky || this.dir.y,
      jump: this.pressed('jump'),
      attack: this.pressed('attack'),
      special: this.pressed('special'),
      shield: this.pressed('shield'),
      dodge: this.pressed('dodge'),
      ult: this.pressed('ult'),
    }
    this.tapped.clear()
    return input
  }
}
