import {captureModule} from './capture.js'
import {modulate,Demodulator} from './modem.js?v=9'

export class Sound {
  constructor() {
    const Context = window.AudioContext || window.webkitAudioContext
    if (!Context) throw Error('当前浏览器不支持网页音频。')
    this.ctx = new Context()
  }
  async play(frame,done) {
    const ctx = this.ctx
    await ctx.resume()
    if (this.closed) return
    const pcm = modulate(frame,ctx.sampleRate)
    const buffer = ctx.createBuffer(1,pcm.length,ctx.sampleRate)
    buffer.copyToChannel(pcm,0)
    const source = ctx.createBufferSource()
    this.source = source
    source.buffer = buffer
    source.connect(ctx.destination)
    this.speaking=true
    source.onended = () => {
      this.speaking=false
      source.disconnect()
      if (!this.closed) done()
    }
    source.start()
  }
  async capture(onFrame,onState,level,fail) {
    const ctx = this.ctx
    await ctx.resume()
    if (this.closed) return
    if (!ctx.audioWorklet) throw Error('请在 HTTPS 页面使用支持 AudioWorklet 的浏览器。')
    const url = URL.createObjectURL(new Blob([captureModule],{type:'text/javascript'}))
    try { await ctx.audioWorklet.addModule(url) }
    finally { URL.revokeObjectURL(url) }
    if (this.closed) return
    const decoder = new Demodulator(ctx.sampleRate,onFrame,onState)
    const input = new AudioWorkletNode(ctx,'capture')
    this.input = input
    input.onprocessorerror = () => fail('音频采集已中断，请重试。')
    input.port.onmessage = ({data}) => {
      if (this.closed || this.speaking) return
      let peak = 0
      for (const v of data) peak = Math.max(peak,Math.abs(v))
      level(Math.min(1,Math.sqrt(peak)*1.8))
      decoder.push(data)
    }
    this.mic = ctx.createMediaStreamSource(this.stream)
    this.mic.connect(input)
    input.connect(ctx.destination)
  }
  stopCapture() {
    if (!this.input) return
    this.input.port.onmessage=null
    this.input.port.close()
    this.input.disconnect()
    this.mic?.disconnect()
    this.input=null
  }
  close() {
    if (this.closed) return
    this.closed = true
    if (this.source) {
      this.source.onended = null
      this.source.stop()
      this.source.disconnect()
    }
    this.stopCapture()
    this.ctx.close().catch(()=>{})
  }
}
