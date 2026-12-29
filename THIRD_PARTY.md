# 第三方材料

TintLab 的自定义许可仅覆盖项目原创内容。以下组件按原许可提供，相关权利归原作者或各自权利人。

| 材料 | 用途及版本 | 文件 | 许可 |
| --- | --- | --- | --- |
| [MediaPipe Tasks Vision](https://www.npmjs.com/package/@mediapipe/tasks-vision/v/0.10.22-rc.20250304) · Google / MediaPipe Authors | 0.10.22-rc.20250304，浏览器运行时 | runtime/vision.bin、loader.bin、wasm.bin | [Apache 2.0](src/Apache-2.0.txt) |
| [Selfie Multiclass](https://huggingface.co/litert-community/MediaPipe-ImageSegmenter-Selfie-Multiclass) · Google | 256 × 256，FP32，分割模型 | runtime/skin.001.bin 至 skin.005.bin，构建时自动合并为 skin.bin | [Apache 2.0](src/Apache-2.0.txt) |
| [Face Landmarker](https://huggingface.co/litert-community/MediaPipe-FaceLandmarker) · Google | FP16 v1，五官定位 | runtime/face.bin | [Apache 2.0](src/Apache-2.0.txt) |
| [Lucide](https://lucide.dev/) · Lucide Contributors、Cole Bemis | 0.468.0，选用的图标整理为 SVG symbols | vendor/icons.svg | [ISC / MIT](vendor/Lucide-LICENSE.txt) |

运行时与模型采用 gzip 封装，原始程序和权重未作修改。压缩文件大小和 SHA-256 记录在 `runtime/lock.json` 中。浏览器直接使用这些文件内置的内容，无需运行时访问第三方服务器。许可正文也在网页「指南 → 版本与第三方许可」中提供。

测试用浏览器与 Playwright 不随成品或源码分发。本仓库不含用户照片。
