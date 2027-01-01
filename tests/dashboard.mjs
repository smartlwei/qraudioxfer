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
