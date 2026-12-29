# 测试与发布核对

## 网页版

在根目录执行 `node build.cjs --web` 和 `node tests/site.cjs`。自动检查网页入口大小、脚本语法、网络策略、版本信息和五个组件的校验值。程序会逐一核对网页和离线版的识别组件。

另备 Chromium 和 playwright-core 后，运行 `node tests/site-ui.cjs`。测试会启动本机回环服务器，模拟组件损坏和重试，检查版本更新、手机布局和缺少 WebGL 时的手动选区。可加两张已获授权的本地样片，运行 `node tests/site-ui.cjs source.jpg reference.jpg`。测试只放行本机静态文件的 GET 请求，检查导入、导出 PNG 和断网后的参考匹配。

## 基础测试

使用 Node.js 22 或 24。在项目根目录执行以下命令。不要求网络连接，也不含照片。

```sh
node build.cjs
node tools/test.cjs
node tools/package.cjs
```

测试覆盖色彩数学、参考图亮度、环境色、眼白与口周、对比图文案、全身皮肤、笔刷、边缘、局部偏色、输入文件头、计算任务和更新校验。构建程序会核对各个运行时文件与 lock.json 是否一致。

带仓库地址的构建可在本地验证更新通道。测试只读取本地构建目录，不会联网或发布任何文件。将 OWNER/REPO 换成正式仓库名。

```sh
node build.cjs --repo=OWNER/REPO
node tools/test.cjs
node tools/package.cjs
```

## 浏览器回归

需另备兼容的 Chromium 和 playwright-core。可用 CHROME_BIN 指定浏览器路径。在已构建的项目中运行 `node tests/update-ui.cjs`。支持带仓库地址的正式构建和未绑定的本地构建。该测试拦截所有外部请求，以本地数据模拟版本服务器，覆盖启动时不联网、发布地址、断网、校验失败、下载文件和手机布局。

其他实拍测试使用你有权在本机处理的照片。不要把测试照片或生成的预览放进仓库。可选的 CIEDE2000 验证数据来自罗切斯特大学，来源见[颜色原理](COLOR.md)。

    node tests/math.cjs ciede2000testdata.txt
    node tests/browser.cjs source.jpg reference.jpg
    node tests/batch.cjs source.jpg reference.jpg
    node tests/coverage.cjs face-and-body.jpg
    node tests/workspace.cjs portrait.jpg
    node tests/brush-flow.cjs portrait.jpg 0.21 0.687 0.471 0.67

edge-brush.cjs 检查空白选区起笔、边界、手动模式和笔迹回滚。使用本地测试照片运行 node tests/edge-flow.cjs portrait.jpg 0.35 0.5 0.83 0.5，可检查触屏编辑、边缘检查和双指缩放。四个坐标需换成自己照片中的两个点，前一对在选中的皮肤上，后一对在附近背景上。横纵坐标都用相对值，范围 0 到 1。

smart-brush.cjs 用合成的选区和颜色检查从未选中过的皮肤、同色衣袖、遮挡、画笔范围、撤销与重做。brush-flow.cjs 的四个数字需换成实拍照片上一对取样点的位置。前两个数是已选中皮肤的横纵坐标，后两个是附近没有选中的非皮肤位置，均为从左上角量起的画面比例。脚本在离线模式下实际拖动画笔，验证智能补选与普通笔的差异、撤销和重做，并检查下载的全身选区。

coverage.cjs 需要一张脸部和身体皮肤均清晰可见的照片。它会在浏览器关闭联网的状态下检查完整选区、面部和身体能否相加还原、手机端控件、绿通道过滤和两种蒙版下载。图片长边不超过 1800 时也会逐像素核对黑白选区与导出的灰度图。

最后一项用一张单人、闭嘴、五官清晰的本地彩色人像，检查九种窗口宽度、部位切换、开关联动、手动补选和切换调色模式。

还可在同一张人像上检查不同取景和左右翻转。准备一张本地 PNG，将参数改成照片中确定的取样区域。每一组依次填类别、左上角横坐标、纵坐标、宽、高，单位为像素。skin 要完全落在露出的皮肤内，other 要远离皮肤，例如墙面。程序检查 8 种模拟取景和各自的镜像，输出每个取样区的平均蒙版强度。默认检查皮肤区至少达到 75%，背景区不超过 10%。这些数字只用于检查指定区域，不代表全图识别准确率。

    node tests/framing.cjs portrait.png skin,100,360,12,16 other,20,20,15,15

如需检查同一张完整构图在四种尺寸和左右镜像下的表现，在文件名后加 --resize。可使用 JPEG、PNG 或 WebP。坐标仍按原始尺寸提供。

    node tests/framing.cjs portrait.jpg --resize skin,100,360,12,16 other,20,20,15,15
