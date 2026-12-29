// 自分で持っている曲を、この端末の中だけで流す。ファイルはどこにも送らない
import { audio, unlock } from './sound'

const NAME = 'yusaku-music'
const open = () =>
  new Promise<IDBDatabase>((done, fail) => {
    const r = indexedDB.open(NAME, 1)
    r.onupgradeneeded = () => r.result.createObjectStore('songs')
    r.onsuccess = () => done(r.result)
    r.onerror = () => fail(r.error)
  })
async function store<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>) {
  const db = await open()
  try {
    return await new Promise<T>((done, fail) => {
      const r = work(db.transaction('songs', mode).objectStore('songs'))
      r.onsuccess = () => done(r.result)
      r.onerror = () => fail(r.error)
    })
  } finally {
    db.close()
  }
}

const player = new Audio()
player.loop = true
let gain: GainNode | null = null
export const own = { name: '' }

function load(file: Blob, name: string) {
  if (player.src) URL.revokeObjectURL(player.src)
  player.src = URL.createObjectURL(file)
  own.name = name
}
/** 前に選んだ曲を読み込む */
export async function recall() {
  try {
    const saved = await store<{ file: Blob; name: string } | undefined>('readonly', (s) => s.get('battle'))
    if (saved) load(saved.file, saved.name)
  } catch {
    // 保存できない環境では、選んだときだけ流せる
  }
}
/** 選んだ曲を使う。流せない形式なら false */
export async function choose(file: File) {
  const probe = new Audio()
  const url = URL.createObjectURL(file)
  const fine = await new Promise<boolean>((done) => {
    probe.oncanplay = () => done(true)
    probe.onerror = () => done(false)
    setTimeout(() => done(false), 8000)
    probe.src = url
    probe.load()
  })
  URL.revokeObjectURL(url)
  if (!fine) return false
  load(file, file.name)
  try {
    await store('readwrite', (s) => s.put({ file, name: file.name }, 'battle'))
  } catch {
    // 容量が足りないときは、今回だけ使う
  }
  return true
}
export async function forget() {
  player.pause()
  player.removeAttribute('src')
  own.name = ''
  try {
    await store('readwrite', (s) => s.delete('battle'))
  } catch {
    // 何も保存されていない
  }
}
/** 毎コマ呼ぶ。on の間だけ流し、level で音量を変える */
export function playOwn(on: boolean, level = 1) {
  if (!own.name) return
  const ctx = audio()
  if (on && player.paused) {
    if (!ctx) return
    if (!gain) {
      gain = ctx.createGain()
      ctx.createMediaElementSource(player).connect(gain).connect(ctx.destination)
    }
    unlock()
    void player.play().catch(() => {})
  } else if (!on && !player.paused) {
    player.pause()
    player.currentTime = 0
  }
  if (gain && ctx) gain.gain.setTargetAtTime(level * 0.8, ctx.currentTime, 0.08)
}
