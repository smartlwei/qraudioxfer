export class Metrics {
  recent = []
  received = 0
  initial = 0
  seen = 0
  duplicates = 0
  first = 0
  record(event, count, now) {
    this.start ??= now
    this.count = count
    const {sequence, bytes, fresh} = event
    this.received += bytes
    if (fresh) this.recent.push({now, bytes})
    else this.duplicates++
    if (sequence === null) return
    this.origin ??= sequence
    this.span = sequence - this.origin + 1
    this.seen++
    if (this.span <= count) this.first++
  }
  read(now, size) {
    const seconds = (now - this.start) / 1000
    while (this.recent.length && this.recent[0].now <= now-3000) this.recent.shift()
    const rate = this.recent.reduce((sum, e) => sum + e.bytes, 0) / Math.max(1, Math.min(seconds,3))
    return {
      seconds, rate,
      eta: size === this.initial+this.received ? 0 : seconds && rate && this.received ? seconds * (size-this.initial-this.received)/this.received : null,
      first: this.span >= this.count ? this.first/this.count : null,
      loss: this.span ? 1-this.seen/this.span : null
    }
  }
}
