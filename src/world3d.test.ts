// 背中越しのカメラが、どんな試合でも2人を画面に収めているか（絵は描かずに確かめる）
import * as T from 'three'
import { expect, test } from 'vitest'
import { createCpu3 } from './cpu3'
import type { KindName } from './kinds'
import { seeded } from './balance'
import { createWorld3, step3 } from './sim3'
import { World3D } from './world3d'

const KINDS: KindName[] = ['guren', 'gougan', 'shigure', 'hayate', 'yugen']

function camera(w: number, h: number, range: 'near' | 'mid' | 'far') {
  return Object.assign(Object.create(World3D.prototype), {
    camera: new T.PerspectiveCamera(52, w / h, 12, 14000), eye: new T.Vector3(), look: new T.Vector3(),
    yaw: 0, pitch: 0.3, shake: 0, pull: 0, punch: 0, fatal: 0, w, h, tops: [], lock: true, range, fx: { clear() {} },
  })
}

test.each([
  ['横', 1180, 820], ['縦', 820, 1180],
] as const)('%s向きで、2人がいつも画面に入る', (name, wide, high) => {
  for (const range of ['near', 'mid', 'far'] as const) {
    let [frames, me, foe, back] = [0, 0, 0, 0]
    for (let n = 0; n < 15; n++) {
      const w = createWorld3([KINDS[n % 5], KINDS[(n * 2 + 1) % 5]], (['dusk', 'lake', 'snow'] as const)[n % 3])
      const cpus = [0, 1].map((i) => createCpu3(i as 0 | 1, 'normal', seeded(n * 31 + i * 99 + 1)))
      const cam = camera(wide, high, range)
      cam.home(w)
      for (let t = 0; t < 60 * 60 && w.phase !== 'over'; t++) {
        step3(w, [cpus[0](w), cpus[1](w)])
        cam.chase(w, false)
        if (w.phase !== 'play' || w.fighters.some((f) => f.state === 'gone')) continue
        const seen = w.fighters.map((f) => cam.spot(f.x, f.y - 45, f.z)).map((p) => p.front && p.x > 0 && p.x < wide && p.y > 0 && p.y < high)
        frames++
        if (!seen[0]) me++
        if (!seen[1]) foe++
        back += Math.hypot(cam.eye.x - w.fighters[0].x, cam.eye.y + w.fighters[0].y, cam.eye.z - w.fighters[0].z)
      }
    }
    console.log(`${name} ${range}: 自分が外 ${((me / frames) * 100).toFixed(2)}% 相手が外 ${((foe / frames) * 100).toFixed(2)}% 平均の距離 ${(back / frames).toFixed(0)}`)
    expect(me / frames).toBeLessThan(0.01)
    expect(foe / frames).toBeLessThan(0.01)
  }
})
