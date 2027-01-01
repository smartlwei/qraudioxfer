// Q4 always addresses 120-byte blocks. Only the number packed into a QR varies.
export const UNIT = 120
export const WIDTH = 96
const bit = (mask,i) => mask[i>>3] & (1<<(i&7))
export class SendWindow {
  base = 0
  cursor = 0
  serial = 0
  report = 0
  sent = 0
  confirmed = 0
  done = false
  repairs = 0
  constructor(data,ceiling,now) {
    this.data = data
    this.limit = Math.min(15,Math.max(1,Math.floor(ceiling/UNIT)))
    this.capacity = Math.min(4,this.limit)
    this.mask = new Uint8Array(WIDTH/8)
    this.last = this.backoff = now
  }
  get end() { return Math.min(this.data.count,this.base+WIDTH) }
  next(now) {
    if (this.done) return null
    if (now-this.backoff>6000) {
      this.capacity = Math.max(1,Math.floor(this.capacity/2))
      this.backoff = now
      this.cursor = this.base
    }
    while (this.cursor<this.end && bit(this.mask,this.cursor-this.base)) this.cursor++
    if (this.cursor>=this.end) this.cursor=this.base
    const start = this.cursor
    while (this.cursor<this.end && this.cursor-start<this.capacity &&
           !bit(this.mask,this.cursor-this.base)) this.cursor++
    const stop = this.cursor
    this.repairs+=Math.max(0,Math.min(this.sent,stop)-start)
    this.sent=Math.max(this.sent,stop)
    return {start,stop,text:this.data.group(start,stop,++this.serial)}
  }
  acknowledge(ack,now) {
    if (this.done || ack.id!==this.data.id || (this.peer!==undefined && this.peer!==ack.peer) ||
        ack.report<=this.report || ack.base<this.base || ack.base>this.sent ||
        ack.base>this.end || ack.done!==(ack.base===this.data.count) ||
        bit(ack.mask,0) || ack.capacity<1 || ack.capacity>15) return false
    let confirmed=ack.base, last=-1
    for (let i=0;i<WIDTH;i++) {
      if (!bit(ack.mask,i)) continue
      if (ack.base+i>=this.sent) return false
      confirmed++
      last=i
    }
    // A receiver may never retract a previously acknowledged block.
    for (let i=ack.base;i<this.end;i++) {
      if (bit(this.mask,i-this.base) && !bit(ack.mask,i-ack.base)) return false
    }
    this.peer=ack.peer
    this.report=ack.report
    this.base=ack.base
    this.mask=ack.mask
    this.done=ack.done
    this.confirmed=confirmed
    this.capacity=Math.min(this.limit,ack.capacity,this.capacity+1)
    this.backoff=this.last=now
    // Revisit gaps first. If there are none, keep sending fresh blocks.
    if (last>=0 || this.cursor<this.base) this.cursor=this.base
    return true
  }
}

export class Feedback {
  peer = crypto.getRandomValues(new Uint32Array(1))[0]
  base = 0
  report = 0
  serial = 0
  observed = 0
  skipped = 0
  capacity = 2
  ingest(text,receiver,update) {
    if (text.length>2953) return false
    const fields=text.split('|')
    const [version,hash,size,name,index,serial,payload]=fields
    if (fields.length!==7 || !/^Q4:\d{1,10}$/.test(version) ||
        !/^\d{1,7}$/.test(index) || !/^\d{1,10}$/.test(serial) ||
        !/^\d{1,9}$/.test(size) || !/^[a-zA-Z0-9+/]*={0,2}$/.test(payload)) return false
    const id=Number(version.slice(3)), start=Number(index), seq=Number(serial)
    if (id>0xffffffff || seq<=this.serial || start>=this.base+WIDTH) return false
    const count=Math.max(1,Math.ceil(Number(size)/UNIT))
    const span=Math.max(1,Math.ceil(payload.length/160))
    if (span>15 || start+span>count || start+span>this.base+WIDTH) return false
    let bytes
    try { bytes=atob(payload) } catch { return false }
    if (bytes.length!==Math.min(span*UNIT,Number(size)-start*UNIT)) return false
    const key=['Q3:120:'+id,hash,size,name].join('|')
    if (receiver.key && key!==receiver.key) return false
    let fresh=false
    for (let i=0;i<span;i++) {
      const block=key+'|'+(start+i)+'|'+payload.slice(160*i,160*(i+1))
      if (receiver.accept(block)) {
        receiver.event.sequence=null
        update()
        fresh=true
      }
    }
    if (receiver.key!==key) return false
    this.id=id
    if (this.serial) this.skipped+=seq-this.serial-1
    this.serial=seq
    this.observed++
    while (this.base<count && receiver.seen[this.base]) this.base++
    return fresh
  }
  snapshot(receiver,verified=false) {
    if (!receiver.key || verified!==(this.base===receiver.count)) return null
    const mask=new Uint8Array(WIDTH/8)
    for(let i=0;i<WIDTH;i++) if(receiver.seen[this.base+i]) mask[i>>3]|=1<<(i&7)
    const ratio=this.observed/Math.max(1,this.observed+this.skipped)
    if (ratio<.7) this.capacity=Math.max(1,Math.floor(this.capacity/2))
    else if (ratio>=.9 && this.observed>=2) this.capacity=Math.min(15,this.capacity+1)
    this.observed=this.skipped=0
    return {id:this.id,peer:this.peer,report:++this.report,base:this.base,mask,capacity:this.capacity,done:verified}
  }
}
