// Run with node --import fake-indexeddb/auto tests/resume.mjs
import assert from 'node:assert/strict'
import {Receiver,prepare} from '../pages/transfer.js'
import {Feedback,SendWindow} from '../pages/window.js'
import {links} from '../pages/transports.js'
import {Checkpoint,incomplete} from '../pages/checkpoint.js'
import {modulate,Demodulator} from '../pages/modem.js'
function air(frame){
  let out
  new Demodulator(48000,v=>out=v).push(modulate(frame,48000))
  assert.deepEqual(out,frame)
  return out
}
for (const link of [links.cooperative,links.talk]) {
  const file=new File([Uint8Array.from({length:link.unit*320+11},(_,i)=>i%239)],'test.bin')
  let data=await prepare(file,link.unit)
  let sender=new SendWindow(data,960,0,link)
  const widths=new Set()
  for(let round=0;round<3;round++){
    if(round===2){
      data=await prepare(file,link.unit)
      sender=new SendWindow(data,960,0,link)
    }
    const rx=new Receiver(), fb=new Feedback(link), cp=new Checkpoint(rx,'test',()=>{})
    cp.feedback=fb
    for(let i=0;i<500&&!sender.done;i++){
      const frame=sender.next(i*300)
      widths.add(sender.capacity)
      const text=link===links.talk && i<4?air(frame.text):frame.text
      fb.ingest(text,rx,()=>cp.mark(rx.event.i))
      if(!i){
        const meta=await cp.restore()
        fb.restore(rx,meta)
        if(round) assert.ok(cp.restored>100)
      }
      if(i===3){sender.timeout();continue}
      const done=rx.received===rx.count
      if(done) await rx.assemble()
      const ack=fb.snapshot(rx,done)
      assert.ok(sender.acknowledge(!i?air(ack):ack,i*300))
      if(round<2 && sender.base>135+round*100) break
    }
    if(round<2){
      await cp.flush()
      assert.equal((await incomplete()).length,1)
    } else {
      assert.ok(sender.done)
      await cp.remove()
      assert.equal((await incomplete()).length,0)
    }
  }
  console.log(link.label,'resume OK',Array.from(widths))
}
