# qraudioxfer — QR+Audio 混合文件传输

本仓库包含一个基于浏览器的 air-gap 文件传输设计，结合了视觉 QR 序列和声学音频调制，用于在近距离设备间在没有网络的情况下传递文件。

- 原型页面：`qr_file_transfer.html`
- 文档源：`docs/`
- GitHub Pages 发布内容：`pages/`

当前原型已支持分块 CRC32、整文件 SHA-256 校验、缺失区间反馈和经过校验的 `.partial` 断点恢复。内置 WebAudio FSK 音频调制解调器仍属于实验实现，建议先使用很小的文件测试。

更多内容请参考英文版 README：`README.md`。

## 内置示例

发送端可以在“或选择内置示例”中选择 TXT、PDF、初音未来图片、GIF 动图或 WebM 视频，然后点击“使用此示例”。建议先试 121 字节的多语言文本。加载时会核对文件大小和 SHA-256；仍可选择自己的本地文件。

素材预览、下载与署名见 `samples/index.html`，维护说明见 `samples/README.md`。视频目前按完整文件传输，不是实时推流。

## HTTPS

GitHub Pages 使用默认 `github.io` 域名时自动提供 HTTPS，无需自行配置证书。手机请访问 HTTPS 站点；电脑本机可用 `http://localhost:8000`。普通局域网 HTTP 地址通常无法申请摄像头和麦克风权限。
