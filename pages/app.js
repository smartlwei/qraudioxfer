import {Checkpoint,incomplete,discard} from './checkpoint.js?v=9'
import {links,chooseLink} from './transports.js?v=9'
import {cooperativeSender,cooperativeReceiver} from './cooperate.js?v=9'
import {Sound} from './sound.js?v=9'
import {audioSeconds,AUDIO_BLOCK} from './modem.js?v=9'
import {collection, unpack} from './court.js?v=6'
import {identify, resetPreview} from './preview.js?v=6'
import {Receiver, prepare, draw, LIMIT} from './transfer.js?v=9'
import {sample} from './samples.js'
import {Metrics} from './metrics.js?v=9'

const $ = id => document.getElementById(id)
const timeLabel = s => s>=3600 ? (s/3600).toFixed(1)+' 小时' : s>=60 ? (s/60).toFixed(1)+' 分钟' : Math.ceil(s)+' 秒'
const status = text => $('status').textContent = text
const size = n => n >= 1048576 ? (n/1048576).toFixed(1)+' MiB' : n < 1024 ? n+' B' : (n/1024).toFixed(1)+' KiB'
let ticker
let session = 0, timer, stream, url, paused
let mode = 'optical', sound
let coordination, opticalBlock, feedbackBlock='960'
const cooperative = () => !!links[mode]?.available
const audio = () => ['acoustic','dual','talk'].includes(mode)
const visual = () => mode!=='acoustic' && mode!=='talk'
const labels = {optical:'二维码',acoustic:'声音',dual:'双通道',cooperative:links.cooperative.label,talk:links.talk.label}
for (const id of Object.keys(labels)) $(id).onclick = () => {
  if (id==='cooperative' && mode!=='cooperative') {
    opticalBlock=$('block').value
    $('block').value=feedbackBlock
  } else if (id!=='cooperative' && mode==='cooperative') {
    feedbackBlock=$('block').value
    $('block').value=opticalBlock
  }
  mode = id
  for (const key of Object.keys(labels)) $(key).setAttribute('aria-pressed',key===mode)
  $('sendHint').textContent = !audio()?'选择文件，展示动态二维码':visual()?'展示二维码并播放声音':'选择文件，用扬声器播放'
  $('receiveHint').textContent = !audio()?'打开摄像头，扫描另一台设备':visual()?'同时使用摄像头和麦克风':'打开麦克风，接收声音'
  $('channelHint').textContent = audio()?'两端选择相同通道 · 实验功能，建议先试 49 B 文本':'两台设备选择相同通道'
  if (cooperative()) {
    $('sendHint').textContent='展示二维码，用麦克风接收回执'
    $('receiveHint').textContent='扫描二维码，用扬声器回传进度'
    $('channelHint').textContent='一对一 · 接收端会间歇发声，请低音量外放'
  }
  if (mode==='talk') {
    $('sendHint').textContent='播放数据音，等待接收回音'
    $('receiveHint').textContent='接收数据音，自动回传进度'
    $('channelHint').textContent='双向声音 · 双方允许麦克风，低音量外放'
  }
  $('capacityHint').hidden=mode!=='cooperative'
  $('settings').hidden = !visual()
  $('capacity').hidden = audio()
  estimate()
}
let checkpoint, wake, keeping=false
async function keepAwake(enabled) {
  keeping=enabled
  if (!enabled) {
    wake?.release().catch(()=>{})
    wake=null
  } else if (!wake && navigator.wakeLock && !document.hidden) {
    try {
      const lock=await navigator.wakeLock.request('screen')
      if (!keeping || wake) return lock.release()
      wake=lock
      lock.addEventListener('release',()=>{if(wake===lock) wake=null})
    } catch { /* optional on battery-saving devices */ }
  }
}
document.addEventListener?.('visibilitychange',()=>{
  if (document.hidden) checkpoint?.flush()
  else if (keeping) keepAwake(true)
})
async function listSaved() {
  if (!globalThis.indexedDB) return
  try {
    const items=await incomplete()
    $('history').hidden=!items.length
    $('historyLabel').textContent='本机断点 · '+items.length+' 个未完成文件'
    $('records').replaceChildren()
    for (const item of items) {
      const row=document.createElement('div')
      const desc=document.createElement('p')
      desc.textContent=item.name+' · '+size(item.size)+' · '+item.received+'/'+item.count+' 块 · '+labels[item.mode]+' · '+item.block+' B/块'
      const resume=document.createElement('button')
      resume.textContent='继续接收'
      resume.onclick=()=>{ $(item.mode).onclick(); $('receive').onclick() }
      const remove=document.createElement('button')
      remove.textContent='删除'
      remove.onclick=async()=>{
        if (!confirm('删除本机断点？'+item.name)) return
        try { await discard(item.key);await listSaved() }
        catch { remove.textContent='删除失败' }
      }
      row.append(desc,resume,remove)
      $('records').append(row)
    }
  } catch { $('history').hidden=true }
}
listSaved()
function stopMedia(keepFeedback=false) {
  if (!keepFeedback) {
    coordination?.close()
    coordination=null
  }
  sound?.close()
  sound = null
  $('soundPanel').hidden = !keepFeedback
  $('broadcast').onclick = null
  $('broadcast').textContent = '开始播放声音'
  $('level').value = 0
  stream?.getTracks().forEach(track => track.stop())
  stream = null
  $('video').srcObject = null
  $('video').hidden = true
}
function reset() {
  keepAwake(false)
  checkpoint?.flush().then(listSaved)
  checkpoint=null
  $('storageNote').hidden=true
  resetPreview()
  $('pause').onclick = null
  session++
  clearInterval(ticker)
  $('stats').hidden = true
  $('grid').replaceChildren()
  clearTimeout(timer)
  stopMedia()
  if (url) URL.revokeObjectURL(url)
  $('save').removeAttribute('href')
  $('save').textContent = '保存文件'
  $('playSample').onclick = null
  $('sampleActions').hidden = true
  $('file').value = ''
  $('info').textContent = ''
  for (const id of ['work','picker','play','progress','save','code','retry']) $(id).hidden = true
  $('home').hidden = false
}
function openRole(title) {
  reset()
  $('home').hidden = true
  $('work').hidden = false
  $('title').textContent = title+' · '+labels[mode]
}
$('guide').onclick = () => document.querySelector('dialog').showModal()
$('back').onclick = $('finish').onclick = reset
window.addEventListener('pagehide',reset)
$('send').onclick = () => {
  openRole('发送文件')
  $('picker').hidden = false
  if (mode==='talk') return status('请先开启接收端，双方低音量外放。自动调整 60–240 B/包。')
  if (cooperative()) return status('请先让接收端开启扫码协同。选好文件后开启麦克风。')
  status(audio()?'声音每帧 120 B，适合小文件。选好后点击播放。':'选择后自动展示二维码，或将文件拖到这里。上限 100 MiB。')
}
$('choose').onclick = () => $('file').click()
$('file').onchange = () => send($('file').files[0])
$('demo').onclick = () => send(new File(['你好，光渡！\nHello from QR Audio Xfer. 🌊'], 'hello.txt'))
$('returnLab').onclick = () => $('send').onclick()
for (const item of collection) {
  const button = document.createElement('button')
  button.textContent = item.ext.toUpperCase()+' · '+item.display
  button.onclick = async () => {
    const token = ++session
    $('picker').hidden = true
    $('title').textContent = item.name+' · '+item.display
    status('正在准备样本并核对 SHA-256…')
    try {
      const {file,hash} = await unpack(item)
      if (token!==session) return
      identify(file,file.name,hash)
      const available = file.size<=LIMIT
      const frames = Math.ceil(file.size/blockSize())
      status(available ? prediction(file) :
        '样本已校验，可预览或下载。当前二维码传输上限为 100 MiB。')
      url = URL.createObjectURL(file)
      $('save').href = url
      $('save').download = file.name
      $('save').textContent = '下载样本'
      $('save').hidden = $('sampleActions').hidden = false
      $('playSample').hidden = !available
      $('playSample').onclick = () => {
        openRole('发送文件')
        return send(file)
      }
    } catch (error) {
      if (token!==session) return
      $('picker').hidden = false
      $('title').textContent = '发送文件'
      status(error instanceof TypeError ? '样本加载失败，请联网后重试。' : error.message)
    }
  }
  $('court').append(button)
}
let selected = '20'
const blockSize = () => audio()?AUDIO_BLOCK:Number($('block').value)
function prediction(file) {
  if (mode==='talk') return Math.max(1,Math.ceil(file.size/60))+' 块 · 每包 60–240 B，自动调节'
  if (cooperative()) return Math.max(1,Math.ceil(file.size/120))+' 块 · 自适应容量上限 '+Math.floor(blockSize()/120)*120+' B/码'
  const frames = Math.max(1,Math.ceil(file.size/blockSize()))
  const qr = visual()?'二维码 '+timeLabel(frames*Number($('interval').value)/1000):''
  const wave = audio()?'声音 '+timeLabel(audioSeconds(file.size,file.name)):''
  return frames+' 帧 · 每轮预计 '+[qr,wave].filter(Boolean).join(' / ')
}
function estimate() {
  $('estimate').textContent = prediction(sample(selected))
}
for (const key of ['1','5','10','20','50','100','500','loading.gif','test-document.pdf']) {
  const button = document.createElement('button')
  button.textContent = Number(key) ? key+' KiB' : key.split('.').pop().toUpperCase()+' · '+size(sample(key).size)
  button.setAttribute('aria-pressed', key === selected)
  button.onclick = () => {
    selected = key
    for (const item of $('samples').children) item.setAttribute('aria-pressed', item === button)
    estimate()
  }
  $('samples').append(button)
}
$('interval').onchange = $('block').onchange = estimate
$('startTest').onclick = () => send(sample(selected))
estimate()

$('picker').ondragover = e => e.preventDefault()
$('picker').ondrop = e => {
  e.preventDefault()
  send(e.dataTransfer.files[0])
}
async function send(file) {
  if (!file) return
  const token = ++session
  $('picker').hidden = true
  status('正在准备文件…')
  try {
    const data = await prepare(file, cooperative()?chooseLink(mode).unit:blockSize())
    if (token !== session) return
    keepAwake(true)
    let sequence = 0, acousticSequence = 0, started = false
    $('speed').value = $('interval').value
    paused = false
    $('pause').textContent = '暂停'
    $('title').textContent = file.name+' · '+size(file.size)
    if (cooperative()) {
      const controller=coordination=cooperativeSender(data,mode==='talk'?240:blockSize(),chooseLink(mode),()=>keepAwake(false))
      identify(file,file.name,data.hash,()=>controller.preview())
      return
    }
    function position(seq) {
      return '第 '+(Math.floor(seq/data.count)+1)+' 轮 · 第 '+(seq%data.count+1)+' / '+data.count+' 帧'
    }
    function show() {
      draw($('code'), data.frame(sequence), window.qrcode)
      $('info').textContent = position(sequence)
      if (data.count>1) timer = setTimeout(() => {sequence++;show()},Number($('speed').value))
    }
    async function transmit() {
      const active = sound
      $('soundNote').textContent = '声音 · '+position(acousticSequence)
      try {
        await active.play(data.frame(acousticSequence),()=>{
          if (session!==token || sound!==active) return
          acousticSequence++
          transmit()
        })
      } catch {
        if (session!==token || sound!==active) return
        pause()
        status('无法播放声音，请检查音频输出后继续。')
      }
    }
    function pause() {
      paused = true
      clearTimeout(timer)
      sound?.close()
      sound = null
      $('pause').textContent = '继续'
      if (audio()) $('soundNote').textContent = '声音已暂停'
    }
    function start() {
      if (audio()) {
        try { sound = new Sound() }
        catch (error) { status(error.message);return }
        $('broadcast').hidden = true
        $('soundTitle').textContent = '扬声器发送中'
        transmit()
      }
      started = true
      paused = false
      $('pause').textContent = '暂停'
      $('pause').hidden = !audio() && data.count===1
      $('speed').hidden = !visual() || data.count===1
      $('code').hidden = !visual()
      if (visual()) show()
      status('正在循环发送，请确认接收端保存后结束。')
    }
    $('play').hidden = false
    $('pause').hidden = $('speed').hidden = true
    $('pause').onclick = () => paused?start():pause()
    if (audio()) {
      status(prediction(file))
      $('soundPanel').hidden = $('broadcast').hidden = false
      $('level').hidden = true
      $('soundTitle').textContent = '请先开启接收端'
      $('soundNote').textContent = '会发出连续可听音调，请先调低音量，使用外放。'
      $('broadcast').onclick = start
    } else start()
    identify(file,file.name,data.hash,() => {
      if (!started || paused || (!audio() && data.count===1)) return
      pause()
      return () => { if (session===token && paused) start() }
    })
  } catch (error) {
    if (token !== session) return
    $('picker').hidden = false
    status(error.message)
  }
}

const percent = value => value < 1 && value >= 0.9995 ? '<100%' : value === null ? '—' : (100*value).toFixed(1)+'%'
function dashboard(receiver,save) {
  const metrics = new Metrics()
  const grid = $('grid')
  const group = () => Math.ceil(receiver.count/1024)
  let totals
  function render() {
    const m = metrics.read(performance.now(), receiver.size)
    $('rate').textContent = size(Math.round(m.rate))+'/s'
    $('elapsed').textContent = m.seconds.toFixed(1)+' 秒'
    $('eta').textContent = m.eta === null ? '—' : timeLabel(m.eta)
    $('first').textContent = m.first === null && metrics.span ? '采集中' : percent(m.first)
    $('loss').textContent = percent(m.loss)
    $('duplicates').textContent = metrics.span ? metrics.duplicates : '—'
  }
  return (restored=false) => {
    const {count, event} = receiver
    if (!event) return
    if (!grid.children.length) {
      const cells = document.createDocumentFragment()
      const length = Math.ceil(count/group())
      totals = new Uint16Array(length)
      $('groupSize').textContent = group()===1 ? '分块进度' : '每格最多 '+group()+' 帧'
      for (let i=0;i<length;i++) cells.append(document.createElement('i'))
      grid.append(cells)
      $('stats').hidden = false
      ticker = setInterval(render, 300)
    }
    if (restored) {
      totals.fill(0)
      metrics.initial=0
      for (let i=0;i<count;i++) if (receiver.seen[i]) {
        totals[Math.floor(i/group())]++
        metrics.initial+=Math.min(receiver.block,receiver.size-i*receiver.block)
      }
      metrics.initial-=metrics.received
      for (let i=0;i<totals.length;i++) {
        grid.children[i].className=totals[i]===Math.min(group(),count-i*group())?'ok':totals[i]?'partial':''
      }
      if (receiver.received===count) clearInterval(ticker)
      render()
      return
    }
    if (event.fresh) save.mark(event.i)
    if (event.sequence !== null && metrics.span) {
      const previous = metrics.origin + metrics.span - 1
      const stop = Math.min(event.sequence,previous+count+1)
      for (let j=previous+1;j<stop;) {
        const index = j%count
        const cell = Math.floor(index/group())
        if (grid.children[cell].className!=='ok') grid.children[cell].className = 'missed'
        j += Math.min((cell+1)*group(),count)-index
      }
    }
    metrics.record(event, count, performance.now())
    const cell = Math.floor(event.i/group())
    if (event.fresh) totals[cell]++
    const node = grid.children[cell]
    if (totals[cell]===Math.min(group(),count-cell*group())) node.className = 'ok'
    else if (node.className!=='missed') node.className = 'partial'
    if (receiver.received === count) clearInterval(ticker)
    render()
  }
}

$('receive').onclick = $('retry').onclick = async () => {
  openRole('接收文件')
  const token = session
  const video = $('video'), receiver = new Receiver()
  const save=checkpoint=new Checkpoint(receiver,mode,message=>{
    if (session!==token || finished) return
    $('storageNote').hidden=false
    $('storageNote').textContent=message
  })
  const update = dashboard(receiver,save)
  let restoring=false, pending=[]
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d',{willReadFrequently:true})
  let finished = false, errors = 0, heard = 0, scanned = 0
  for (const key of ['firstBox','lossBox','repeatBox']) $(key).hidden = mode==='dual' || cooperative()
  $('retry').textContent = '重新接收'
  function fail(message) {
    if (session !== token) return
    finished = true
    save.flush()
    keepAwake(false)
    clearTimeout(timer)
    clearInterval(ticker)
    stopMedia()
    status(message)
    $('retry').hidden = false
  }
  async function accept(text,source) {
    if (token!==session || finished) return
    try {
      if (typeof text!=='string') return
      if (restoring) {
        if (pending.length<16 && pending.at(-1)?.[0]!==text) pending.push([text,source])
        return
      }
      const first=!receiver.key
      const fresh = cooperative()?coordination.ingest(text):receiver.accept(text)
      if (mode==='dual' && receiver.event) receiver.event.sequence = null
      if (!cooperative()) update()
      if (fresh) source==='audio'?heard++:scanned++
      if (audio() && !cooperative()) $('soundNote').textContent = '声音新增 '+heard+' 帧 · 坏帧 '+errors+(visual()?' · 扫码新增 '+scanned+' 帧':'')
      if (!fresh) return
      if (first) {
        restoring=true
        let meta
        if (receiver.received!==receiver.count) {
          try { meta=await save.restore() } catch { save.unavailable() }
        }
        if (session!==token || finished) return
        if (save.restored) update(true)
        if (cooperative()) {
          save.feedback=coordination.feedback
          coordination.ready(meta)
        }
        if (receiver.received!==receiver.count) save.flush()
        restoring=false
        if (pending.length) queueMicrotask(()=>{
          for (const [frame,channel] of pending.splice(0)) accept(frame,channel)
        })
      }
      const done = receiver.received
      const counts = mode==='dual'?' · 扫码 '+scanned+' / 声音 '+heard:''
      $('info').textContent = receiver.name+' · '+size(receiver.size)+' · '+done+' / '+receiver.count+(cooperative()?' 块 · ':' 帧 · ')+percent(done/receiver.count)+(cooperative()?'':' · '+receiver.block+' B/帧')+counts
      const bar = $('progress')
      bar.hidden = false
      bar.max = receiver.count
      bar.value = done
      status(cooperative()?'正在接收，缺块将通过声音反馈。':'正在接收，漏帧会在下一轮补齐。')
      if (done!==receiver.count) return
      finished = true
      clearTimeout(timer)
      stopMedia(cooperative())
      status('正在校验…')
      let blob
      try { blob=await receiver.assemble() }
      finally { await save.remove().catch(()=>{}) }
      if (token !== session) return
      keepAwake(false)
      $('storageNote').hidden=true
      if (cooperative()) coordination.verified()
      identify(blob,receiver.name,receiver.hash)
      url = URL.createObjectURL(blob)
      $('save').href = url
      $('save').download = receiver.name
      $('save').hidden = false
      status('接收完成，SHA-256 校验通过。')
    } catch (error) { fail(error.message) }
  }
  const devices = mode==='dual'?'摄像头和麦克风':audio()?'麦克风':'摄像头'
  status('请允许使用'+devices+'。')
  try {
    if (cooperative()) coordination=cooperativeReceiver(receiver,update,chooseLink(mode))
    const active = audio() && !cooperative() ? new Sound() : null
    sound = active
    active?.ctx.resume().catch(()=>{})
    const media = await navigator.mediaDevices.getUserMedia({
      video:visual() && {facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1080}},
      audio:audio() && {channelCount:1,echoCancellation:false,noiseSuppression:false,autoGainControl:false}
    })
    if (token!==session) return media.getTracks().forEach(t=>t.stop())
    stream = media
    keepAwake(true)
    for (const track of media.getTracks()) track.onended = () => {
      if (!finished) fail(devices+'已关闭，请重试。')
    }
    if (mode==='talk') {
      await coordination.listen(media,accept,fail)
      if (token!==session || finished) return
    }
    if (active) {
      active.stream = media
      $('soundPanel').hidden = $('level').hidden = false
      $('broadcast').hidden = true
      $('soundTitle').textContent = '麦克风电平'
      $('soundNote').textContent = '等待声音同步…'
      await active.capture(text=>accept(text,'audio'),state=>{
        if (token!==session || finished) return
        $('soundNote').textContent = state==='sync'?'已同步，正在解码…':'坏帧 '+(++errors)+' · 等待下一帧'
      },level=>{ $('level').value = level },fail)
      if (token!==session || finished) return
    }
    if (visual()) {
      video.srcObject = media
      video.hidden = false
      await video.play()
      if (token!==session || finished) return
      scan()
    }
    if (!receiver.received) status(audio()?'接收已开启，请在发送端播放声音。'+(visual()?'同时对准二维码。':''):'对准完整二维码，保持稳定。')
  } catch (error) {
    if (!finished) fail('无法启动'+devices+'。请检查 HTTPS、权限和设备占用。'+error.message)
  }
  function scan() {
    if (token!==session || finished) return
    try {
      const side = Math.min(video.videoWidth, video.videoHeight)
      if (!stream.active) return fail('相机已关闭，请重试。')
      if (side && video.readyState >= 2) {
        const n = Math.min(1200,side)
        if (canvas.width !== n || canvas.height !== n) canvas.width = canvas.height = n
        ctx.drawImage(video,(video.videoWidth-side)/2,(video.videoHeight-side)/2,side,side,0,0,n,n)
        const qr = window.jsQR(ctx.getImageData(0,0,n,n).data,n,n,{inversionAttempts:'dontInvert'})
        if (qr) accept(qr.data,'qr')
      }
      if (!finished) timer = setTimeout(scan,50)
    } catch (error) { fail(error.message) }
  }
}
