import assert from 'node:assert/strict'
import {prepare,Receiver} from '../pages/transfer.js'
import {modulate,Demodulator,audioSeconds} from '../pages/modem.js'

let seed=5
const noise=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296-.5)
const file=new File([Uint8Array.from({length:312},()=>128+noise()*250)],'音频🎤.bin')
const tx=await prepare(file,120)
function path(frame,from,to,drift=0) {
  const x=modulate(frame,from)
  const ratio=from/to*(1+drift)
  const y=new Float32Array(Math.ceil(x.length/ratio))
  for(let i=0;i<y.length;i++){
    const j=Math.floor(i*ratio), f=i*ratio-j
    const echo=x[j-Math.round(from*.021)]??0
    y[i]=.16*((1-f)*x[j]+f*(x[j+1]??0)+.26*echo)+.012*noise()
  }
  return y
}
for (const [from,to,drift] of [[48000,44100,.0001],[44100,48000,-.00012],[48000,48000,0]]) {
  const rx=new Receiver(), events=[]
  const decoder=new Demodulator(to,f=>rx.accept(f),s=>events.push(s))
  decoder.push(Float32Array.from({length:17437},noise))
  for (const seq of [1,2,3]) {
    const samples=path(tx.frame(seq),from,to,drift)
    for (let i=0;i<samples.length;i+=2048) decoder.push(samples.subarray(i,i+2048))
  }
  assert.equal(rx.received,3,JSON.stringify(events))
  assert.deepEqual(await (await rx.assemble()).arrayBuffer(),await file.arrayBuffer())
  console.log('OK',from,to,drift)
}
const output=[],states=[]
const decoder=new Demodulator(48000,f=>output.push(f),s=>states.push(s))
const broken=modulate(tx.frame(0),48000)
broken.fill(0,48000,53000)
decoder.push(broken)
decoder.push(modulate(tx.frame(3),48000))
assert.deepEqual(output,[tx.frame(3)])
assert.ok(states.includes('error'))
const hybrid=new Receiver()
hybrid.accept(tx.frame(1))
hybrid.accept(tx.frame(2))
hybrid.accept(output[0])
await hybrid.assemble()
const demo = new File(['你好，光渡！\nHello from QR Audio Xfer. 🌊'],'hello.txt')
console.log('demo seconds',audioSeconds(demo.size,demo.name))
// Splice a valid but wrong tone into the payload. CRC must reject the packet.
const altered=modulate(tx.frame(0),48000)
const n=720
altered.set(altered.slice(4*n,5*n),150*n)
altered.set(altered.slice(5*n,6*n),151*n)
const before=output.length
decoder.push(altered)
assert.equal(output.length,before)
assert.equal(states.at(-1),'error')
console.log('Corrupted payload rejected')
