import {Receiver, prepare, draw} from './transfer.js'

const $ = id => document.getElementById(id)
const status = text => $('status').textContent = text
const size = n => n < 1024 ? n+' B' : (n/1024).toFixed(1)+' KiB'
let session = 0, timer, stream, url, paused
function stopCamera() {
  stream?.getTracks().forEach(track => track.stop())
  stream = null
  $('video').srcObject = null
  $('video').hidden = true
}
function reset() {
  session++
  clearTimeout(timer)
  stopCamera()
  if (url) URL.revokeObjectURL(url)
  $('save').removeAttribute('href')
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
    const data = await prepare(file)
    if (token !== session) return
    let index = 0, round = 1
    paused = false
    $('pause').textContent = '暂停'
    $('title').textContent = file.name+' · '+size(file.size)
    status('请用接收端扫码，确认保存后再结束发送。')
    function show() {
      draw($('code'), data.frame(index), window.qrcode)
      $('info').textContent = '第 '+round+' 轮 · 第 '+(index+1)+' / '+data.count+' 帧'
      if (data.count > 1) timer = setTimeout(() => {
        index = (index+1) % data.count
        if (!index) round++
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
  } catch (error) {
    if (token !== session) return
    $('picker').hidden = false
    status(error.message)
  }
}

$('receive').onclick = $('retry').onclick = async () => {
  openRole('接收文件')
  const token = session
  const video = $('video'), receiver = new Receiver()
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d',{willReadFrequently:true})
  function fail(message) {
    if (session !== token) return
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
        if (qr && receiver.accept(qr.data)) {
          const done = receiver.parts.size
          $('info').textContent = receiver.name+' · '+size(receiver.size)+' · '+done+' / '+receiver.count+' 帧'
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
