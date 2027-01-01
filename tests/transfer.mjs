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
