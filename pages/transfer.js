// Q2 frames are independent, so a receiver can join at any point.
const BLOCK = 240
export const LIMIT = 1024 * 1024
const encode = bytes => btoa(String.fromCharCode(...bytes))
const decode = text => Uint8Array.from(atob(text), c => c.charCodeAt(0))

async function digest(bytes) {
  return encode(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)))
}

export async function prepare(file) {
  if (file.size > LIMIT) throw Error('文件超过 1 MiB，请选择小一点的文件。')
  const bytes = new Uint8Array(await file.arrayBuffer())
  const name = encode(new TextEncoder().encode(file.name))
  if (name.length > 344) throw Error('请缩短文件名后重试。')
  const header = ['Q2', await digest(bytes), bytes.length, name].join('|')
  const count = Math.max(1, Math.ceil(bytes.length / BLOCK))
  return {count, frame(i) {
    return [header, i, encode(bytes.subarray(i * BLOCK, (i + 1) * BLOCK))].join('|')
  }}
}

export class Receiver {
  parts = new Map()
  accept(text) {
    if (!text.startsWith('Q2|') || text.length > 750) return false
    const fields = text.split('|')
    const [, hash, length, filename, index, data] = fields
    const size = Number(length), i = Number(index)
    const count = Math.max(1, Math.ceil(size / BLOCK))
    const key = fields.slice(0,4).join('|')
    if (fields.length !== 6 || !/^[A-Za-z0-9+/]{43}=$/.test(hash) ||
        !/^\d+$/.test(length) || size > LIMIT || !/^\d+$/.test(index) ||
        i >= count || filename.length > 344 || this.parts.has(i) ||
        (this.key && this.key !== key)) return false
    try {
      const name = new TextDecoder('utf-8',{fatal:true}).decode(decode(filename))
        .replace(/[\\/\x00-\x1f\u202a-\u202e]/g, '_')
      const bytes = decode(data)
      if (!name || bytes.length !== Math.min(BLOCK, size - BLOCK * i)) return false
      Object.assign(this, {key, name, hash, size, count})
      this.parts.set(i, bytes)
      return true
    } catch { return false }
  }

  async assemble() {
    if (this.parts.size !== this.count) throw Error('尚未收齐')
    const bytes = new Uint8Array(this.size)
    for (const [i, part] of this.parts) bytes.set(part, i * BLOCK)
    if (await digest(bytes) !== this.hash) throw Error('文件校验失败，请重新扫描。')
    return new Blob([bytes], {type:'application/octet-stream'})
  }
}

export function draw(canvas, text, generator) {
  const qr = generator(0, 'M')
  qr.addData(text)
  qr.make()
  const n = qr.getModuleCount(), scale = 8
  canvas.width = canvas.height = (n + 8) * scale
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = 'white'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.fillStyle = 'black'
  for (let y=0; y<n; y++) for (let x=0; x<n; x++) {
    if (qr.isDark(y,x)) ctx.fillRect((x+4)*scale,(y+4)*scale,scale,scale)
  }
}
