// A1: 16-FSK at 15 ms/symbol, with an independent sync word and CRC per packet.
// Each packet maps to one 120-byte Q3 frame. No audio recordings are stored.
export const AUDIO_BLOCK = 120
const PERIOD = .015
const SYNC = [0,15,0,15,3,12,5,9,1,14,7,4,11,2,13,6]
const MIN = 53, MAX = 56 + 258 + 240
const frequency = i => 1000 + 200*i
const from64 = s => Uint8Array.from(atob(s),c=>c.charCodeAt(0))
const to64 = bytes => btoa(String.fromCharCode(...bytes))

function crc(bytes) {
  let value = -1
  for (const b of bytes) {
    value ^= b
    for (let j=0;j<8;j++) value = (value>>>1)^((value&1)?0xedb88320:0)
  }
  return (~value)>>>0
}

// A feedback packet is distinguished by its fixed length below the A1 minimum.
const ACK_SIZE=34
function packAck(ack) {
  const bytes=new Uint8Array(ACK_SIZE), view=new DataView(bytes.buffer)
  view.setUint32(0,ack.id)
  view.setUint32(4,ack.peer)
  view.setUint32(8,ack.report)
  view.setUint32(12,ack.base)
  bytes.set(ack.mask,16)
  bytes[28]=ack.capacity
  bytes[29]=(ack.done?1:0)|(ack.resume?2:0)
  view.setUint32(30,crc(bytes.subarray(0,30)))
  return bytes
}
function packet(frame) {
  if (typeof frame!=='string') return packAck(frame)
  const [version,hash,length,name,index,data,group] = frame.split('|')
  if (version.startsWith('Q5:')) {
    const filename=from64(name), body=from64(group)
    if (body.length>240 || filename.length>258) throw Error('声音包过大')
    const bytes=new Uint8Array(56+filename.length+body.length)
    const view=new DataView(bytes.buffer)
    view.setUint32(0,Number(version.slice(3)))
    view.setUint32(4,Number(index))
    view.setUint32(8,Number(length))
    bytes.set(from64(hash),12)
    view.setUint16(44,filename.length|0x8000)
    view.setUint16(46,bytes.length)
    view.setUint32(48,Number(data))
    bytes.set(filename,52)
    bytes.set(body,52+filename.length)
    view.setUint32(bytes.length-4,crc(bytes.subarray(0,-4)))
    return bytes
  }
  if (!version.startsWith('Q3:120:')) throw Error('声音通道需要 120 B 分块')
  const filename = from64(name), body = from64(data)
  const bytes = new Uint8Array(52+filename.length+body.length)
  const view = new DataView(bytes.buffer)
  view.setUint32(0,Number(version.split(':')[2]))
  view.setUint32(4,Number(index))
  view.setUint32(8,Number(length))
  bytes.set(from64(hash),12)
  view.setUint16(44,filename.length)
  view.setUint16(46,bytes.length)
  bytes.set(filename,48)
  bytes.set(body,48+filename.length)
  view.setUint32(bytes.length-4,crc(bytes.subarray(0,-4)))
  return bytes
}

function unpack(bytes) {
  const view = new DataView(bytes.buffer)
  if (bytes.length===ACK_SIZE) {
    if (bytes[29]>3 || view.getUint32(30)!==crc(bytes.subarray(0,30))) return null
    return {id:view.getUint32(0),peer:view.getUint32(4),report:view.getUint32(8),
      base:view.getUint32(12),mask:bytes.slice(16,28),capacity:bytes[28],done:!!(bytes[29]&1),...(bytes[29]&2?{resume:true}:{})}
  }
  const adaptive=!!(view.getUint16(44)&0x8000)
  const end = (adaptive?52:48)+(view.getUint16(44)&0x7fff)
  if (end>bytes.length-4 || view.getUint16(46)!==bytes.length ||
      view.getUint32(bytes.length-4)!==crc(bytes.subarray(0,-4))) return null
  if (adaptive) return ['Q5:'+view.getUint32(0),to64(bytes.subarray(12,44)),view.getUint32(8),
    to64(bytes.subarray(52,end)),view.getUint32(4),view.getUint32(48),to64(bytes.subarray(end,-4))].join('|')
  return ['Q3:120:'+view.getUint32(0),to64(bytes.subarray(12,44)),view.getUint32(8),
    to64(bytes.subarray(48,end)),view.getUint32(4),to64(bytes.subarray(end,-4))].join('|')
}

export function audioSeconds(size,name) {
  const frames = Math.max(1,Math.ceil(size/AUDIO_BLOCK))
  return PERIOD*(frames*(SYNC.length+16+2*(52+new TextEncoder().encode(name).length))+2*size)
}

export function modulate(frame,rate) {
  const bytes = packet(frame)
  const symbols = [...SYNC]
  for (const b of [bytes.length>>8,bytes.length&255,255^(bytes.length>>8),255^(bytes.length&255),...bytes]) {
    symbols.push(b>>4,b&15)
  }
  const step = rate*PERIOD
  const samples = new Float32Array(Math.round((symbols.length+8)*step))
  for (let i=0;i<symbols.length;i++) {
    const begin = Math.round((i+4)*step), end = Math.round((i+5)*step)
    const omega = 2*Math.PI*frequency(symbols[i])/rate
    for (let j=begin;j<end;j++) {
      const envelope = Math.min(1,(j-begin)/(rate*.001),(end-j)/(rate*.001))
      samples[j] = .24*envelope*Math.sin(omega*(j-begin))
    }
  }
  return samples
}

// Search at quarter-symbol intervals, then sample at the strongest sync phase.
// A fixed ring retains only the current analysis window, irrespective of file size.
export class Demodulator {
  constructor(rate,onFrame,onState=()=>{}) {
    this.frame = onFrame
    this.state = onState
    this.step = rate*PERIOD
    this.window = Math.round(rate*.010)
    this.coeffs = Array.from({length:16},(_,i)=>2*Math.cos(2*Math.PI*frequency(i)/rate))
    this.ring = new Float32Array(Math.ceil(this.step*2))
    this.total = 0
    this.next = this.step
    this.histories = Array.from({length:4},()=>[])
    this.tick = 0
    this.clear()
  }
  clear() {
    this.lock = null
    this.best = null
    this.low = 0
    this.nibbles = []
    this.length = 0
    for (const history of this.histories) history.length = 0
  }
  push(samples) {
    for (const sample of samples) {
      this.ring[this.total++%this.ring.length] = sample
      if (this.total>=Math.round(this.next)) {
        this.analyze()
        this.next+=this.step/4
      }
    }
  }
  analyze() {
    const tick = this.tick++, phase = tick%4
    if (this.lock!==null && phase!==this.lock) return
    const {symbol,quality} = this.detect()
    if (this.lock===null) {
      const h = this.histories[phase]
      h.push({symbol,quality})
      if (h.length>SYNC.length) h.shift()
      if (h.length===SYNC.length && h.filter((v,i)=>v.symbol!==SYNC[i]).length<=1) {
        const score = h.reduce((sum,v)=>sum+v.quality,0)
        if (!this.best || score>this.best.score) this.best = {score,phase,until:this.best?.until??tick+3}
      }
      if (this.best && tick===this.best.until) {
        this.lock=this.best.phase
        this.state('sync')
      }
      return
    }
    this.low = symbol<0 ? this.low+1 : 0
    if (this.low>=3) return this.reject()
    const n = this.nibbles
    n.push(Math.max(0,symbol))
    if (n.length===8) {
      const word = i => (n[i]<<12)|(n[i+1]<<8)|(n[i+2]<<4)|n[i+3]
      this.length = word(0)
      if ((this.length^word(4))!==65535 || (this.length<MIN && this.length!==ACK_SIZE) || this.length>MAX) return this.reject()
    }
    if (this.length && n.length===8+2*this.length) {
      const bytes = new Uint8Array(this.length)
      for (let i=0;i<bytes.length;i++) bytes[i]=(n[8+2*i]<<4)|n[9+2*i]
      const text = unpack(bytes)
      if (!text) return this.reject()
      this.clear()
      this.frame(text)
    }
  }
  reject() {
    this.clear()
    this.state('error')
  }
  detect() {
    const ring = this.ring, count = this.window
    const start = this.total-count-Math.round((this.step-count)/2)
    let energy=0
    for (let j=0;j<count;j++) energy+=ring[(start+j)%ring.length]**2
    if (energy<count*1e-9) return {symbol:-1,quality:0}
    let peak=0, symbol=0
    for (let k=0;k<16;k++) {
      const c=this.coeffs[k]
      let a=0,b=0
      for (let j=0;j<count;j++) {
        const y=ring[(start+j)%ring.length]+c*a-b
        b=a
        a=y
      }
      const power=a*a+b*b-c*a*b
      if (power>peak) {peak=power;symbol=k}
    }
    const quality=2*peak/(energy*count)
    return {symbol:quality<.12 ? -1 : symbol,quality}
  }
}
