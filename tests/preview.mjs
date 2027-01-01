import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {deflateRawSync,crc32} from 'node:zlib'
import {fileType,fingerprint,zipSummary} from '../pages/preview.js'
import {sample} from '../pages/samples.js'
import {prepare,Receiver} from '../pages/transfer.js'

const sha = data => createHash('sha256').update(data).digest('hex')
for (const key of ['test-document.pdf','loading.gif','20']) {
  const file = sample(key)
  const tx = await prepare(file)
  const rx = new Receiver()
  for (let i=0;i<tx.count;i++) rx.accept(tx.frame(i))
  const blob = await rx.assemble()
  const fp = fingerprint(tx.hash)
  assert.equal(fp.full,sha(new Uint8Array(await blob.arrayBuffer())))
  assert.deepEqual(fp,fingerprint(rx.hash))
  assert.match(fp.short,/^[0-9A-F]{4} [0-9A-F]{4} [0-9A-F]{4}$/)
  console.log(key,fp.short)
}
assert.equal(fileType('TEST.PDF'),'application/pdf')
assert.equal(fileType('test.HTML'),'text/plain')
assert.equal(fileType('test.MP4'),'video/mp4')
assert.equal(fileType('test.gif'),'image/gif')

function archive(count) {
  const locals=[], central=[]
  let offset=0
  for (let i=0;i<=count;i++) {
    const name = Buffer.from(i ? '目录/'+i+'.txt':'目录/')
    const data = Buffer.from(i ? '测试'+i : '')
    const compressed = i%2 ? deflateRawSync(data) : data
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50)
    local.writeUInt16LE(20,4)
    local.writeUInt16LE(2048,6)
    local.writeUInt16LE(i%2 ? 8 : 0,8)
    local.writeUInt32LE(crc32(data),14)
    local.writeUInt32LE(compressed.length,18)
    local.writeUInt32LE(data.length,22)
    local.writeUInt16LE(name.length,26)
    const dir = Buffer.alloc(46)
    dir.writeUInt32LE(0x02014b50)
    local.copy(dir,6,4)
    dir.writeUInt32LE(offset,42)
    locals.push(local,name,compressed)
    central.push(dir,name)
    offset+=local.length+name.length+compressed.length
  }
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50)
  end.writeUInt16LE(count+1,8)
  end.writeUInt16LE(count+1,10)
  end.writeUInt32LE(Buffer.concat(central).length,12)
  end.writeUInt32LE(offset,16)
  return new Blob([...locals,...central,end])
}
for (const count of [0,1,5,6,10]) {
  const {total,entries}=await zipSummary(archive(count))
  assert.equal(total,count)
  assert.deepEqual(entries.map(e=>e.number),count>6?[1,2,3,8,9,10]:Array.from({length:count},(_,i)=>i+1))
  for (const item of entries) {
    assert.equal(item.name,'目录/'+item.number+'.txt')
    assert.equal(item.hash,sha('测试'+item.number))
  }
}
await assert.rejects(zipSummary(new Blob(['broken'])))
console.log('ZIP directory, deflate, stored and malformed cases OK')
