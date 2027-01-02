// Q3 frames are independent, so a receiver can join at any point.
export const blocks = [120, 240, 360, 480, 720, 960, 1200, 1400, 1800]
export const LIMIT = 100 * 1024 * 1024
const encode = bytes => btoa(String.fromCharCode(...bytes))
const decode = text => Uint8Array.from(atob(text), c => c.charCodeAt(0))

async function digest(bytes) {
  return encode(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)))
}

export async function prepare(file, block = 240) {
  if (block!==60 && !blocks.includes(block)) throw Error('无效的分块大小')
  const id = crypto.getRandomValues(new Uint32Array(1))[0]
  if (file.size > LIMIT) throw Error('文件超过 100 MiB，请选择小一点的文件。')
  const bytes = new Uint8Array(await file.arrayBuffer())
  const name = encode(new TextEncoder().encode(file.name))
  if (name.length > 344) throw Error('请缩短文件名后重试。')
  const hash = await digest(bytes)
  const header = ['Q3:'+block+':'+id, hash, bytes.length, name].join('|')
  const count = Math.max(1, Math.ceil(bytes.length / block))
  return {count, hash, id, block, group(start,stop,serial) {
    if (![60,120].includes(block) || start<0 || stop>count || stop<=start || stop-start>(block===60?4:15)) throw Error('分组越界')
    return [(block===60?'Q5:':'Q4:')+id,hash,bytes.length,name,start,serial,
      encode(bytes.subarray(start*block,stop*block))].join('|')
  }, frame(sequence) {
    const i = sequence % count
    return [header, sequence, encode(bytes.subarray(i * block, (i + 1) * block))].join('|')
  }}
}

export class Receiver {
  received = 0
  accept(text,internal=false) {
    this.event = null
    if (text.length > 2953) return false
    const fields = text.split('|')
    const [version, hash, length, filename, index, data] = fields
    const legacy = version === 'Q2'
    if (!legacy && !/^Q3:[0-9]{2,4}:[0-9]{1,10}$/.test(version)) return false
    const block = legacy ? 240 : Number(version.split(':')[1])
    if (!blocks.includes(block) && !(internal && block===60)) return false
    const size = Number(length), sequence = Number(index)
    const count = Math.max(1, Math.ceil(size / block))
    const i = sequence % count
    const key = fields.slice(0,4).join('|')
    if (fields.length !== 6 || !/^[A-Za-z0-9+/]{43}=$/.test(hash) ||
        !/^\d+$/.test(length) || size > LIMIT || !/^\d+$/.test(index) ||
        sequence > 0xffffffff || (legacy && sequence >= count) || filename.length > 344 ||
        (legacy ? this.seen?.[i] : sequence === this.lastSequence || (sequence < this.lastSequence && this.seen?.[i])) ||
        (this.key && this.key !== key)) return false
    try {
      const name = new TextDecoder('utf-8',{fatal:true}).decode(decode(filename))
        .replace(/[\\/\x00-\x1f\u202a-\u202e]/g, '_')
      const bytes = decode(data)
      if (!name || bytes.length !== Math.min(block, size - block * i)) return false
      if (!this.key) {
        this.bytes = new Uint8Array(size)
        this.seen = new Uint8Array(count)
        Object.assign(this, {key, name, hash, size, count, block})
      }
      if (!legacy) this.lastSequence = Math.max(sequence, this.lastSequence ?? 0)
      const fresh = !this.seen?.[i]
      this.event = {i, sequence: legacy ? null : sequence, bytes: fresh ? bytes.length : 0, fresh}
      if (!fresh) return false
      this.bytes.set(bytes, i * block)
      this.seen[i] = 1
      this.received++
      return true
    } catch { return false }
  }

  async assemble() {
    if (this.received !== this.count) throw Error('尚未收齐')
    const bytes = this.bytes
    if (await digest(bytes) !== this.hash) throw Error('文件校验失败，请重新扫描。')
    return new Blob([bytes], {type:'application/octet-stream'})
  }
}

export function draw(canvas, text, generator) {
  const qr = generator(0, text.length > 2331 ? 'L' : 'M')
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
