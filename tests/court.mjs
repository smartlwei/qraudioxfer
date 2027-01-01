import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {collection,unpack} from '../pages/court.js'
import {prepare,Receiver,LIMIT} from '../pages/transfer.js'
import {fileType,zipSummary} from '../pages/preview.js'

const output = process.argv.includes('--export')
if (output) mkdirSync('court-samples',{recursive:true})
assert.deepEqual(collection.map(i=>i.size),[1024,512000,...[2,5,20,50,100].map(n=>n*1048576)])
for (const item of collection) {
  const {file,hash}=await unpack(item)
  assert.ok(fileType(file.name))
  if (file.size<=LIMIT) {
    const tx=await prepare(file)
    const rx=new Receiver()
    for(let i=0;i<tx.count;i++) assert.ok(rx.accept(tx.frame(i)))
    await rx.assemble()
    assert.equal(rx.hash,hash)
  }
  if (item.ext==='zip') {
    const {entries,total}=await zipSummary(file)
    assert.equal(total,item.key==='zip50'?31:61)
    assert.equal(entries.length,6)
    assert.ok(entries.every(e=>e.hash))
  }
  if (output) writeFileSync('court-samples/'+file.name,new Uint8Array(await file.arrayBuffer()))
  console.log(item.name,item.hash.slice(0,12))
}
if (output) writeFileSync('court-samples/SHA256SUMS',collection.map(i=>i.hash+'  '+i.name+'\n').join(''))
