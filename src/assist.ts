// かんたん操作：押したボタンと状況から、向きとガードを自動で決める
import { FLOOR, type Input, type World } from './sim'

export interface EasyButtons {
  x: number
  jump: boolean
  attack: boolean
  special: boolean
  dodge: boolean
  ult: boolean
}

export function createAssist(who: 0 | 1) {
  let still = 0
  let guard = 0
  let aim = { x: 0, y: 0 }
  let held = false

  return (w: World, b: EasyButtons): Input => {
    const me = w.fighters[who]
    const foe = w.fighters[1 - who]
    const dx = foe.x - me.x
    const dy = foe.y - me.y
    const near = Math.abs(dx)
    const to = Math.sign(dx) || 1

    const pressing = b.attack || b.special
    if (pressing && !held) {
      const falling = !me.ground && (Math.abs(me.x) > FLOOR || me.y > 0)
      if (b.special) {
        if (falling) aim = { x: -Math.sign(me.x) * 0.4, y: -1 }
        else if (me.kind === 'shigure') aim = near < 150 ? { x: to, y: 0 } : near < 260 ? { x: 0, y: 1 } : { x: 0, y: 0 }
        else if (me.kind === 'yugen') aim = near < 110 ? { x: 0, y: 1 } : near < 270 && Math.abs(dy) < 70 ? { x: to, y: 0 } : { x: 0, y: 0 }
        else if (me.kind === 'hayate') aim = near < 130 ? { x: 0, y: 1 } : near < 260 ? { x: to, y: 0 } : { x: 0, y: 0 }
        else if (me.kind === 'gougan') aim = near < 170 && Math.abs(dy) < 80 ? { x: to, y: 0 } : { x: 0, y: 1 }
        else aim = foe.state === 'attack' && near < 170 ? { x: 0, y: 0 } : near < 110 && Math.abs(dy) < 120 ? { x: 0, y: 1 } : { x: to, y: 0 }
      } else if (near < 90 && dy < -80) aim = { x: 0, y: -1 }
      else if (!me.ground && near < 60 && dy > 50) aim = { x: 0, y: 1 }
      else if (near < 60 && foe.damage < 30 && me.kind !== 'shigure') aim = { x: 0, y: 0 }
      else aim = { x: b.x || to, y: 0 }
    }
    // 技の先行入力が残っている間は、決めた向きを保つ
    const aiming = pressing || me.buffer.attack > 0 || me.buffer.special > 0
    held = pressing

    still = b.x || b.jump || b.dodge || b.ult || pressing ? 0 : still + 1
    const threat =
      (foe.state === 'attack' && near < 160 && Math.abs(dy) < 140) ||
      w.shots.some((s) => s.owner !== who && s.age >= 0 && !s.spent && s.vx !== 0 && Math.sign(me.x - s.x) === Math.sign(s.vx) && Math.abs(me.x - s.x) < 170)
    if (still > 10 && threat) guard = 12
    else if (guard > 0) guard--
    if (!still) guard = 0

    return {
      x: aiming ? aim.x : b.x,
      y: aiming ? aim.y : 0,
      jump: b.jump,
      attack: b.attack,
      special: b.special,
      shield: guard > 0,
      dodge: b.dodge,
      ult: b.ult,
    }
  }
}
