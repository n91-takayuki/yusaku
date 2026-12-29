// 舞台ごとの色。2D と 3D で同じものを使う
import type { StageName } from './stages'

export interface Scenery {
  sky: [string, string, string, string] // 上から下へ
  orb: string // 太陽・月
  orbAt: [x: number, y: number, r: number]
  cloud: [string, string]
  far: [string, string]
  tile: string
  tileDark: string
  tileLight: string
  cap: string // 足もとの面
  base: string
  beam: string
  board: string
  lamp: string
  light: string // 3D の光
  shade: string
}

export const SCENERY: Record<StageName, Scenery> = {
  dusk: {
    sky: ['#4b3a78', '#c9587a', '#ff9d5c', '#ffd27a'], orb: '#ffe9b0', orbAt: [0.68, 0.6, 120],
    cloud: ['rgba(255,214,170,.42)', 'rgba(122,62,112,.32)'], far: ['#a34a6b', '#6b3560'],
    tile: '#39527a', tileDark: '#263a5e', tileLight: '#5f7fae', cap: '#86a4cc', base: '#6a3b35', beam: '#8f5545',
    board: '#c98a55', lamp: '#ffb648', light: '#ffd9a8', shade: '#8a5aa8',
  },
  lake: {
    sky: ['#070b22', '#142a5c', '#2b5a8c', '#7fb4c8'], orb: '#fff8dc', orbAt: [0.3, 0.3, 92],
    cloud: ['rgba(190,215,245,.2)', 'rgba(20,34,80,.4)'], far: ['#1f3f6b', '#132a50'],
    tile: '#b8392f', tileDark: '#6e1a1c', tileLight: '#e8674c', cap: '#d9a066', base: '#4a2b2a', beam: '#7a4636',
    board: '#a8683c', lamp: '#ffd76a', light: '#cfe2ff', shade: '#2c4a90',
  },
  snow: {
    sky: ['#53688c', '#8ea6c2', '#c9d8e6', '#eef4f8'], orb: '#ffffff', orbAt: [0.55, 0.28, 74],
    cloud: ['rgba(255,255,255,.55)', 'rgba(120,142,175,.35)'], far: ['#9db2c9', '#768fae'],
    tile: '#3d4a63', tileDark: '#252f45', tileLight: '#66779a', cap: '#ffffff', base: '#544a4c', beam: '#7c6b66',
    board: '#8c6a50', lamp: '#ff8f5a', light: '#ffffff', shade: '#8fa6cc',
  },
}
