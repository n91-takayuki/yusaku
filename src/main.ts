import './style.css'
import { registerSW } from 'virtual:pwa-register'
import { createAssist } from './assist'
import { Controls, type Mode } from './controls'
import { createCpu } from './cpu'
import { drawKettle, SKINS, View } from './draw'
import { createWorld, idle, RULES, step, type World } from './sim'
import { play, sound, unlock } from './sound'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const store = {
  get(key: string) {
    try {
      return localStorage.getItem(`yusaku-${key}`)
    } catch {
      return null
    }
  },
  set(key: string, value: string) {
    try {
      localStorage.setItem(`yusaku-${key}`, value)
    } catch {
      // 保存できなくても遊べる
    }
  },
}

type Screen = 'title' | 'play' | 'pause' | 'result'
let screen: Screen = 'title'
let world: World = createWorld()
let cpus = [createCpu(0), createCpu(1)]
let assist = createAssist(0)
let ending = 0

const view = new View($<HTMLCanvasElement>('view'))
const controls = new Controls($('controls'))

function show(next: Screen) {
  screen = next
  document.body.dataset.screen = next
  controls.clear()
}

function setMode(mode: Mode) {
  controls.setMode(mode)
  store.set('mode', mode)
  for (const el of document.querySelectorAll<HTMLInputElement>('input[value]')) el.checked = el.value === mode
}
for (const el of document.querySelectorAll<HTMLInputElement>('input[value]'))
  el.addEventListener('change', () => setMode(el.value as Mode))
setMode(store.get('mode') === 'easy' ? 'easy' : 'stick')

function setSound(on: boolean) {
  sound.on = on
  store.set('sound', on ? 'on' : 'off')
  $('sound').textContent = on ? '音：あり' : '音：なし'
}
$('sound').addEventListener('click', () => setSound(!sound.on))
setSound(store.get('sound') !== 'off')

function start() {
  unlock()
  world = createWorld()
  cpus = [createCpu(0), createCpu(1)]
  assist = createAssist(0)
  ending = 0
  view.reset()
  show('play')
}
function home() {
  world = createWorld()
  view.reset()
  show('title')
}
const pause = () => screen === 'play' && world.phase !== 'over' && show('pause')
for (const el of document.querySelectorAll('.start')) el.addEventListener('click', start)
for (const el of document.querySelectorAll('.home')) el.addEventListener('click', home)
$('pauseButton').addEventListener('click', pause)
$('resume').addEventListener('click', () => {
  unlock()
  show('play')
})
document.addEventListener('visibilitychange', () => document.hidden && pause())
addEventListener('blur', pause)

for (const [i, el] of document.querySelectorAll<HTMLCanvasElement>('.face').entries()) {
  const c = el.getContext('2d')!
  c.translate(48, 88)
  c.scale(0.82, 0.82)
  drawKettle(c, SKINS[i % 2], {})
}

const cards = [...document.querySelectorAll<HTMLElement>('.card')].map((el) => ({
  el,
  damage: el.querySelector<HTMLElement>('.damage')!,
  stocks: [...el.querySelectorAll('.stocks i')],
}))
const clockText = (frames: number) => {
  const s = Math.ceil(frames / 60)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
const write = (el: HTMLElement, text: string) => el.textContent !== text && (el.textContent = text)

let banner = ''
let bannerLeft = 0
function hud() {
  world.fighters.forEach((f, i) => {
    const card = cards[i]
    write(card.damage, f.state === 'gone' ? '--' : `${Math.floor(f.damage)}%`)
    // ダメージがたまるほど、白から赤へ
    card.damage.style.color = `color-mix(in oklab, #ff4a36 ${Math.min(100, f.damage / 1.4)}%, #fff)`
    card.stocks.forEach((s, n) => s.classList.toggle('lost', n >= f.stocks))
  })
  write($('time'), world.sudden ? '延長戦' : clockText(world.time))
  $('time').classList.toggle('hurry', !world.sudden && world.time < 600)

  if (world.phase === 'ready') {
    const n = Math.ceil(world.wait / 50)
    banner = world.sudden && world.wait > 50 ? '延長戦！' : n > 0 ? String(n) : ''
    bannerLeft = 1
  }
  for (const e of world.events) {
    if (e.type === 'go') {
      banner = 'はじめ！'
      bannerLeft = 45
    } else if (e.type === 'over') {
      banner = 'そこまで！'
      bannerLeft = 110
    }
  }
  if (bannerLeft > 0) bannerLeft--
  else banner = ''
  write($('banner'), banner)
}

function result() {
  const won = world.winner === 0
  $('resultTitle').textContent = won ? 'きみの勝ち！' : 'CPUの勝ち'
  const [a, b] = world.fighters
  $('resultText').textContent = world.sudden
    ? '延長戦で決着'
    : world.time <= 0
      ? '時間切れ。残りストックとダメージで決着'
      : `残り時間 ${clockText(world.time)} で決着`
  $('scoreYou').textContent = `ストック ${Math.max(0, a.stocks)}`
  $('scoreCpu').textContent = `ストック ${Math.max(0, b.stocks)}`
  show('result')
}

function tick() {
  if (screen === 'title') {
    // タイトルのうしろでは、CPU同士が戦う
    if (world.phase === 'over') world = createWorld()
    step(world, [cpus[0](world), cpus[1](world)])
    view.react(world.events)
    return
  }
  if (screen !== 'play') return
  const input = controls.read()
  const mine = world.phase === 'over' ? idle() : controls.mode === 'easy' ? assist(world, input) : input
  step(world, [mine, cpus[1](world)])
  view.react(world.events)
  play(world.events)
  hud()
  if (world.phase === 'over' && ++ending > 110) result()
}

let last = performance.now()
let rest = 0
function loop(now: number) {
  // 画面の書きかえ回数が違うiPadでも、同じ速さで進める
  rest += Math.min(100, now - last)
  last = now
  while (rest >= 1000 / 60) {
    tick()
    rest -= 1000 / 60
  }
  view.draw(world, screen === 'pause' || screen === 'result', screen === 'title')
  requestAnimationFrame(loop)
}
requestAnimationFrame(loop)

document.addEventListener('gesturestart', (e) => e.preventDefault())
document.querySelectorAll('.rules').forEach((el) => (el.textContent = `${RULES.seconds / 60}分・${RULES.stocks}ストック`))
if (import.meta.env.DEV) Object.assign(window, { game: () => world, drawKettle, SKINS })
registerSW({ immediate: true })
