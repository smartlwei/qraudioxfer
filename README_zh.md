# qraudioxfer — QR+Audio 混合文件传输

本仓库包含一个基于浏览器的 air-gap 文件传输设计，结合了视觉 QR 序列和声学音频调制，用于在近距离设备间在没有网络的情况下传递文件。

- 原型页面：`qr_file_transfer.html`
- 文档源：`docs/`
- GitHub Pages 发布内容：`pages/`

当前原型已支持分块 CRC32、整文件 SHA-256 校验、缺失区间反馈和经过校验的 `.partial` 断点恢复。内置 WebAudio FSK 音频调制解调器仍属于实验实现，建议先使用很小的文件测试。

更多内容请参考英文版 README：`README.md`。
