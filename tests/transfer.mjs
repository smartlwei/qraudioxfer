import assert from 'node:assert/strict'
import {prepare, Receiver, draw, LIMIT} from '../pages/transfer.js'
import qr from '../pages/vendor/qrcode.js'
import scan from '../pages/vendor/jsQR.js'

// Rasterize the same rectangles used by the browser canvas.
function roundTrip(text) {
  let pixels
  const canvas = {getContext() {
    const n = canvas.width
    pixels = new Uint8ClampedArray(n*n*4)
    return {fillRect(x,y,w,h) {
      const color = this.fillStyle === 'white' ? 255 : 0
      for (let row=y;row<y+h;row++) {
        for (let col=x;col<x+w;col++) {
          const p = 4*(row*n+col)
          pixels[p]=pixels[p+1]=pixels[p+2]=color
          pixels[p+3]=255
        }
      }
    }}
  }}
  draw(canvas,text,qr)
  return scan(pixels,canvas.width,canvas.height).data
}

for (const length of [0,1,240,241,721]) {
  const bytes = crypto.getRandomValues(new Uint8Array(length))
  const file = new File([bytes],'示例🌊.bin')
  const tx = await prepare(file), rx = new Receiver()
  assert.equal(rx.accept('Q2|bad'),false)
  for (let i=tx.count-1;i>=0;i--) {
    const frame = roundTrip(tx.frame(i))
    assert.equal(rx.accept(frame),true)
    assert.equal(rx.accept(frame),false)
    if (i) await assert.rejects(rx.assemble())
  }
  assert.equal(rx.name,file.name)
  assert.deepEqual(new Uint8Array(await (await rx.assemble()).arrayBuffer()),bytes)
  console.log('QR round trip OK:',length)
}
const damaged = new Receiver()
const tx = await prepare(new File(['abc'],'file'))
assert.ok(damaged.accept(tx.frame(0).replace(/YWJj$/, 'YWJk')))
await assert.rejects(damaged.assemble(),/校验失败/)
await assert.rejects(prepare({size:LIMIT+1}))

import {sample} from '../pages/samples.js'
import {Metrics} from '../pages/metrics.js'
for (const key of ['1','5','10','20','50','100','500','test-document.pdf','loading.gif']) {
  const file = sample(key)
  if (Number(key)) assert.equal(file.size, Number(key)*1024)
  for (const block of [120,240,360,480,720,960,1200,1400,1800]) {
    const sender = await prepare(file,block)
    const receiver = new Receiver()
    for (let i=0;i<sender.count;i++) assert.ok(receiver.accept(sender.frame(i)))
    assert.equal((await receiver.assemble()).size,file.size)
    if (key === '20') assert.equal(roundTrip(sender.frame(0)),sender.frame(0))
  }
}
const sender = await prepare(sample('1'))
const receiver = new Receiver(), metrics = new Metrics()
for (const sequence of [3,4,4,6,7,8,9,10]) {
  receiver.accept(sender.frame(sequence))
  if (receiver.event) metrics.record(receiver.event,sender.count,sequence*350)
}
const result = metrics.read(3500,1024)
assert.equal(result.first,0.8)
assert.equal(result.loss,0.125)
assert.equal(metrics.duplicates,2)
assert.equal(result.eta,0)
assert.equal(metrics.read(7000,1024).rate,0)
assert.equal((await receiver.assemble()).size,1024)
assert.ok(new Receiver().accept(tx.frame(0).replace(/^Q3:[^|]+/,'Q2')))
console.log('All samples, block sizes, Q2 fallback and metrics OK')

// Maximal accepted UTF-8 name and 10-digit sequence exercise QR versions near capacity.
for (const block of [1400,1800]) {
  const tx=await prepare(new File([crypto.getRandomValues(new Uint8Array(block))],'图'.repeat(86)),block)
  const rx=new Receiver()
  assert.ok(rx.accept(roundTrip(tx.frame(4294967295))))
  assert.equal((await rx.assemble()).size,block)
}
assert.equal(LIMIT,104857600)
assert.equal(new Receiver().accept(sender.frame(0).replace('|1024|','|104857601|')),false)
