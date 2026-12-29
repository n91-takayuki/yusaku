import { KINDS } from './kinds'
import { FLOOR, idle, type Input, type World } from './sim'

/**
 * CPU の強さ。rate は判断の間隔、guard は守る確率、attack は近くで攻める確率、
 * dodge は回避、ult は奥義を使う確率。
 * charge はチャンスでためる確率、miss は相手に近づかずにぼんやりする確率
 */
export const LEVELS = {
  easy: { rate: 32, guard: 0.05, attack: 0.36, charge: 0.1, miss: 0.35, dodge: 0.03, ult: 0.12 },
  normal: { rate: 15, guard: 0.35, attack: 0.62, charge: 0.5, miss: 0, dodge: 0.18, ult: 0.4 },
  hard: { rate: 8, guard: 0.6, attack: 0.82, charge: 0.6, miss: 0, dodge: 0.4, ult: 0.7 },
}
export type Level = keyof typeof LEVELS

export function createCpu(who: 0 | 1, name: Level = 'normal', random: () => number = Math.random) {
  const level = LEVELS[name]
  let plan = idle()
  let hold = 0 // 攻撃ボタンを押し続ける残り
  let wait = 0

  return (w: World): Input => {
    const me = w.fighters[who]
    const foe = w.fighters[1 - who]
    const away = Math.abs(me.x) > FLOOR - 10
    const home = -Math.sign(me.x)

    // 屋根の外：戻ることを最優先にする
    if (!me.ground && away) {
      hold = 0
      wait = 0
      const input = { ...idle(), x: home }
      if (me.state !== 'free') return input
      if (me.vy > 2 && me.y > -130 && me.jumps > 0) input.jump = !me.prev.jump
      else if (me.vy > 0 && me.y > 40 && me.jumps === 0) {
        input.y = -1
        input.x = home * 0.6
        input.special = !me.prev.special
      }
      return input
    }

    if (hold > 0) {
      hold--
      return { ...plan }
    }
    plan.attack = plan.special = plan.jump = plan.dodge = plan.ult = false
    if (wait-- > 0) return { ...plan }
    wait = Math.round(level.rate * (0.6 + random() * 0.8))
    plan = idle()

    const dx = foe.x - me.x
    const dy = foe.y - me.y
    const near = Math.abs(dx)
    const to = Math.sign(dx) || 1

    // ふちの近くでは中央へ戻る。相手がいない間も中央で待つ
    if (foe.state === 'gone' || foe.safe > 30 || (Math.abs(foe.x) > FLOOR + 40 && Math.abs(me.x) > FLOOR - 130)) {
      plan.x = Math.abs(me.x) > 90 ? home : 0
      return { ...plan }
    }

    if (random() < level.miss) {
      plan.x = random() < 0.3 ? home * 0.5 : 0
      return { ...plan }
    }

    const k = KINDS[me.kind]
    const danger = w.shots.some((s) => s.owner !== who && s.age >= 0 && !s.spent && (s.kind === 'arrow' || s.kind === 'wave' || s.kind === 'tessen' || s.kind === 'tornado') && Math.sign(me.x - s.x) === Math.sign(s.vx) && Math.abs(me.x - s.x) < 190)
    const threat = ((foe.state === 'attack' || foe.state === 'charge') && near < 150 && Math.abs(dy) < 130) || danger
    // 大槌の影や、矢の雨からは逃げる
    const doom = w.shots.find((s) => s.owner !== who && (s.kind === 'hammer' || s.kind === 'spear' || s.kind === 'gale' || s.kind === 'maw') && !s.spent && Math.abs(s.x - me.x) < s.w + 70)
    if (doom && random() < level.guard + 0.2) {
      plan.x = (Math.sign(me.x - doom.x) || 1) * (Math.abs(me.x) > FLOOR - 60 ? -1 : 1)
      plan.dodge = me.dodgeCool <= 0
      return { ...plan }
    }
    // 紅蓮は返し技、剛巌は岩壁で受ける
    if (threat && me.kind === 'guren' && !danger && random() < level.guard * 0.5) {
      plan.special = true
      return { ...plan }
    }
    if (danger && me.kind === 'gougan' && me.ground && me.face === to && random() < level.guard * 0.7) {
      plan.special = true
      return { ...plan }
    }
    if (danger && !k.range && near > 150 && random() < 0.35 + level.dodge) {
      plan.x = to
      if (me.dodgeCool <= 0 && random() < 0.5) plan.dodge = true
      else plan.jump = me.ground !== null
      return { ...plan }
    }
    if (threat && me.ground && random() < level.guard) {
      plan.shield = true
      wait = 16
      return { ...plan }
    }

    if (threat && me.dodgeCool <= 0 && random() < level.dodge) {
      plan.dodge = true
      plan.x = Math.abs(me.x + to * 170) < FLOOR ? to : 0
      wait = 12
      return { ...plan }
    }
    if (me.gauge >= 100 && near < (me.kind === 'guren' ? 480 : 900) && Math.abs(dy) < 150 && foe.safe <= 0 && random() < level.ult) {
      plan.ult = true
      return { ...plan }
    }

    if (k.range) {
      const wall = Math.abs(me.x) > FLOOR - 110
      if (near < 150 && Math.abs(dy) < 100) {
        // 近づかれた：下がるか、足もとを払う
        const r = random()
        if (r < level.attack * 0.6 && !wall) {
          plan.special = true
          plan.x = to
        } else if (r < level.attack) {
          plan.attack = true
          plan.y = random() < 0.6 ? 1 : 0
          hold = 3
        } else plan.x = wall ? to : -to
        if (wall && random() < 0.4) plan.jump = true
        return { ...plan }
      }
      if (random() < level.attack) {
        if (Math.abs(dy) < 70) {
          const r = random()
          if (r < 0.16 && near < 330) {
            plan.special = true
            plan.y = 1
          } else if (r < 0.4 && me.face === to) plan.special = true
          else {
            plan.attack = true
            plan.x = to
            hold = random() < level.charge && near > 260 ? 34 : 3
          }
        } else if (dy < 0 && near < 110) {
          plan.attack = true
          plan.y = -1
          hold = 3
        } else if (dy > 0 && !me.ground) {
          plan.attack = true
          plan.x = near > 90 ? to : 0
          plan.y = near > 90 ? 0 : 1
        } else plan.x = to * 0.6
        return { ...plan }
      }
      plan.x = near < k.range ? (wall ? 0 : -to) : near > k.range + 160 ? to : 0
      return { ...plan }
    }
    if (me.kind === 'yugen' && Math.abs(dy) < 80 && random() < level.attack) {
      const r = random()
      if (near > 105 && near < 215) {
        // 鎖の届く間合い
        plan.x = to
        if (r < 0.3) plan.special = true
        else {
          plan.attack = true
          hold = random() < level.charge * 0.5 ? 22 : 3
        }
        return { ...plan }
      }
      if (near >= 215 && r < 0.45) {
        if (near < 270 && me.face === to && r < 0.15) plan.x = to
        plan.special = true
        return { ...plan }
      }
      if (near <= 105 && r < 0.3) {
        plan.special = true
        plan.y = 1
        return { ...plan }
      }
    }
    if (me.kind === 'hayate' && random() < level.attack * 0.7) {
      const r = random()
      if (foe.kind === 'shigure' && near > 90 && near < 330 && Math.abs(dy) < 90 && r < 0.6) {
        // 弓には、疾駆けで一気に間合いを詰める
        plan.special = true
        plan.x = to
        return { ...plan }
      }
      if (near > 170 && Math.abs(dy) < 80 && r < (foe.kind === 'shigure' ? 0.7 : 0.4)) {
        if (r < 0.22) plan.y = 1
        plan.special = me.face === to
        if (!plan.special) Object.assign(plan, { x: to * 0.5, y: 0 })
        return { ...plan }
      }
      if (near < 260 && near > 60 && r < 0.8) {
        // 飛びかかって、空中から攻める
        plan.x = to
        if (me.ground || (me.jumps > 1 && me.vy > 2)) plan.jump = true
        else plan.attack = near < 120
        return { ...plan }
      }
    }
    // ガードしている相手は、つかむ
    if (me.kind === 'gougan' && near < 170 && Math.abs(dy) < 70 && random() < (foe.state === 'shield' ? level.attack : level.attack * 0.25)) {
      plan.special = true
      plan.x = to
      return { ...plan }
    }

    if (near < 105 && Math.abs(dy) < 95) {
      if (random() < level.attack) {
        plan.attack = true
        const r = random()
        if (r < 0.3) plan.x = 0
        else if (r < 0.72) plan.x = to
        else if (r < 0.88) plan.y = -1
        else plan.y = 1
        // 相手のダメージが多いときや、ふらついているときは、ためて打つ
        const greedy = foe.state === 'dizzy' || (foe.damage > 70 && random() < level.charge)
        hold = greedy ? 28 : 3
      } else plan.x = random() < 0.4 ? -to : 0
      return { ...plan }
    }
    if (dy < -95 && near < 170) {
      plan.x = near > 30 ? to : 0
      if (me.ground) plan.jump = random() < 0.7
      else {
        plan.y = -1
        plan.x = 0
        plan.attack = random() < 0.6
      }
      return { ...plan }
    }
    if (dy > 120 && me.ground?.thin) {
      plan.y = 1
      wait = 14
      return { ...plan }
    }
    const r = random()
    if (me.kind === 'gougan' && near > 130 && near < 340 && Math.abs(dy) < 50 && r < 0.25) {
      plan.special = true
      plan.y = 1
    } else if (me.kind === 'guren' && near < 150 && Math.abs(dy) < 90 && r < 0.2) {
      plan.special = true
      plan.y = 1
    } else if (me.kind === 'guren' && near > 140 && near < 330 && Math.abs(dy) < 60 && r < 0.42 && Math.abs(foe.x) < FLOOR - 120) {
      plan.x = to
      plan.special = true
    } else {
      plan.x = to
      if (r > 0.88) plan.jump = true
    }
    return { ...plan }
  }
}
