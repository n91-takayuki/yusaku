// 5体の機械の武者を、名前で呼び出す
import type { KindName } from './kinds'
import { Gougan3D, hammer } from './gougan3d'
import { Guren3D, odachi } from './guren3d'
import { fan, Hayate3D } from './hayate3d'
import type { Arm, Machine } from './rig3d'
import { bow, Shigure3D } from './shigure3d'
import type { Skin } from './warriors'
import { sickle, Yugen3D } from './yugen3d'

const CAST = { guren: Guren3D, gougan: Gougan3D, shigure: Shigure3D, hayate: Hayate3D, yugen: Yugen3D }
const ARMS: Record<KindName, (s: Skin) => Arm> = { guren: odachi, gougan: hammer, shigure: bow, hayate: fan, yugen: sickle }
export const machine = (kind: KindName, skin: Skin): Machine => new CAST[kind](skin)
/** 武器。手の位置が原点、+x が先端 */
export const armOf = (kind: KindName, skin: Skin) => ARMS[kind](skin)
