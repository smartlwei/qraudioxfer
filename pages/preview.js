const types = {
  pdf:'application/pdf', png:'image/png', apng:'image/apng', gif:'image/gif',
  jpg:'image/jpeg', jpeg:'image/jpeg', webp:'image/webp', avif:'image/avif',
  bmp:'image/bmp', svg:'image/svg+xml', heic:'image/heic', ico:'image/x-icon',
  mp4:'video/mp4', m4v:'video/mp4', mov:'video/quicktime', webm:'video/webm',
  ogv:'video/ogg', mp3:'audio/mpeg', wav:'audio/wav', m4a:'audio/mp4', ogg:'audio/ogg',
  zip:'application/zip'
}
export function fileType(name) {
  const ext = name.split('.').pop().toLowerCase()
  if (/^(txt|md|log|json|csv|xml|html?|css|js|ts|py|yaml|yml|ini|sql|srt|tsv)$/.test(ext)) return 'text/plain'
  return Object.hasOwn(types,ext) ? types[ext] : ''
}

const hex = bytes => Array.from(bytes, b => b.toString(16).padStart(2,'0')).join('')
export function fingerprint(hash) {
  const full = hex(Uint8Array.from(atob(hash), c => c.charCodeAt(0)))
  return {full, short: full.slice(0,12).toUpperCase().match(/.{4}/g).join(' ')}
}

// Read only the central directory and requested members. No filesystem extraction.
export async function zipDirectory(blob) {
  const base = Math.max(0,blob.size-65557)
  const tail = new DataView(await blob.slice(base).arrayBuffer())
  let e = tail.byteLength-22
  while (e>=0 && (tail.getUint32(e,true)!==0x06054b50 ||
    e+22+tail.getUint16(e+20,true)!==tail.byteLength)) e--
  if (e<0 || tail.getUint32(e+4,true) || tail.getUint16(e+8,true)!==tail.getUint16(e+10,true))
    throw Error('不支持分卷或损坏的 ZIP。')
  const start = tail.getUint32(e+16,true)
  const count = tail.getUint16(e+10,true)
  if (start+tail.getUint32(e+12,true)!==base+e || count===65535)
    throw Error('不支持 ZIP64 或损坏的目录。')
  const buffer = await blob.slice(start,base+e).arrayBuffer()
  const view = new DataView(buffer)
  const u16 = p => view.getUint16(p,true)
  const u32 = p => view.getUint32(p,true)
  const files = []
  const decoder = new TextDecoder()
  let p = 0
  for (let n=0;n<count;n++) {
    if (p+46>buffer.byteLength || u32(p)!==0x02014b50) throw Error('ZIP 目录不完整。')
    const length = u16(p+28)
    const next = p+46+length+u16(p+30)+u16(p+32)
    if (next>buffer.byteLength) throw Error('ZIP 条目越界。')
    const raw = new Uint8Array(buffer,p+46,length)
    const flags = u16(p+8)
    let name = decoder.decode(raw)
    if (!(flags & 2048) && name.includes('�')) name = new TextDecoder('gb18030').decode(raw)
    if (!name.endsWith('/') && !(u32(p+38)&16)) {
      files.push({name,flags,method:u16(p+10),crc:u32(p+16).toString(16).padStart(8,'0'),
        packed:u32(p+20),size:u32(p+24),offset:u32(p+42),number:files.length+1,limit:start})
    }
    p = next
  }
  return files
}

const table = Uint32Array.from({length:256},(_,v)=>{
  for(let i=0;i<8;i++) v=(v>>>1)^((v&1)?0xedb88320:0)
  return v
})
export async function readMember(blob,item) {
  if (item.flags & 1) throw Error('已加密')
  if (item.size>4*1024*1024) throw Error('解压后超过 4 MiB，仅显示条目信息')
  if (![0,8].includes(item.method)) throw Error('不支持此压缩方式')
  const header = new DataView(await blob.slice(item.offset,item.offset+30).arrayBuffer())
  const start = item.offset+30+header.getUint16(26,true)+header.getUint16(28,true)
  if (header.getUint32(0,true)!==0x04034b50 || start+item.packed>item.limit ||
      header.getUint16(8,true)!==item.method) throw Error('条目格式异常')
  let stream = blob.slice(start,start+item.packed).stream()
  if (item.method===8) stream = stream.pipeThrough(new DecompressionStream('deflate-raw'))
  const reader = stream.getReader()
  const bytes = new Uint8Array(item.size)
  let pos = 0
  try {
    while (true) {
      const {value,done} = await reader.read()
      if (done) break
      bytes.set(value,pos)
      pos += value.length
    }
  } finally { await reader.cancel() }
  let crc = 0xffffffff
  for (const b of bytes) crc = table[(crc^b)&255]^(crc>>>8)
  if (pos!==item.size || ((~crc)>>>0)!==parseInt(item.crc,16)) throw Error('CRC32 校验失败')
  item.hash = hex(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)))
  return bytes
}

export async function zipSummary(blob) {
  const files = await zipDirectory(blob)
  const entries = files.length<=6 ? files : [...files.slice(0,3),...files.slice(-3)]
  for (const item of entries) {
    try { await readMember(blob,item) }
    catch (error) { item.reason = error.message }
  }
  return {total:files.length,entries,files}
}

async function browseZip(blob,add,token) {
  const label = add('p','正在读取目录…')
  const {total,entries,files} = await zipSummary(blob)
  if (version!==token) return
  const search = add('input','')
  search.type = 'search'
  search.placeholder = '按路径或文件名搜索'
  const nav = add('div','')
  const list = add('div','')
  const detail = add('div','')
  let page = 0, overview = total>6, request = 0
  function clearMember() {
    request++
    if (previewUrl) URL.revokeObjectURL(previewUrl)
    previewUrl = null
    detail.replaceChildren()
  }
  function put(parent,tag,text) {
    const node = document.createElement(tag)
    node.textContent = text
    parent.append(node)
    return node
  }
  async function inspect(item,row) {
    clearMember()
    const id = request
    row.after(detail)
    detail.textContent = '正在校验…'
    try {
      const bytes = await readMember(blob,item)
      if (id!==request || version!==token) return
      detail.replaceChildren()
      put(detail,'code','CRC32 校验通过 · SHA-256 '+item.hash)
      const type = fileType(item.name)
      if (type==='text/plain') put(detail,'pre',new TextDecoder().decode(bytes))
      else if (type.startsWith('image/')) {
        previewUrl = URL.createObjectURL(new Blob([bytes],{type}))
        put(detail,'img','').src = previewUrl
      }
    } catch (error) {
      if (id===request) detail.textContent = error.message
    }
  }
  function render() {
    clearMember()
    nav.replaceChildren()
    list.replaceChildren()
    const q = search.value.trim().toLowerCase()
    const matches = q ? files.filter(f=>f.name.toLowerCase().includes(q)) : files
    const pages = Math.max(1,Math.ceil(matches.length/10))
    label.textContent = '共 '+total+' 个文件 · '+(overview?'首尾各 3 个':matches.length+' 个匹配 · '+(page+1)+' / '+pages+' 页')
    if (total>6) put(nav,'button',overview?'浏览全部':'首尾摘要').onclick = () => {
      overview=!overview
      search.value=''
      page=0
      render()
    }
    if (!overview && pages>1) {
      for (const step of [-1,1]) {
        const btn = put(nav,'button',step<0?'上一页':'下一页')
        btn.disabled = page+step<0 || page+step>=pages
        btn.onclick = () => {page+=step;render()}
      }
    }
    for (const item of overview?entries:matches.slice(page*10,page*10+10)) {
      const row = put(list,'div','')
      row.className = 'member'
      put(row,'button',item.number+'. '+item.name).onclick = () => inspect(item,row)
      put(row,'div',item.size.toLocaleString()+' 字节 · 压缩后 '+item.packed.toLocaleString()+' 字节 · CRC32 '+item.crc)
      if (overview || total<=6) put(row,'code',item.hash?'SHA-256 '+item.hash:item.reason)
    }
  }
  search.oninput = () => {overview=false;page=0;render()}
  render()
}

const $ = id => document.getElementById(id)
let version = 0, previewUrl
function clearContent() {
  version++
  $('contents').replaceChildren()
  if (previewUrl) URL.revokeObjectURL(previewUrl)
  previewUrl = null
}
export function resetPreview() {
  const dialog = $('viewer')
  dialog.onclose = null
  if (dialog.open) dialog.close()
  clearContent()
  $('identity').hidden = true
  $('hashDetails').open = false
  $('preview').onclick = $('copyHash').onclick = null
  $('fullHash').textContent = $('shortHash').textContent = ''
}

export function identify(blob,name,hash,playback) {
  const {full,short} = fingerprint(hash)
  $('identity').hidden = false
  $('shortHash').textContent = short
  $('fullHash').textContent = full
  $('exact').textContent = blob.size.toLocaleString()+' 字节'
  $('copyHash').textContent = '复制 SHA-256'
  $('copyHash').onclick = async () => {
    try {
      await navigator.clipboard.writeText(full)
      $('copyHash').textContent = '已复制'
    } catch { $('copyHash').textContent = '请长按摘要复制' }
  }
  $('preview').textContent = fileType(name)==='application/zip' ? '浏览 ZIP' : '预览文件'
  $('preview').onclick = async () => {
    const dialog = $('viewer')
    const resume = playback?.()
    dialog.onclose = () => {
      clearContent()
      resume?.()
    }
    $('viewName').textContent = name
    $('viewHash').textContent = short
    dialog.showModal()
    const token = ++version
    const body = $('contents')
    const add = (tag,text) => {
      const el = document.createElement(tag)
      el.textContent = text
      body.append(el)
      return el
    }
    const type = fileType(name)
    try {
      if (type==='text/plain') {
        const text = await blob.slice(0,1048576).text()
        if (version!==token) return
        if (blob.size>1048576) add('p','仅预览前 1 MiB，下载可查看全文。')
        add('pre',text)
      } else if (type==='application/zip') {
        await browseZip(blob,add,token)
      } else if (type) {
        const pdf = type==='application/pdf'
        const tag = pdf ? 'iframe' : type.startsWith('image/') ? 'img' : type.split('/')[0]
        previewUrl = URL.createObjectURL(blob.slice(0,blob.size,type))
        if (pdf) {
          const link = add('a','若无法内嵌显示，点此用浏览器打开 PDF ↗')
          link.href = previewUrl
          link.target = '_blank'
          link.rel = 'noopener noreferrer'
        }
        const media = add(tag,'')
        media.title = name
        media.controls = true
        media.playsInline = true
        media.onerror = () => {
          if (version===token) add('p','当前浏览器无法显示此格式，请使用本地应用打开。')
        }
        media.src = previewUrl
      } else add('p','此格式暂不支持预览，仍可通过 SHA-256 核对内容。')
    } catch (error) {
      if (version===token) add('p','预览失败。'+error.message)
    }
  }
}
