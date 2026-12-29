import './style.css'
import { registerSW } from 'virtual:pwa-register'
import { createAssist } from './assist'
import { Controls, type Mode } from './controls'
import { createCpu, LEVELS, type Level } from './cpu'
import { percent, View } from './draw'
import { KINDS, type KindName } from './kinds'
import { STAGES, type StageName } from './stages'
import { createAssist3, createCpu3 } from './cpu3'
import { choose, forget, own, playOwn, recall } from './ownsong'
import { createWorld3, idle3, step3, type World3 } from './sim3'
import { createWorld, CUTIN, idle, RULES, STAGE_NAMES, step, type World } from './sim'
import { duckMusic, heatMusic, music, playMusic, pumpMusic, strikeMusic } from './music'
import type { MoveName } from './moves'
import { SHOW } from './show'
import { audio, finale, hush, play, sound, unlock } from './sound'
import { drawWarrior, skinOf } from './warriors'
import type { World3D } from './world3d'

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

type Screen = 'title' | 'help' | 'victory' | 'play' | 'pause' | 'result'
let screen: Screen = 'title'
const NAMES = Object.keys(KINDS) as KindName[]
const any = () => NAMES[Math.floor(Math.random() * NAMES.length)]
const anyStage = () => STAGE_NAMES[Math.floor(Math.random() * STAGE_NAMES.length)]
/** 3D のときは、舞台を自由に動ける別のルールで戦う */
let deep: World3 | null = null
const pair = (): [KindName, KindName] => [any(), any()]
let cpus = [createCpu(0), createCpu(1)]
let assist = createAssist(0)
let world: World = createWorld(pair(), anyStage())
let cpus3 = [createCpu3(0), createCpu3(1)]
let assist3 = createAssist3(0)
function begin(kinds: [KindName, KindName], at: StageName, level: Level = 'normal') {
  cpus = [createCpu(0), createCpu(1, level)]
  cpus3 = [createCpu3(0), createCpu3(1, level)]
  assist = createAssist(0)
  assist3 = createAssist3(0)
  deep = view.solid ? createWorld3(kinds, at) : null
  // 表示や音は、2D と 3D で同じ形のデータを見る
  world = deep ? (deep as unknown as World) : createWorld(kinds, at)
  view.reset()
  if (deep) view.solid!.home(deep)
}
let ending = 0

const view = new View($<HTMLCanvasElement>('view'))
const controls = new Controls($('controls'))

function show(next: Screen) {
  screen = next
  document.body.dataset.screen = next
  controls.clear()
}

/** 選択肢をつくり、選んだものを次に開いたときまで覚えておく */
function choice<T extends string>(name: string, first: T, valid: readonly string[], changed?: (v: T) => void) {
  const saved = store.get(name)
  const state = { value: saved && valid.includes(saved) ? (saved as T) : first }
  const inputs = [...document.querySelectorAll<HTMLInputElement>(`input[name^=${name}]`)]
  const apply = (v: T) => {
    state.value = v
    store.set(name, v)
    for (const el of inputs) el.checked = el.value === v
    changed?.(v)
  }
  for (const el of inputs) el.addEventListener('change', () => apply(el.value as T))
  apply(state.value)
  return state
}

function face(canvas: HTMLCanvasElement, kind: KindName, who = 0, kinds: [KindName, KindName] = [kind, kind]) {
  const c = canvas.getContext('2d')!
  c.setTransform(1, 0, 0, 1, 0, 0)
  c.clearRect(0, 0, canvas.width, canvas.height)
  c.translate(kind === 'gougan' ? 74 : 92, 190)
  c.scale(1.4, 1.4)
  drawWarrior(c, kind, skinOf(kinds, who))
}
const ruby = (text: string, yomi: string) => `<ruby>${text}<rt>${yomi}</rt></ruby>`
for (const group of ['you', 'foe']) {
  const options = group === 'foe' ? [...NAMES, 'random'] : NAMES
  for (const kind of options) {
    const k = KINDS[kind as KindName]
    const label = document.createElement('label')
    label.innerHTML = `<input type="radio" name="${group}" value="${kind}" />${
      k ? `<canvas width="200" height="200" aria-hidden="true"></canvas><b>${ruby(k.name, k.yomi)}</b><small>${k.type}</small>` : '<i aria-hidden="true">？</i><b>おまかせ</b><small>だれが来るか</small>'
    }`
    $(group).append(label)
    if (k) face(label.querySelector('canvas')!, kind as KindName)
  }
}
const you = choice<KindName>('you', 'guren', NAMES, (v) => {
  const { tool, name, yomi, weapon, hint, specials, ultYomi } = KINDS[v]
  $('specials').innerHTML = `<dt>${ruby(name, yomi)}<small>${tool}の付喪神・${weapon}</small></dt><dd class="hint">${hint}</dd>${[
    ['そのまま', 'そのまま', specials.steam], ['横', '前', specials.rush], ['上', '落ちそうなとき', specials.rise], ['下', '横・うしろ', specials.burst],
  ].map(([flat, solid, move]) => `<dd><span class="only2">${flat}</span><span class="only3">${solid}</span><b>${move}</b></dd>`).join('')}<dd class="ult">奥義<b>${ruby(specials.ult, ultYomi)}</b></dd>`
})
for (const name of STAGE_NAMES) {
  const label = document.createElement('label')
  label.innerHTML = `<input type="radio" name="stage" value="${name}" /><b>${ruby(STAGES[name].name, STAGES[name].yomi)}</b><small class="only2">${STAGES[name].note}</small>`
  $('stage').append(label)
}
$('stage').insertAdjacentHTML('beforeend', '<label><input type="radio" name="stage" value="random" /><b>おまかせ</b><small>どこになるか</small></label>')
const stage = choice<StageName | 'random'>('stage', 'dusk', [...STAGE_NAMES, 'random'])
const sight = choice<'near' | 'mid' | 'far'>('sight', 'far', ['near', 'mid', 'far'], (v) => {
  if (view.solid) view.solid.range = v
})
/** 3D は、選んだときにはじめて読み込む。使えない機種では 2D に戻す */
let solid: World3D | null = null
const look = choice<'2d' | '3d'>('look', '3d', ['2d', '3d'], (v) => void setLook(v))
async function setLook(v: '2d' | '3d') {
  $('lookNote').textContent = ''
  if (v === '3d' && !solid) {
    // 質感がそろう前に始めると見た目がくずれるので、少しだけ待ってもらう
    const start = document.querySelector<HTMLButtonElement>('#title .start')!
    start.disabled = true
    $('lookNote').textContent = '3Dを用意しています…'
    try {
      const { World3D, preload } = await import('./world3d')
      await preload()
      $('lookNote').textContent = ''
      solid ??= new World3D($<HTMLCanvasElement>('view3d'))
    } catch {
      $('lookNote').textContent = 'この端末では3Dを使えないため、2Dで表示します'
    } finally {
      start.disabled = false
    }
  }
  // 読み込み中に選び直された場合に備えて、今の選択に合わせる
  view.solid = look.value === '3d' ? solid : null
  if (solid) solid.range = sight.value
  controls.free = !!view.solid
  document.body.classList.toggle('solid', !!view.solid)
  if (screen === 'title') begin(pair(), anyStage())
}
const foe = choice<KindName | 'random'>('foe', 'gougan', [...NAMES, 'random'])
const level = choice<Level>('level', 'normal', Object.keys(LEVELS))
choice<Mode>('mode', 'stick', ['stick', 'easy'], (v) => controls.setMode(v))
const LEVEL_NAMES: Record<Level, string> = { easy: 'よわい', normal: 'ふつう', hard: 'つよい' }

function toggle(id: string, label: string, target: { on: boolean }, changed?: () => void) {
  const set = (on: boolean) => {
    target.on = on
    store.set(id, on ? 'on' : 'off')
    for (const el of document.querySelectorAll(`[data-toggle=${id}]`)) el.textContent = `${label}：${on ? 'あり' : 'なし'}`
    changed?.()
  }
  for (const el of document.querySelectorAll(`[data-toggle=${id}]`)) el.addEventListener('click', () => set(!target.on))
  set(store.get(id) !== 'off')
}
toggle('sound', '効果音', sound)
toggle('music', '曲', music, () => music.on || playMusic(null))
const songName = () => {
  $('songName').textContent = own.name ? `試合の曲：${own.name}` : '試合の曲：付喪烈戦（オリジナル）'
  $('songOff').hidden = !own.name
}
void recall().then(songName)
$<HTMLInputElement>('songFile').addEventListener('change', async (e) => {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  $('songName').textContent = '読み込み中…'
  if (await choose(file)) songName()
  else $('songName').textContent = 'この曲は再生できません。MP3 や M4A のファイルを選んでください'
  input.value = ''
})
$('songOff').addEventListener('click', () => void forget().then(songName))

// iPad では、画面に触れるまで音を出せない
addEventListener('pointerup', unlock)

function start() {
  unlock()
  begin([you.value, foe.value === 'random' ? any() : foe.value], stage.value === 'random' ? anyStage() : stage.value, level.value)
  const kinds = world.fighters.map((f) => f.kind) as [KindName, KindName]
  document.querySelectorAll<HTMLCanvasElement>('.face').forEach((el, i) => face(el, kinds[i % 2], i % 2, kinds))
  document.querySelectorAll('.who').forEach((el, i) => (el.textContent = `${i % 2 ? 'CPU' : 'きみ'} ${KINDS[kinds[i % 2]].name}`))
  ending = 0
  slow = 0
  for (const t of tally) Object.assign(t, { chain: 0, dealt: 0, last: '' })
  playMusic(null)
  show('play')
}
function home() {
  if (screen === 'help') return show('title')
  begin(pair(), anyStage())
  playMusic(null)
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
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pause()
  // ほかのアプリに移ったら、曲も止める
  if (document.hidden) void audio()?.suspend()
  else if (audio()) unlock()
})
addEventListener('blur', pause)

// 勝利の演出は、触ると先へ進む
addEventListener('pointerdown', () => {
  if (screen !== 'victory' || ending <= 24) return
  view.skip()
  hush()
  result()
})
$('toHelp').addEventListener('click', () => show('help'))

const cards = [...document.querySelectorAll<HTMLElement>('.card')].map((el) => ({
  el,
  damage: el.querySelector<HTMLElement>('.damage')!,
  stocks: [...el.querySelectorAll('.stocks i')],
  gauge: el.querySelector<HTMLElement>('.gauge')!,
}))
const clockText = (frames: number) => {
  const s = Math.ceil(frames / 60)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
const write = (el: HTMLElement, text: string) => el.textContent !== text && (el.textContent = text)

const ultButton = document.querySelector<HTMLElement>('[data-button=ult]')!
let slow = 0 // 撃破のあと、ゆっくり進む残り
let banner = ''
let bannerLeft = 0
function hud() {
  world.fighters.forEach((f, i) => {
    const card = cards[i]
    write(card.damage, f.state === 'gone' ? '--' : percent(f.damage))
    // ダメージがたまるほど、白から赤へ
    card.damage.style.color = `color-mix(in oklab, #ff4a36 ${Math.min(100, f.damage / 1.4)}%, #fff)`
    card.gauge.style.setProperty('--g', `${f.gauge}%`)
    card.gauge.classList.toggle('full', f.gauge >= 100)
    card.stocks.forEach((s, n) => s.classList.toggle('lost', n >= f.stocks))
  })
  ultButton.style.setProperty('--g', `${world.fighters[0].gauge}%`)
  ultButton.classList.toggle('full', world.fighters[0].gauge >= 100)
  write($('time'), world.sudden ? '延長戦' : clockText(world.time))
  $('time').classList.toggle('hurry', !world.sudden && world.time < 600)

  // 奥義の演出中は、字幕が見えるようにボタンを隠す（押すことはできる）
  document.body.classList.toggle('cutin', !!world.cutin)
  if (world.phase === 'ready') {
    const n = Math.ceil(world.wait / 50)
    banner = world.sudden && world.wait > 50 ? '延長戦！' : n > 0 ? String(n) : ''
    bannerLeft = 1
  }
  for (const e of world.events) {
    if (e.type === 'go') {
      banner = '開戦！'
      bannerLeft = 45
    } else if (e.type === 'over' && !world.events.some((k) => k.type === 'ko')) {
      banner = '決着！'
      bannerLeft = 110
    }
  }
  if (bannerLeft > 0) bannerLeft--
  else banner = ''
  write($('banner'), banner)
}

/** 試合の記録。結果に出す */
const tally = [0, 1].map(() => ({ chain: 0, dealt: 0, last: '' as MoveName | '' }))
const MOVE_NAMES: Partial<Record<MoveName, string>> = { jab: '連続斬り', side: '横こうげき', up: '上こうげき', down: '下こうげき', air: '空中こうげき', airUp: '空中・上', airDown: '空中・下', throw: '投げ', riposte: '返し技' }
function count() {
  for (const e of world.events)
    if (e.type === 'hit') {
      const t = tally[1 - e.who]
      t.dealt += e.damage
      t.chain = Math.max(t.chain, e.chain ?? 0)
      if (e.by) t.last = e.by
    }
}
function result() {
  const won = world.winner === 0
  const side = world.winner ?? 0
  // 連撃とダメージは自分の記録、決まり手は勝負を決めた技
  const t = tally[0]
  const last = tally[side].last
  const { specials } = KINDS[world.fighters[side].kind]
  $('resultTitle').textContent = won ? '勝利' : '敗北'
  $('resultText').textContent = `${world.sudden ? '延長戦で決着' : world.time <= 0 ? '時間切れ' : `残り ${clockText(world.time)}`}・CPU ${LEVEL_NAMES[level.value]}`
  const item = (id: string, text: string) => {
    $(id).textContent = text
    $(id).parentElement!.hidden = !text
  }
  item('bestChain', t.chain ? `${t.chain}連撃` : '')
  item('dealt', `${Math.round(t.dealt)}%`)
  item('decider', last ? (MOVE_NAMES[last] ?? specials[last as 'rush']) : '')
  $('result').classList.toggle('lost', !won)
  show('result')
}

function advance(mine: () => void) {
  if (deep) view.solid?.react(deep.events, deep)
  view.react(world.events, world)
  mine()
}
function tick() {
  if (screen === 'title' || screen === 'help') {
    // タイトルのうしろでは、CPU同士が戦う
    if (world.phase === 'over') begin(pair(), anyStage())
    if (deep) step3(deep, [cpus3[0](deep), cpus3[1](deep)])
    else step(world, [cpus[0](world), cpus[1](world)])
    return advance(() => {})
  }
  if (screen === 'victory' || screen === 'result') view.age()
  if (screen === 'victory' && ++ending > (view.solid ? SHOW.result : 270)) return result()
  if (screen !== 'play') return
  // 撃破の瞬間は、3回に1回だけ進めてスローにする
  if (slow > 0 && slow-- % 3) return
  const over = world.phase === 'over'
  if (deep && view.solid) {
    const cam = view.solid
    if (controls.takeLock()) cam.lock = !cam.lock
    $('lock').classList.toggle('full', cam.lock)
    const drag = controls.takeDrag()
    cam.turn(drag.x, drag.y)
    const input = { ...controls.read(), cam: cam.yaw }
    step3(deep, [over ? idle3() : controls.mode === 'easy' ? assist3(deep, input) : input, cpus3[1](deep)])
  } else {
    const input = controls.read()
    step(world, [over ? idle() : controls.mode === 'easy' ? assist(world, input) : input, cpus[1](world)])
  }
  count()
  advance(() => play(world.events, world.fighters.map((f) => f.kind) as [KindName, KindName]))
  hud()
  if (world.events.some((e) => (e.type === 'hit' && (e.tier === 2 || e.fatal)) || e.type === 'ko')) press = 16
  // 撃破の一撃は、当たった瞬間からスローにする
  if (world.events.some((e) => e.type === 'hit' && e.fatal)) slow = 48
  if (world.events.some((e) => e.type === 'ko')) slow = world.phase === 'over' ? 80 : 34
  if (world.phase === 'over' && ++ending > (view.solid ? 34 : 60)) {
    // 勝利の演出へ
    ending = 0
    view.celebrate(world.winner!)
    playMusic(null)
    if (view.solid) finale(world.fighters[world.winner!].kind, world.winner === 1)
    show('victory')
  }
}

let last = performance.now()
let rest = 0
let cutting = false
let loud = 0 // 奥義の発動のあと、曲を大きくする残り
let press = 0 // 強い一撃の音が埋もれないように、曲を下げる残り
function score() {
  // 自分の曲を選んでいれば、試合中はそれを流す
  const mine = own.name !== '' && music.on && (screen === 'play' || screen === 'pause')
  playOwn(mine, screen === 'pause' ? 0.25 : world.cutin ? 0.35 : world.phase === 'over' ? 0.4 : 1)
  if (mine) return playMusic(null)
  if (!music.on) return
  if (screen === 'pause') return duckMusic(0.25)
  // 負けたあとは、雨の音だけ
  const quiet = view.solid && world.winner === 1 && (screen === 'victory' || screen === 'result')
  playMusic(quiet ? null : screen === 'play' ? 'battle' : screen === 'victory' || screen === 'result' ? (screen === 'victory' && ending < SHOW.word ? null : 'victory') : 'title')
  if (screen === 'play') {
    const [me, foe] = world.fighters
    heatMusic(world.sudden || world.time < 1800 ? 3 : me.stocks === 1 || foe.stocks === 1 ? 2 : me.damage >= 100 || foe.damage >= 100 ? 1 : 0)
    // 奥義の発動の直前は無音にし、発動と同時に最大の音で戻す
    const cut = world.cutin
    if (!cut && cutting) {
      strikeMusic()
      loud = 110
    }
    cutting = !!cut
    if (loud > 0) loud--
    if (press > 0) press--
    duckMusic(cut ? (cut.t > CUTIN - 34 ? 0 : 0.3) : world.phase === 'over' ? 0.3 : loud > 0 ? 1.3 : press > 0 ? 0.5 : 1)
  }
  pumpMusic()
}
function loop(now: number) {
  // 画面の書きかえ回数が違うiPadでも、同じ速さで進める
  rest += Math.min(100, now - last)
  last = now
  while (rest >= 1000 / 60) {
    tick()
    rest -= 1000 / 60
  }
  score()
  const title = screen === 'title' || screen === 'help'
  if (deep && view.solid) view.draw3(deep, screen === 'pause', title)
  else view.draw(world, screen === 'pause', title)
  requestAnimationFrame(loop)
}
requestAnimationFrame(loop)

document.addEventListener('gesturestart', (e) => e.preventDefault())
document.querySelectorAll('.rules').forEach((el) => (el.textContent = `${RULES.seconds / 60}分・${RULES.stocks}ストック`))
if (import.meta.env.DEV) Object.assign(window, { game: () => world, cam: () => view.solid, drawWarrior, skinOf, play })
registerSW({ immediate: true })
