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

// Read the central directory, skipping folders. Never write archive paths to disk.
export async function zipSummary(blob) {
  const buffer = await blob.arrayBuffer()
  const view = new DataView(buffer)
  const u16 = p => view.getUint16(p,true)
  const u32 = p => view.getUint32(p,true)
  const end = buffer.byteLength
  let e = end-22
  while (e >= Math.max(0,end-65557) && (u32(e)!==0x06054b50 || e+22+u16(e+20)!==end)) e--
  if (e < Math.max(0,end-65557) || u32(e+4) || u16(e+8)!==u16(e+10) ||
      u32(e+16)+u32(e+12)!==e) throw Error('不支持分卷、ZIP64 或损坏的 ZIP。')
  let p = u32(e+16)
  const files = []
  for (let n=0; n<u16(e+10); n++) {
    if (p+46>e || u32(p)!==0x02014b50) throw Error('ZIP 目录不完整。')
    const length = u16(p+28)
    const next = p+46+length+u16(p+30)+u16(p+32)
    if (next>e) throw Error('ZIP 条目越界。')
    const raw = new Uint8Array(buffer,p+46,length)
    const flags = u16(p+8)
    let name = new TextDecoder().decode(raw)
    if (!(flags & 2048) && name.includes('�')) name = new TextDecoder('gb18030').decode(raw)
    if (!name.endsWith('/') && !(u32(p+38)&16)) {
      files.push({name,flags,method:u16(p+10),crc:u32(p+16).toString(16).padStart(8,'0'),
        packed:u32(p+20),size:u32(p+24),offset:u32(p+42),number:files.length+1})
    }
    p = next
  }
  const entries = files.length<=6 ? files : [...files.slice(0,3),...files.slice(-3)]
  for (const item of entries) {
    if (item.flags & 1) item.reason = '已加密'
    else if (item.size>4*1024*1024) item.reason = '解压后超过 4 MiB'
    else if (![0,8].includes(item.method)) item.reason = '不支持此压缩方式'
    else try {
      const h = item.offset
      const start = h+30+u16(h+26)+u16(h+28)
      if (u32(h)!==0x04034b50 || start+item.packed>u32(e+16)) throw Error()
      const part = blob.slice(start,start+item.packed)
      let stream = part.stream()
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
      if (pos!==item.size) throw Error()
      item.hash = hex(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)))
    } catch { item.reason = '浏览器无法解压该条目' }
  }
  return {total:files.length,entries}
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
        const text = await blob.text()
        if (version===token) add('pre',text)
      } else if (type==='application/zip') {
        const label = add('p','正在读取目录…')
        const {total,entries} = await zipSummary(blob)
        if (version!==token) return
        label.textContent = '共 '+total+' 个文件'+(total>6?' · 仅列出前 3 个和后 3 个':'')
        for (const item of entries) {
          add('h4',item.number+'. '+item.name)
          add('div',item.size.toLocaleString()+' 字节 · 压缩后 '+item.packed.toLocaleString()+' 字节 · CRC32 '+item.crc)
          add('code','SHA-256 '+(item.hash ?? '未计算（'+item.reason+'）'))
        }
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
