import manifest from './court/manifest.js?v=5'

const labels = {
  txt: '赛后采访', mp4: '绝杀短片 · 6 秒', png: '起跳海报', gif: '循环回放',
  pdf: '分镜册 · 12 页', zip50: '30 帧 + 封面', zip100: '60 帧 + 封面'
}
export const collection = Object.entries(manifest).map(([key,entry]) => {
  const ext = key.startsWith('zip') ? 'zip' : key
  const unit = entry.size < 1048576 ? 'KiB' : 'MiB'
  const size = entry.size / (unit==='KiB'?1024:1048576)
  return {...entry,key,label:labels[key],ext,display:size+' '+unit,
    name:'court-07-'+size+unit+'.'+ext}
})

export async function unpack(item) {
  if (!globalThis.DecompressionStream) throw Error('请使用支持 gzip 解压的新版浏览器。')
  const payload = (await import('./court/'+item.key+'.js?v='+item.hash.slice(0,12))).default
  const packed = Uint8Array.from(atob(payload),c=>c.charCodeAt(0))
  const stream = new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'))
  const blob = await new Response(stream).blob()
  if (blob.size!==item.size) throw Error('样本大小不符，请刷新页面重试。')
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer()))
  const hex = Array.from(digest,b=>b.toString(16).padStart(2,'0')).join('')
  if (hex!==item.hash) throw Error('样本校验失败，请刷新页面重试。')
  return {file:new File([blob],item.name),hash:btoa(String.fromCharCode(...digest))}
}
