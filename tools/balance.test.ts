import { test } from 'vitest'
import { measure, report } from '../src/balance'
test('計測', () => console.log(report('3D', measure(Number(process.env.EACH ?? 24)))), 300_000)
