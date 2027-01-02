import {Sound} from './sound.js?v=9'
import {SendWindow,Feedback} from './window.js?v=9'
import {draw} from './transfer.js?v=9'
import {links} from './transports.js?v=9'

const $ = id => document.getElementById(id)
const status = message => $('status').textContent=message
const now = () => performance.now()
const microphone={channelCount:1,echoCancellation:false,noiseSuppression:false,autoGainControl:false}

export function cooperativeSender(data,ceiling,link=links.cooperative,onComplete=()=>{}) {
  const voice=link.medium==='sound'
  const flow=new SendWindow(data,ceiling,now(),link)
  let mic, sound, timer, closed=false, running=false, waiting=false, losses=0
  const button=$('broadcast')
  $('soundPanel').hidden=$('play').hidden=button.hidden=false
  $('pause').hidden=$('speed').hidden=$('level').hidden=true
  $('soundTitle').textContent=voice?'声波协同 · 双方交替播放':'扫码协同 · 麦克风接收回执'
  $('soundNote').textContent='请先开启接收端，双方低音量外放。'
  button.textContent=voice?'开启麦克风并播放':'开启麦克风并发送'
  button.disabled=false
  status('等待开始 · 每'+(voice?'包':'码')+'上限 '+flow.limit*link.unit+' B')
  function stop() {
    running=waiting=false
    clearTimeout(timer)
    sound?.close()
    mic?.getTracks().forEach(t=>t.stop())
    mic=null
    sound=null
    $('level').hidden=true
  }
  function progress() {
    const bar=$('progress')
    bar.hidden=false
    bar.max=data.count
    bar.value=flow.confirmed
    $('info').textContent='已确认 '+flow.confirmed+' / '+data.count+' 块 · 重发 '+flow.repairs+' 块'
    $('soundTitle').textContent='窗口 '+(flow.base+1)+'–'+flow.end+' · 每'+(voice?'包':'码')+'容量 '+flow.capacity*link.unit+' B'
  }
  function render() {
    if (!running || flow.done) return
    const frame=flow.next(now())
    $('soundNote').textContent='当前块 '+(frame.start+1)+'–'+frame.stop+' · 最新回执 #'+flow.report
    progress()
    if (!voice) {
      draw($('code'),frame.text,window.qrcode)
      status(now()-flow.last>6000?'未收到新回执，已降低容量。请检查接收端外放和本机麦克风。':'正在发送，按接收端回执推进。')
      timer=setTimeout(render,Number($('speed').value))
      return
    }
    status(losses?'回执超时，缩小音包重发 · '+losses+' 次':'正在播放数据音…')
    const active=sound
    active.play(frame.text,()=>{
      if (active!==sound) return
      waiting=true
      status('等待接收端回音…')
      timer=setTimeout(()=>{
        waiting=false
        flow.timeout()
        losses++
        render()
      },3100)
    }).catch(()=>{if(active===sound) fail()})
  }
  function pause() {
    stop()
    $('pause').textContent='继续'
    $('code').hidden=true
    status('已暂停，保留确认进度。')
  }
  function fail() {
    if (closed || flow.done) return
    stop()
    $('code').hidden=$('pause').hidden=true
    button.hidden=button.disabled=false
    status('音频设备不可用，请检查权限后重试。')
  }
  function receipt(ack) {
    if (!running || typeof ack!=='object' || (voice && !waiting) || !flow.acknowledge(ack,now())) return
    progress()
    if (flow.done) {
      stop()
      onComplete()
      $('code').hidden=$('pause').hidden=$('speed').hidden=true
      $('soundTitle').textContent='收到完成回执'
      $('soundNote').textContent='接收端已通过 SHA-256 校验。'
      status('传输完成，可结束发送。')
    } else if (voice) {
      waiting=false
      clearTimeout(timer)
      losses=0
      flow.cursor=flow.base
      timer=setTimeout(render,270)
    }
  }
  async function start() {
    if (closed || flow.done || sound) return
    button.disabled=true
    let active
    try {
      active=sound=new Sound()
      active.ctx.resume().catch(()=>{})
      const media=await navigator.mediaDevices.getUserMedia({audio:microphone})
      if (closed || sound!==active) return media.getTracks().forEach(t=>t.stop())
      mic=active.stream=media
      for(const track of media.getTracks()) track.onended=()=>{if(sound===active) fail()}
      await active.capture(receipt,()=>{},v=>{ $('level').value=v },()=>{if(sound===active) fail()})
      if (closed || sound!==active) return
      button.hidden=true
      $('pause').hidden=$('level').hidden=false
      $('speed').hidden=$('code').hidden=voice
      $('pause').textContent='暂停'
      running=true
      flow.last=flow.backoff=now()
      if (voice) flow.cursor=flow.base
      render()
    } catch { if (!closed && (!active || active===sound)) fail() }
  }
  button.onclick=start
  $('pause').onclick=()=>running?pause():start()
  return {
    preview() { if (running) {pause();return start} },
    close() {closed=true;stop();button.disabled=false}
  }
}

export function cooperativeReceiver(receiver,update,link=links.cooperative) {
  const voice=link.medium==='sound'
  const feedback=new Feedback(link)
  const speaker=new Sound()
  speaker.ctx.resume().catch(()=>{})
  let timer, closed=false, playing=false, verified=false, remaining=0, lastScan=0, ready=false
  const retry=$('resend')
  $('soundPanel').hidden=false
  $('broadcast').hidden=true
  $('level').hidden=!voice
  $('soundTitle').textContent=voice?'声波协同 · 等待数据音':'扫码协同 · 扬声器反馈'
  $('soundNote').textContent='请开启外放，靠近发送端麦克风。'
  function schedule(ms) {
    clearTimeout(timer)
    if (!closed) timer=setTimeout(report,ms)
  }
  async function report() {
    if (closed || playing || !ready) return
    if (!verified && !voice && now()-lastScan>8500) {
      $('soundNote').textContent='暂未扫到新码，已暂停回执。重新对准后自动恢复。'
      return
    }
    const ack=feedback.snapshot(receiver,verified)
    if (!ack) return
    playing=true
    $('soundNote').textContent=verified?'正在回传校验结果…':
      '回执 #'+ack.report+' · 连续收到 '+ack.base+' 块 · 建议 '+ack.capacity*link.unit+' B'
    try {
      await speaker.play(ack,()=>{
        playing=false
        if (closed) return
        if (ack.done && --remaining<=0) {
          $('soundNote').textContent='已发送完成回执。若对方仍在播放，请重发。'
          retry.hidden=false
          return
        }
        if (verified || !voice) schedule(verified?180:550)
      })
    } catch {
      playing=false
      if (closed) return
      $('soundNote').textContent='回执播放失败，请检查外放。'
      retry.hidden=false
    }
  }
  retry.onclick=()=>{
    retry.hidden=true
    remaining=3
    report()
  }
  return {
    feedback,
    async listen(stream,accept,fail) {
      speaker.stream=stream
      await speaker.capture(text=>accept(text,'audio'),state=>{
        $('soundTitle').textContent=state==='sync'?'正在解码数据音…':'音包损坏，等待重发'
      },v=>{ $('level').value=v },fail)
    },
    ingest(text) {
      const previous=feedback.serial
      const fresh=feedback.ingest(text,receiver,update)
      if (feedback.serial!==previous) {
        const idle=!previous || now()-lastScan>8500
        lastScan=now()
        if (ready && !playing && (voice || idle)) schedule(voice?260:650)
      }
      return fresh
    },
    ready(meta) {
      feedback.restore(receiver,meta)
      ready=true
      lastScan=now()
      schedule(voice?260:650)
    },
    verified() {
      verified=true
      speaker.stopCapture()
      $('level').hidden=true
      remaining=3
      retry.hidden=true
      if (!playing) schedule(voice?260:0)
    },
    close() {
      closed=true
      clearTimeout(timer)
      retry.onclick=null
      retry.hidden=true
      speaker.close()
    }
  }
}
