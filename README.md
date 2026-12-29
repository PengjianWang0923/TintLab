<p align="center"><a href="https://pengjianwang0923.github.io/TintLab/"><img src="docs/tintlab.svg" alt="TintLab Studio" width="300"></a></p>

<h3 align="center">人像肤色校正，打开浏览器就能用</h3>

<p align="center">
  <strong><a href="https://pengjianwang0923.github.io/TintLab/">打开 TintLab 网页版</a></strong>　·　
  <a href="https://github.com/PengjianWang0923/TintLab/releases/latest">下载离线版</a>　·　
  <a href="docs/GUIDE.md">使用指南</a>
</p>

脸有点发绿，脖子又偏黄，整张调暖却破坏了背景的颜色？把照片拖进 TintLab，先看它圈出了哪些皮肤，再拖动对比线看变化。满意就导出，想自己精修也能拿到每一步的参数。

**手机和电脑都能用，免安装、免登录。照片只在你的浏览器里处理。**

## 它能帮你做什么

| 拍摄时遇到的情况 | 可以这样处理 |
| --- | --- |
| 一张人像，看得出肤色不对，却不知道先动哪个滑杆 | **单图优化**自动取样，计算曝光、曲线、可选颜色和亮度范围。试试「自然红润」或「白里透红」。 |
| 同一组照片，肤色忽冷忽暖 | **参考匹配**借用满意那张的肤色，默认尽量保留待调图自己的明暗。 |
| 夕阳很美，脸却太橙。或者阴影里的皮肤发青 | **环境色保护**可以保留一部分现场光。用**局部偏色**检查需要单独修的地方。 |
| 脸和手臂颜色不同，担心漏掉耳朵、误选衣领 | **全身皮肤蒙版**可分开处理脸和身体。放大检查五官，用智能补选、智能擦除和黑白蒙版修边。 |
| 想自己在像素蛋糕或 Photoshop 里精修 | **调色步骤**列出蒙版和滑杆数值。可复制参数、开对照小窗，或导出灰度蒙版与分区 LUT。 |
| 拍完一整组要交片 | **批量处理**共用风格、逐张计算，支持原尺寸成片、参数表和带说明的前后对比图。 |

## 先试一张

1. [打开网页版](https://pengjianwang0923.github.io/TintLab/)，点 **选择照片**。支持 JPEG、PNG、WebP，建议从调好基础光影的 sRGB 照片开始。
2. 拖动 **对比** 分割线。喜欢原来的明暗就打开 **尽量保留原图明暗**，变化太大就降低 **强度**。
3. 点 **蒙版** 看耳朵、脖子、手指和衣服边缘。确认后点 **导出** 保存成片，或在 **调色步骤** 查看配方。

[只借参考肤色](docs/GUIDE.md#参考匹配) · [修补选区](docs/GUIDE.md#检查和修补选区) · [在像素蛋糕里填参数](docs/GUIDE.md#在像素蛋糕里填参数) · [批量导出](docs/GUIDE.md#批量导出)

## 在线用，还是离线用

- **网页版**首次加载约 21 MB 的识别组件。照片、参考图、选区和参数留在设备上。没有账号系统、云端相册或访问分析脚本。刷新前记得导出。
- **离线版**从 [Releases](https://github.com/PengjianWang0923/TintLab/releases/latest) 下载名称以 `TintLab-Studio-` 开头的 ZIP，解压后用 Chrome 或 Edge 打开 HTML。日常修图不需要网络，手动检查更新或下载新版时才会连接 GitHub。

人像和五官由本地 MediaPipe 模型定位，颜色由取样和数学优化计算。侧脸、遮挡、强色光和多人照片建议放大复核。其他软件的蒙版和调色方式有差异，手填数值只能近似复现。

## 许可与开发

摄影师、修图师和工作室可用 TintLab 处理收费客片，成片无需署名。源码公开，软件销售、商业集成和收费网站须另获书面授权。公开衍生软件须在关于页、项目首页和每次发布说明中分别标明「本项目使用了 TintLab」并附 https://github.com/PengjianWang0923/TintLab 。

[许可全文](LICENSE) · [第三方组件](THIRD_PARTY.md) · [颜色原理](docs/COLOR.md) · [更新记录](CHANGELOG.md) · [构建与发布](docs/RELEASE.md) · [测试](docs/TESTING.md)
