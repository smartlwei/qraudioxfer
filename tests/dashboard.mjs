// Drive the page with simulated camera decodes and a minimal DOM.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {prepare} from '../pages/transfer.js'
import {sample} from '../pages/samples.js'
import qrcode from '../pages/vendor/qrcode.js'
const element = () => ({
  showModal(){this.open=true}, close(){this.open=false;this.onclose?.()},
  value: '', children: [], append(item) {this.children.push(...(item.fragment ? item.children : [item]))},
  replaceChildren(){this.children=[]}, setAttribute(){},removeAttribute(){},
  getContext(){return {drawImage(){},fillRect(){},getImageData(){return {}}}}
})
const html = readFileSync(new URL('../pages/index.html',import.meta.url),'utf8')
const ui = Object.fromEntries([...html.matchAll(/id="(\w+)"/g)].map(m=>[m[1],element()]))
ui.block.value = '240'
ui.interval.value = '350'
Object.assign(ui.video,{videoWidth:720,videoHeight:720,readyState:4,async play(){}})
globalThis.document = {
  getElementById: id=>ui[id], createElement:element,
  createDocumentFragment:()=>({...element(),fragment:true})
}
const sender = await prepare(sample('1'))
const frames = [0,2,2,3,4,5,6]
globalThis.window = {qrcode,addEventListener(){},jsQR:()=>({data:sender.frame(frames.shift())})}
Object.defineProperty(navigator,'mediaDevices',{value:{getUserMedia:async()=>({active:true,getTracks:()=>[]})}})
await import('../pages/app.js')
ui.send.onclick()
assert.equal(ui.samples.children.length,9)
ui.samples.children[0].onclick()
await ui.startTest.onclick()
assert.match(ui.info.textContent,/1 \/ 5/)
const short = ui.shortHash.textContent
assert.ok(short)
await ui.preview.onclick()
assert.equal(ui.pause.textContent,'继续')
assert.equal(ui.contents.children[0].textContent.length,1024)
ui.viewer.close()
assert.equal(ui.pause.textContent,'暂停')
ui.pause.onclick()
await ui.preview.onclick()
ui.viewer.close()
assert.equal(ui.pause.textContent,'继续')
ui.finish.onclick()
await ui.receive.onclick()
for (let i=0; i<50 && ui.save.hidden;i++) await new Promise(resolve=>setTimeout(resolve,30))
assert.equal(ui.shortHash.textContent,short)
await ui.preview.onclick()
assert.equal(ui.contents.children[0].textContent.length,1024)
ui.viewer.close()
assert.equal(ui.save.download,'test-1KiB.txt')
assert.equal(ui.first.textContent,'80.0%')
assert.equal(ui.duplicates.textContent,1)
assert.equal(ui.grid.children.filter(i=>i.className==='ok').length,5)
ui.back.onclick()
assert.equal(ui.grid.children.length,0)
console.log('Page controls and simulated camera flow OK')
ui.send.onclick()
assert.equal(ui.court.children.length,7)
await ui.court.children[1].onclick()
assert.equal(ui.save.download,'court-07-500KiB.mp4')
assert.equal(ui.playSample.hidden,false)
await ui.playSample.onclick()
assert.equal(ui.code.hidden,false)
ui.finish.onclick()
ui.send.onclick()
await ui.court.children[2].onclick()
assert.equal(ui.save.download,'court-07-2MiB.png')
assert.equal(ui.playSample.hidden,false)
ui.returnLab.onclick()
assert.equal(ui.picker.hidden,false)
await ui.court.children[5].onclick()
assert.equal(ui.preview.textContent,'浏览 ZIP')
await ui.preview.onclick()
const [,search,nav,list] = ui.contents.children
assert.equal(list.children.length,6)
nav.children[0].onclick()
assert.equal(list.children.length,10)
nav.children[2].onclick()
assert.match(list.children[0].children[0].textContent,/^11\./)
search.value='shot-014'
search.oninput()
assert.equal(list.children.length,1)
ui.viewer.close()
ui.returnLab.onclick()
console.log('ZIP summary, full list, pagination and search OK')

// Simulate the DOM/Web Audio boundary; keep the actual modulator, worklet,
// decoder, file protocol and UI handlers in the path.
import vm from 'node:vm'
let signal,worklet,processor,request,stopped,closed
window.AudioContext = class {
  sampleRate=48000
  destination={}
  audioWorklet={async addModule(url) {
    const source = await (await fetch(url)).text()
    vm.runInNewContext(source,{
      AudioWorkletProcessor: class {},
      registerProcessor(name,Class){ processor = new Class() }
    })
  }}
  async resume(){}
  async close(){closed=true}
  createBuffer(){return {copyToChannel(data){signal=data}}}
  createBufferSource(){return {connect(){},disconnect(){},start(){},stop(){}}}
  createMediaStreamSource(){return {connect(){},disconnect(){}}}
}
globalThis.AudioWorkletNode = class {
  port={close(){}}
  constructor(){
    worklet=this
    processor.port={postMessage:data=>this.port.onmessage?.({data})}
  }
  connect(){}
  disconnect(){}
}
navigator.mediaDevices.getUserMedia=async options=>{
  request=options
  return {active:true,getTracks:()=>[{stop(){stopped=true}}]}
}
ui.back.onclick()
ui.acoustic.onclick()
ui.send.onclick()
await ui.demo.onclick()
assert.equal(ui.code.hidden,true)
assert.equal(ui.broadcast.hidden,false)
assert.equal(signal,undefined)
ui.broadcast.onclick()
await Promise.resolve()
assert.ok(signal.length>100000)
ui.pause.onclick()
assert.ok(closed)
ui.finish.onclick()
closed=false
await ui.receive.onclick()
assert.equal(request.video,false)
assert.equal(request.audio.channelCount,1)
assert.ok(worklet)
for(let i=0;i<signal.length;i+=128) {
  processor.process([[signal.subarray(i,i+128)]])
}
for(let i=0;i<20 && ui.save.hidden;i++) await new Promise(resolve=>setTimeout(resolve,10))
assert.equal(ui.save.download,'hello.txt')
assert.equal(ui.save.hidden,false)
assert.ok(stopped && closed)
ui.back.onclick()
console.log('Simulated speaker → AudioWorklet → SHA-256 → save and device release OK')
import {modulate} from '../pages/modem.js'
const dual = await prepare(new File([new Uint8Array(180)],'mixed.bin'),120)
window.jsQR = () => ({data:dual.frame(1)})
ui.dual.onclick()
await ui.receive.onclick()
assert.ok(request.video && request.audio)
const pcm=modulate(dual.frame(0),48000)
for(let i=0;i<pcm.length;i+=128) processor.process([[pcm.subarray(i,i+128)]])
for(let i=0;i<20 && ui.save.hidden;i++) await new Promise(resolve=>setTimeout(resolve,10))
assert.equal(ui.save.download,'mixed.bin')
assert.match(ui.info.textContent,/扫码 1 . 声音 1/)
ui.back.onclick()
console.log('Mixed QR and acoustic receiver OK')

// Exercise each endpoint with the same real Q4 frame and acoustic receipt.
import {Demodulator} from '../pages/modem.js'
import {Feedback} from '../pages/window.js'
import {Receiver} from '../pages/transfer.js'
let wire
window.qrcode=(...args)=>{
  const qr=qrcode(...args)
  const add=qr.addData
  qr.addData=text=>{wire=text;add(text)}
  return qr
}
ui.cooperative.onclick()
ui.send.onclick()
await ui.demo.onclick()
await ui.broadcast.onclick()
assert.ok(request.audio && !request.video)
assert.match(wire,/^Q4:/)
const endpoint=new Feedback(), received=new Receiver()
endpoint.ingest(wire,received,()=>{})
await received.assemble()
const receipt=endpoint.snapshot(received,true)
const reply=modulate(receipt,48000)
for(let i=0;i<reply.length;i+=128) processor.process([[reply.subarray(i,i+128)]])
assert.match(ui.status.textContent,/传输完成/)
assert.equal(ui.code.hidden,true)
ui.finish.onclick()
window.jsQR=()=>({data:wire})
signal=null
await ui.receive.onclick()
assert.ok(request.video && !request.audio)
for(let i=0;i<30 && !signal;i++) await new Promise(resolve=>setTimeout(resolve,10))
assert.equal(ui.save.download,'hello.txt')
assert.equal(ui.save.hidden,false)
let result
new Demodulator(48000,ack=>result=ack).push(signal)
assert.equal(result.id,receipt.id)
assert.equal(result.done,true)
ui.back.onclick()
console.log('Cooperative sender and receiver UI with verified acoustic receipt OK')

// Run the adaptive voice roles separately against real modulated samples.
ui.talk.onclick()
ui.send.onclick()
await ui.demo.onclick()
signal=null
await ui.broadcast.onclick()
await Promise.resolve()
let voiceFrame
new Demodulator(48000,v=>voiceFrame=v).push(signal)
assert.match(voiceFrame,/^Q5:/)
const waveform=signal
ui.finish.onclick()
await ui.receive.onclick()
assert.equal(request.video,false)
signal=null
for(let i=0;i<waveform.length;i+=128) processor.process([[waveform.subarray(i,i+128)]])
for(let i=0;i<80&&!signal;i++) await new Promise(resolve=>setTimeout(resolve,10))
let voiceAck
new Demodulator(48000,v=>voiceAck=v).push(signal)
assert.equal(voiceAck.done,true)
assert.equal(ui.save.hidden,false)
ui.back.onclick()
console.log('Adaptive voice UI and completion ACK OK')
