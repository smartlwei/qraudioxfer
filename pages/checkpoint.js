// One transaction commits all changed pages and the corresponding peer state.
// Keys are content-based: a fresh sender session need not reuse its old ID.
const PAGE=128
const TTL=7*86400000
let opening
function open() {
  if (!globalThis.indexedDB) return Promise.reject(Error('本机存储不可用'))
  if (!opening) opening=new Promise((resolve,reject)=>{
    const req=indexedDB.open('qrx-partials',1)
    req.onupgradeneeded=()=>{
      req.result.createObjectStore('meta')
      req.result.createObjectStore('pages')
    }
    req.onsuccess=()=>{
      const db=req.result
      db.onversionchange=()=>{db.close();opening=null}
      resolve(db)
    }
    req.onerror=()=>{opening=null;reject(req.error)}
  })
  return opening
}

const range=key=>IDBKeyRange.bound([key,0],[key,Number.MAX_SAFE_INTEGER])
function commit(tx) {
  return new Promise((resolve,reject)=>{
    tx.oncomplete=()=>resolve()
    tx.onabort=()=>reject(tx.error || Error('无法保存断点'))
  })
}
function request(req) {
  return new Promise((resolve,reject)=>{
    req.onsuccess=()=>resolve(req.result)
    req.onerror=()=>reject(req.error)
  })
}
export async function discard(key) {
  const db=await open()
  const tx=db.transaction(['meta','pages'],'readwrite')
  tx.objectStore('pages').delete(range(key))
  tx.objectStore('meta').delete(key)
  await commit(tx)
}
export async function incomplete() {
  const db=await open()
  const rows=await request(db.transaction('meta').objectStore('meta').getAll())
  const recent=[]
  for (const row of rows) {
    if (Date.now()-row.updated>TTL) await discard(row.key)
    else recent.push(row)
  }
  return recent.sort((a,b)=>b.updated-a.updated)
}

// Internal consistency check for locally stored pages. The complete file is
// separately authenticated against the received digest before it can be saved.
function checksum(index,seen,bytes) {
  let h=0x811c9dc5^index
  for (const a of [seen,bytes]) for (const v of a) h=Math.imul(h^v,16777619)
  return h>>>0
}
export class Checkpoint {
  dirty=new Set()
  constructor(receiver,mode,notify) {
    this.rx=receiver
    this.mode=mode
    this.notify=notify
  }
  mark(index) {
    if (this.disabled) return
    this.dirty.add(Math.floor(index/PAGE))
    if (this.ready && !this.timer) this.timer=setTimeout(()=>this.flush(),1200)
  }
  unavailable() {
    this.disabled=true
    this.notify('本机存储不可用或空间不足，当前进度仅在内存中。')
  }
  async restore() {
    const rx=this.rx
    const key=this.key=[rx.hash,rx.size,rx.block].join(':')
    const db=this.db=await open()
    const tx=db.transaction(['meta','pages'])
    const req=tx.objectStore('meta').get(key)
    const pages=tx.objectStore('pages')
    let meta,restored=0
    req.onsuccess=()=>{
      meta=req.result
      if (!meta || meta.key!==key || Date.now()-meta.updated>TTL) {meta=null;return}
      const cursor=pages.openCursor(range(key))
      cursor.onsuccess=()=>{
        const c=cursor.result
        if (!c) return
        const index=c.key[1], start=index*PAGE
        const {seen,bytes,sum}=c.value
        if (Number.isInteger(index) && index>=0 && start<rx.count &&
            seen instanceof Uint8Array && seen.length===Math.min(PAGE,rx.count-start) &&
            bytes instanceof Uint8Array && bytes.length===Math.min(PAGE*rx.block,rx.size-start*rx.block) &&
            checksum(index,seen,bytes)===sum) {
          for (let j=0;j<seen.length;j++) {
            if (seen[j]!==1 || rx.seen[start+j]) continue
            rx.bytes.set(bytes.subarray(j*rx.block,(j+1)*rx.block),(start+j)*rx.block)
            rx.seen[start+j]=1
            rx.received++
            restored++
          }
        }
        c.continue()
      }
    }
    await commit(tx)
    this.ready=true
    this.restored=restored
    return meta
  }
  async flush() {
    clearTimeout(this.timer)
    this.timer=null
    if (this.disabled || !this.ready || !this.dirty.size) return
    const rx=this.rx
    try {
      const tx=this.db.transaction(['meta','pages'],'readwrite')
      const pages=tx.objectStore('pages')
      for (const index of this.dirty) {
        const start=index*PAGE
        const seen=rx.seen.slice(start,start+PAGE)
        const bytes=rx.bytes.slice(start*rx.block,(start+PAGE)*rx.block)
        pages.put({seen,bytes,sum:checksum(index,seen,bytes)},[this.key,index])
      }
      this.dirty.clear()
      const feedback=this.feedback
      const meta={key:this.key,name:rx.name,size:rx.size,block:rx.block,mode:this.mode,
        updated:Date.now(),received:rx.received,count:rx.count,
        peer:feedback?.peer,session:feedback?.id,report:feedback?.report}
      tx.objectStore('meta').put(meta,this.key)
      await commit(tx)
      if (!this.disabled) this.notify((this.restored?'已恢复 '+this.restored+' 块 · ':'')+'本机已保存 '+meta.received+' / '+meta.count+' 块')
    } catch {this.unavailable()}
  }
  async remove() {
    this.disabled=true
    clearTimeout(this.timer)
    if (this.key && this.db) await discard(this.key)
  }
}
