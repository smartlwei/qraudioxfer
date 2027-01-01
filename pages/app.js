import {collection, unpack} from './court.js?v=5'
import {identify, resetPreview} from './preview.js'
import {Receiver, prepare, draw, LIMIT} from './transfer.js?v=5'
import {sample} from './samples.js'
import {Metrics} from './metrics.js'

const $ = id => document.getElementById(id)
const status = text => $('status').textContent = text
const size = n => n < 1024 ? n+' B' : (n/1024).toFixed(1)+' KiB'
let ticker
let session = 0, timer, stream, url, paused
function stopCamera() {
  stream?.getTracks().forEach(track => track.stop())
  stream = null
  $('video').srcObject = null
  $('video').hidden = true
}
function reset() {
  resetPreview()
  session++
  clearInterval(ticker)
  $('stats').hidden = true
  $('grid').replaceChildren()
  clearTimeout(timer)
  stopCamera()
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
  $('title').textContent = title
}
$('guide').onclick = () => document.querySelector('dialog').showModal()
$('back').onclick = $('finish').onclick = reset
window.addEventListener('pagehide',reset)
$('send').onclick = () => {
  openRole('发送文件')
  $('picker').hidden = false
  status('选择后自动展示二维码，或将文件拖到这里。上限 1 MiB。')
}
$('choose').onclick = () => $('file').click()
$('file').onchange = () => send($('file').files[0])
$('demo').onclick = () => send(new File(['你好，光渡！\nHello from QR Audio Xfer. 🌊'], 'hello.txt'))
$('returnLab').onclick = () => $('send').onclick()
for (const item of collection) {
  const button = document.createElement('button')
  button.textContent = item.ext.toUpperCase()+' · '+item.display
  const caption = document.createElement('small')
  caption.textContent = item.label
  button.append(caption)
  button.onclick = async () => {
    const token = ++session
    $('picker').hidden = true
    $('title').textContent = item.label+' · '+item.display
    status('正在准备样本并核对 SHA-256…')
    try {
      const {file,hash} = await unpack(item)
      if (token!==session) return
      identify(file,file.name,hash)
      const available = file.size<=LIMIT
      const frames = Math.ceil(file.size/blockSize())
      const seconds = frames*Number($('interval').value)/1000
      const duration = seconds<60 ? Math.ceil(seconds)+' 秒' : (seconds/60).toFixed(1)+' 分钟'
      status(available ? frames+' 帧 · 一轮约 '+duration+'（不含绘制耗时）' :
        '样本已校验，可预览或下载。当前二维码传输上限为 1 MiB。')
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
const blockSize = () => Number($('block').value)
function estimate() {
  const frames = Math.ceil(sample(selected).size/blockSize())
  const seconds = Math.ceil(frames * Number($('interval').value)/1000)
  $('estimate').textContent = frames+' 帧 · 每轮约 '+seconds+' 秒（不含绘制耗时）'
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
    const data = await prepare(file, blockSize())
    if (token !== session) return
    let sequence = 0
    $('speed').value = $('interval').value
    paused = false
    $('pause').textContent = '暂停'
    $('title').textContent = file.name+' · '+size(file.size)
    status('请用接收端扫码，确认保存后再结束发送。')
    function show() {
      const index = sequence % data.count
      const round = Math.floor(sequence / data.count)+1
      draw($('code'), data.frame(sequence), window.qrcode)
      $('info').textContent = '第 '+round+' 轮 · 第 '+(index+1)+' / '+data.count+' 帧'
      if (data.count > 1) timer = setTimeout(() => {
        sequence++
        show()
      }, Number($('speed').value))
    }
    show()
    $('play').hidden = $('code').hidden = false
    $('pause').hidden = $('speed').hidden = data.count === 1
    $('pause').onclick = () => {
      paused = !paused
      $('pause').textContent = paused ? '继续' : '暂停'
      if (paused) clearTimeout(timer)
      else show()
    }
    identify(file,file.name,data.hash,() => {
      if (paused || data.count===1) return
      $('pause').onclick()
      return () => { if (session===token && paused) $('pause').onclick() }
    })
  } catch (error) {
    if (token !== session) return
    $('picker').hidden = false
    status(error.message)
  }
}

const percent = value => value === null ? '—' : (100*value).toFixed(1)+'%'
function dashboard(receiver) {
  const metrics = new Metrics()
  const grid = $('grid')
  function render() {
    const m = metrics.read(performance.now(), receiver.size)
    $('rate').textContent = size(Math.round(m.rate))+'/s'
    $('elapsed').textContent = m.seconds.toFixed(1)+' 秒'
    $('eta').textContent = m.eta === null ? '—' : Math.ceil(m.eta)+' 秒'
    $('first').textContent = m.first === null && metrics.span ? '采集中' : percent(m.first)
    $('loss').textContent = percent(m.loss)
    $('duplicates').textContent = metrics.span ? metrics.duplicates : '—'
  }
  return () => {
    const {count, event} = receiver
    if (!event) return
    if (!grid.children.length) {
      const cells = document.createDocumentFragment()
      for (let i=0;i<count;i++) cells.append(document.createElement('i'))
      grid.append(cells)
      $('stats').hidden = false
      ticker = setInterval(render, 300)
    }
    if (event.sequence !== null && metrics.span) {
      const previous = metrics.origin + metrics.span - 1
      for (let j=previous+1;j<Math.min(event.sequence,previous+count+1);j++) {
        if (!receiver.parts.has(j%count)) grid.children[j%count].className = 'missed'
      }
    }
    metrics.record(event, count, performance.now())
    grid.children[event.i].className = 'ok'
    if (receiver.parts.size === count) clearInterval(ticker)
    render()
  }
}

$('receive').onclick = $('retry').onclick = async () => {
  openRole('接收文件')
  const token = session
  const video = $('video'), receiver = new Receiver()
  const update = dashboard(receiver)
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d',{willReadFrequently:true})
  function fail(message) {
    if (session !== token) return
    clearInterval(ticker)
    stopCamera()
    status(message)
    $('retry').hidden = false
  }
  status('请允许使用摄像头。')
  try {
    const camera = await navigator.mediaDevices.getUserMedia({
      video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:960}}
    })
    if (token !== session) return camera.getTracks().forEach(t => t.stop())
    stream = camera
    video.srcObject = stream
    video.hidden = false
    await video.play()
    if (token !== session) return
    status('对准完整二维码，保持稳定。')
    scan()
  } catch {
    fail('无法开启摄像头。请使用 HTTPS 或 localhost，检查相机权限和占用情况。')
  }
  async function scan() {
    if (token !== session) return
    try {
      const side = Math.min(video.videoWidth, video.videoHeight)
      if (!stream.active) return fail('相机已关闭，请重试。')
      if (side && video.readyState >= 2) {
        const n = Math.min(900,side)
        if (canvas.width !== n || canvas.height !== n) canvas.width = canvas.height = n
        ctx.drawImage(video,(video.videoWidth-side)/2,(video.videoHeight-side)/2,side,side,0,0,n,n)
        const qr = window.jsQR(ctx.getImageData(0,0,n,n).data,n,n,{inversionAttempts:'dontInvert'})
        const fresh = qr && receiver.accept(qr.data)
        if (qr) update()
        if (fresh) {
          const done = receiver.parts.size
          $('info').textContent = receiver.name+' · '+size(receiver.size)+' · '+done+' / '+receiver.count+' 帧 · '+percent(done/receiver.count)+' · '+receiver.block+' B/帧'
          const bar = $('progress')
          bar.hidden = false
          bar.max = receiver.count
          bar.value = done
          status('正在接收，漏帧会在下一轮补齐。')
          if (done === receiver.count) {
            stopCamera()
            status('正在校验…')
            const blob = await receiver.assemble()
            if (token !== session) return
            identify(blob,receiver.name,receiver.hash)
            url = URL.createObjectURL(blob)
            $('save').href = url
            $('save').download = receiver.name
            $('save').hidden = false
            status('接收完成，SHA-256 校验通过。')
            return
          }
        }
      }
      timer = setTimeout(scan,50)
    } catch (error) { fail(error.message) }
  }
}
