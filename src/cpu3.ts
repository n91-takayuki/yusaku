// 3D の CPU と、かんたん操作の自動ねらい
import type { EasyButtons } from './assist'
import { LEVELS, type Level } from './cpu'
import type { KindName } from './kinds'
import { ARENA, gap, idle3, onRoof, ripe, type Input3, type Way, type World3 } from './sim3'

const angle = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.atan2(b.x - a.x, b.z - a.z)

/** 飛んでくる玉や、迫る大技があるか */
function incoming(w: World3, who: number) {
  const me = w.fighters[who]
  return w.shots.some((s) => {
    if (s.owner === who || s.age < 0 || s.spent) return false
    const d = gap(me, s)
    if (s.ring !== undefined) return me.ground !== null && d - s.ring > 0 && d - s.ring < 90
    return ['arrow', 'tessen', 'tornado'].includes(s.kind) && d < 360 && (me.x - s.x) * s.vx + (me.z - s.z) * s.vz > 0
  })
}

/** わざの使い分け。距離とキャラで決める */
function pick(kind: KindName, d: number, w: World3, who: number, r: number): Way | null {
  const me = w.fighters[who]
  const foe = w.fighters[1 - who]
  switch (kind) {
    case 'guren':
      return me.blaze <= 0 && d > 320 ? 'back' : d > 170 && d < 560 ? 'front' : foe.state === 'attack' && d < 170 ? 'none' : null
    case 'gougan':
      if (foe.kind === 'shigure' && d > 160 && d < 480 && r < 0.6) return 'front' // 弓には、つかみに飛び込む
      return d < 200 && (foe.state === 'shield' || r < 0.45) ? 'front' : d < 540 && foe.ground ? 'back' : d > 540 && r < 0.3 ? 'none' : null
    case 'shigure':
      return d < 230 ? 'front' : d < 460 && r < 0.35 ? 'back' : r < 0.7 ? 'none' : null
    case 'hayate':
      return d > 200 && d < 800 && r < 0.26 ? 'front' : d > 140 ? (r < 0.75 ? 'none' : 'back') : null
    case 'yugen':
      return d > 130 && d < 270 && r < 0.6 ? 'front' : d < 140 ? 'back' : 'none'
  }
}

/** 決め手にならないうちに、奥義を使ってしまう割合 */
const LOOSE = 0.11

/** とどめの「わざ」。間合いで選ぶ */
function finisher(kind: KindName, d: number, r: number): Way | null {
  switch (kind) {
    case 'guren':
      return d < 125 ? (r < 0.6 ? 'back' : r < 0.85 ? 'front' : 'none') : d < 380 ? 'front' : null
    case 'gougan':
      return d < 190 ? (r < 0.6 ? 'front' : 'back') : d < 480 ? 'back' : null
    case 'shigure':
      return d < 170 ? (r < 0.5 ? 'back' : 'none') : d < 560 ? (r < 0.75 ? 'none' : 'back') : null
    case 'hayate':
      return d < 700 ? (r < 0.45 ? 'front' : r < 0.75 ? 'back' : 'none') : null
    case 'yugen':
      return d < 135 ? 'back' : d < 270 ? (r < 0.6 ? 'front' : 'none') : r < 0.5 ? 'none' : null
  }
}

export function createCpu3(who: 0 | 1, name: Level = 'normal', random: () => number = Math.random) {
  const level = LEVELS[name]
  let plan = idle3()
  let hold = 0
  let wait = 0
  let side = 1
  let chance = -1

  return (w: World3): Input3 => {
    const me = w.fighters[who]
    const foe = w.fighters[1 - who]
    const cam = angle(me, foe)

    // 落ちそう：中央へ戻る
    if (!me.ground && !onRoof(me, -10)) {
      hold = wait = 0
      const back = { ...idle3(angle(me, { x: 0, z: 0 })), y: -1 }
      if (me.state !== 'free') return back
      if (me.vy > 2 && me.y > -130 && me.jumps > 0) back.jump = !me.prev.jump
      else if (me.vy > 0 && me.y > 40 && me.jumps === 0) back.special = !me.prev.special
      return back
    }
    // 飛ばした相手を、追いかけて空中で続ける
    if ((me.chase ?? 0) > 0 && foe.state === 'hurt' && me.state !== 'dodge' && Math.hypot(foe.x, foe.z) < ARENA + 40) {
      if (chance < 0) chance = random()
      if (chance < level.attack * 0.5) return { ...idle3(cam), dodge: !me.prev.dodge }
    } else chance = -1
    if (hold > 0) {
      hold--
      return { ...plan, cam }
    }
    Object.assign(plan, { attack: false, special: false, jump: false, dodge: false, ult: false })
    if (wait-- > 0) return { ...plan, cam }
    wait = Math.round(level.rate * (0.6 + random() * 0.8))
    plan = idle3(cam)

    const d = gap(me, foe)
    const dy = foe.y - me.y
    const edge = Math.max(Math.abs(me.x), Math.abs(me.z)) > ARENA - 130
    const home = () => {
      // 端にいるときは、中央の向きへ歩く
      const a = angle(me, { x: 0, z: 0 }) - cam
      plan.y = -Math.cos(a)
      plan.x = -Math.sin(a)
    }
    if (random() < 0.15) side = -side
    if (foe.state === 'gone' || foe.safe > 30 || !onRoof(foe, 40)) {
      if (edge || Math.hypot(me.x, me.z) > 220) home()
      return { ...plan }
    }
    if (random() < level.miss) {
      if (random() < 0.4) plan.x = side * 0.5
      return { ...plan }
    }

    const doom = w.shots.find((s) => s.owner !== who && ['hammer', 'spear', 'gale', 'maw'].includes(s.kind) && !s.spent && gap(s, me) < s.w + 60)
    if (doom && random() < level.guard + 0.2) {
      const a = angle(doom, me) - cam
      plan.y = -Math.cos(a)
      plan.x = -Math.sin(a)
      if (edge) home()
      plan.dodge = me.dodgeCool <= 0
      return { ...plan }
    }
    const danger = incoming(w, who)
    const threat = danger || ((foe.state === 'attack' || foe.state === 'charge') && d < 190 && Math.abs(dy) < 130)
    if (threat) {
      const r = random()
      if (me.kind === 'guren' && !danger && r < level.guard * 0.4) {
        plan.special = true
        plan.way = 'none'
        return { ...plan }
      }
      if (danger && r < level.dodge + 0.2) {
        // 横へ動いてかわす、または跳ぶ
        plan.x = side
        if (me.dodgeCool <= 0 && random() < 0.5) plan.dodge = true
        else plan.jump = me.ground !== null
        if (edge) home()
        return { ...plan }
      }
      if (me.ground && random() < level.guard) {
        plan.shield = true
        wait = 16
        return { ...plan }
      }
    }
    // 奥義は、決め手になるまで温存しがち
    if (me.gauge >= 100 && d < (me.kind === 'guren' ? 560 : 900) && foe.safe <= 0 && foe.ground && !['shield', 'dodge'].includes(foe.state) && !['rise', 'steam'].includes(foe.state === 'attack' ? foe.move : '') && random() < level.ult * (foe.damage >= 106 ? 2.4 : LOOSE)) {
      plan.ult = true
      return { ...plan }
    }

    const archer = me.kind === 'shigure'
    // 撃破できそうなら、とどめの「わざ」を狙う
    if (ripe(foe) && me.gauge < 100 && Math.abs(dy) < 130 && random() < level.attack * 0.75) {
      const way = finisher(me.kind, d, random())
      if (way) {
        plan.special = true
        plan.way = way
        return { ...plan }
      }
    }
    if (random() < level.attack * (archer ? 0.45 : 0.4) && Math.abs(dy) < 120) {
      const way = pick(me.kind, d, w, who, random())
      if (way) {
        plan.special = true
        plan.way = way
        return { ...plan }
      }
    }
    if (archer && foe.kind === 'hayate' && !foe.ground && d < 330 && random() < level.attack * 0.6) {
      // 空から来る相手は、2本の矢で打ち落とす
      Object.assign(plan, { attack: true, way: 'side' })
      hold = 3
      return { ...plan }
    }
    if (archer && d < 140 && Math.abs(dy) < 100 && random() < level.attack * 0.8) {
      // 近づかれたら、足もとを払って押し返す
      Object.assign(plan, { attack: true, way: 'back' })
      hold = 3
      return { ...plan }
    }
    const reach = me.kind === 'yugen' ? 190 : me.kind === 'hayate' ? 150 : 135
    if (random() < level.attack && Math.abs(dy) < 110 && (archer ? d > 150 : d < reach)) {
      plan.attack = true
      const r = random()
      plan.way = archer ? 'front' : r < 0.32 ? 'none' : r < 0.72 ? 'front' : r < 0.86 ? 'side' : 'back'
      hold = foe.state === 'dizzy' || (foe.damage > 90 && random() < level.charge * 0.6) ? 26 : 3
      return { ...plan }
    }
    if (dy < -110 && d < 220 && random() < 0.7) {
      if (me.ground || me.jumps > 0) plan.jump = true
      plan.attack = !me.ground && dy > -200
      plan.y = -1
      return { ...plan }
    }
    // 歩く：近づく、間合いを取る、回り込む
    if (archer) plan.y = d < 430 ? 0.9 : d > 760 ? -1 : 0
    else plan.y = -1
    plan.x = side * (archer || random() < 0.35 ? 0.7 : 0.15)
    if (edge && (archer || d > 260)) home()
    if (me.kind === 'hayate' && d < 260 && random() < 0.35) plan.jump = true
    return { ...plan }
  }
}

export function createAssist3(who: 0 | 1) {
  let still = 0
  let guard = 0
  let way: Way = 'none'
  let held = false
  return (w: World3, b: EasyButtons & { y: number; cam: number }): Input3 => {
    const me = w.fighters[who]
    const foe = w.fighters[1 - who]
    const d = gap(me, foe)
    const pressing = b.attack || b.special
    if (pressing && !held) {
      if (b.special) way = pick(me.kind, d, w, who, 0.3) ?? 'none'
      else way = me.kind === 'shigure' ? (d < 110 ? 'back' : 'front') : d < 100 && foe.damage < 50 ? 'none' : 'front'
    }
    const aiming = pressing || me.buffer.attack > 0 || me.buffer.special > 0
    held = pressing
    still = b.x || b.y || b.jump || b.dodge || b.ult || pressing ? 0 : still + 1
    const threat = incoming(w, who) || (foe.state === 'attack' && d < 200 && Math.abs(foe.y - me.y) < 140)
    if (still > 10 && threat) guard = 12
    else if (guard > 0) guard--
    if (!still) guard = 0
    return { x: b.x, y: b.y, cam: b.cam, way: aiming ? way : undefined, jump: b.jump, attack: b.attack, special: b.special, shield: guard > 0, dodge: b.dodge, ult: b.ult }
  }
}
