import {Sound} from './sound.js?v=8'
import {SendWindow,Feedback,UNIT} from './window.js?v=8'
import {draw} from './transfer.js?v=8'

const $ = id => document.getElementById(id)
const status = message => $('status').textContent=message
const now = () => performance.now()

export function cooperativeSender(data,ceiling) {
  const flow=new SendWindow(data,ceiling,now())
  let mic, sound, timer, closed=false, running=false
  const button=$('broadcast')
  $('soundPanel').hidden=$('play').hidden=button.hidden=false
  $('pause').hidden=$('speed').hidden=$('level').hidden=true
  $('soundTitle').textContent='二维码发送 · 麦克风接收回执'
  $('soundNote').textContent='请让一台接收设备开启协同模式并使用外放。'
  button.textContent='开启麦克风并发送'
  button.disabled=false
  status('等待开始 · 每码上限 '+flow.limit*UNIT+' B')
  function stop() {
    running=false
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
  }
  function render() {
    if (!running || flow.done) return
    const frame=flow.next(now())
    draw($('code'),frame.text,window.qrcode)
    $('soundTitle').textContent='窗口 '+(flow.base+1)+'–'+flow.end+' · 每码容量 '+flow.capacity*UNIT+' B'
    $('soundNote').textContent='当前块 '+(frame.start+1)+'–'+frame.stop+' · 最新回执 #'+flow.report
    status(now()-flow.last>6000?'未收到新回执，已降低容量。请检查接收端外放和本机麦克风。':'正在发送，按接收端回执推进。')
    progress()
    timer=setTimeout(render,Number($('speed').value))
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
    status('麦克风不可用，请检查权限后重试。')
  }
  async function start() {
    if (closed || flow.done || sound) return
    button.disabled=true
    try {
      const active=sound=new Sound()
      active.ctx.resume().catch(()=>{})
      const media=await navigator.mediaDevices.getUserMedia({audio:{
        channelCount:1,echoCancellation:false,noiseSuppression:false,autoGainControl:false
      }})
      if (closed || sound!==active) return media.getTracks().forEach(t=>t.stop())
      mic=active.stream=media
      for(const track of media.getTracks()) track.onended=()=>{if(sound===active) fail()}
      await active.capture(ack=>{
        if (!running || typeof ack!=='object' || !flow.acknowledge(ack,now())) return
        progress()
        if (flow.done) {
          stop()
          $('code').hidden=$('pause').hidden=$('speed').hidden=true
          $('soundTitle').textContent='收到完成回执'
          $('soundNote').textContent='接收端已通过 SHA-256 校验。'
          status('传输完成，可结束发送。')
        }
      },()=>{},v=>{ $('level').value=v },()=>{if(sound===active) fail()})
      if (closed || sound!==active) return
      button.hidden=true
      $('pause').hidden=$('speed').hidden=$('code').hidden=$('level').hidden=false
      $('pause').textContent='暂停'
      running=true
      flow.last=flow.backoff=now()
      render()
    } catch { if (!closed) fail() }
  }
  button.onclick=start
  $('pause').onclick=()=>running?pause():start()
  return {
    preview() { if (running) {pause();return start} },
    close() {closed=true;stop();button.disabled=false}
  }
}

export function cooperativeReceiver(receiver,update) {
  const feedback=new Feedback()
  const speaker=new Sound()
  speaker.ctx.resume().catch(()=>{})
  let timer, closed=false, playing=false, verified=false, remaining=0, lastScan=0
  const retry=$('resend')
  $('soundPanel').hidden=false
  $('broadcast').hidden=$('level').hidden=true
  $('soundTitle').textContent='摄像头接收 · 扬声器反馈'
  $('soundNote').textContent='请开启外放，靠近发送端麦克风。'
  function schedule(ms) {
    clearTimeout(timer)
    if (!closed) timer=setTimeout(report,ms)
  }
  async function report() {
    if (closed || playing) return
    if (!verified && now()-lastScan>8500) {
      $('soundNote').textContent='暂未扫到新码，已暂停回执。重新对准后自动恢复。'
      return
    }
    const ack=feedback.snapshot(receiver,verified)
    if (!ack) return
    playing=true
    $('soundNote').textContent=verified?'正在回传校验结果…':
      '回执 #'+ack.report+' · 连续收到 '+ack.base+' 块 · 建议 '+ack.capacity*UNIT+' B/码'
    try {
      await speaker.play(ack,()=>{
        playing=false
        if (closed) return
        if (ack.done && --remaining<=0) {
          $('soundNote').textContent='已发送完成回执。若对方仍在播放，请重发。'
          retry.hidden=false
          return
        }
        schedule(verified?160:550)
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
    ingest(text) {
      const previous=feedback.serial
      const fresh=feedback.ingest(text,receiver,update)
      if (feedback.serial!==previous) {
        const idle=!previous || now()-lastScan>8500
        lastScan=now()
        if (idle && !playing) schedule(650)
      }
      return fresh
    },
    verified() {
      verified=true
      remaining=3
      retry.hidden=true
      if (!playing) schedule(0)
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
