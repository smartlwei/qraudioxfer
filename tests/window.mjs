import assert from 'node:assert/strict'
import {prepare,Receiver} from '../pages/transfer.js'
import {Feedback,SendWindow,WIDTH} from '../pages/window.js'
import {modulate,Demodulator} from '../pages/modem.js'

function air(ack) {
  let result
  const decoder=new Demodulator(44100,v=>result=v)
  const pcm=modulate(ack,44100)
  decoder.push(pcm)
  assert.deepEqual(result,ack)
  return result
}
for (const length of [0,1,120,121,120*96,120*800+17]) {
  const input=Uint8Array.from({length},(_,i)=>i%251)
  const data=await prepare(new File([input],'协同.bin'),120)
  const sender=new SendWindow(data,1800,0)
  const feedback=new Feedback()
  const rx=new Receiver()
  const capacities=new Set()
  let ticks=0, events=0, verified=false
  while (!sender.done && ticks<3000) {
    const now=++ticks*350
    const {text,start,stop}=sender.next(now)
    assert.ok(start>=sender.base && stop<=sender.base+WIDTH && stop-start<=15)
    for (let i=start;i<stop;i++) assert.equal(sender.mask[(i-sender.base)>>3]&(1<<((i-sender.base)&7)),0)
    capacities.add(sender.capacity)
    if (ticks%11!==2 && !(ticks>95 && ticks<111)) {
      feedback.ingest(text,rx,()=>events++)
      assert.equal(feedback.ingest(text,rx,()=>events++),false)
    }
    if (!verified && rx.received===rx.count) {
      assert.equal(feedback.snapshot(rx),null)
      const blob=await rx.assemble()
      assert.deepEqual(new Uint8Array(await blob.arrayBuffer()),input)
      verified=true
    }
    if (ticks%6!==0 && !verified) continue
    const ack=feedback.snapshot(rx,verified)
    if (!ack || ack.report%5===2) continue
    assert.equal(sender.acknowledge({...ack,id:ack.id+1},now),false)
    assert.equal(sender.acknowledge({...ack,base:sender.sent+1},now),false)
    assert.ok(sender.acknowledge(air(ack),now))
    assert.equal(sender.acknowledge(ack,now),false)
    assert.equal(sender.acknowledge({...ack,peer:ack.peer+1,report:ack.report+1},now),false)
    assert.ok(sender.confirmed<=rx.received)
  }
  assert.ok(sender.done)
  assert.equal(events,data.count)
  assert.equal(sender.confirmed,data.count)
  if(length>50000) assert.ok(capacities.size>=3 && sender.repairs>0)
  console.log('Verified',length,'bytes in',ticks,'QR transmissions. Widths:',[...capacities])
}
const data=await prepare(new File([new Uint8Array(50000)],'stalled'),120)
const stalled=new SendWindow(data,960,0)
for (let i=0;i<100;i++) assert.ok(stalled.next(i*350).stop<=WIDTH)
assert.equal(stalled.base,0)
assert.equal(stalled.capacity,1)
assert.equal(stalled.done,false)
console.log('Lost feedback preserves first window')
