# 🎄 Merry Christmas，傻瓜陈锦鱼

一个基于 **React + Three.js (R3F) + MediaPipe** 的交互式 3D 圣诞树礼物页面，改编自 [moleculemmeng020425/christmas-tree](https://github.com/moleculemmeng020425/christmas-tree)。

**在线访问：** <https://cao-fushi.github.io/christmas-tree-gift/>

![preview](public/preview.png)

## ✨ 页面特点

- 首次打开先出现一个圣诞氛围的「点击此处打开」开场画面；点击后显示点亮进度条，等待 3D 场景和粒子真正渲染完成再进入
- 进入后默认展示散开的星光圣诞树
- 保留 18,000（手机 12,000）粒子树身、双股螺旋香槟金灯带、金属圣诞球和 Bloom 光晕；夜空使用深绿到午夜蓝的渐变与柔和星芒
- 新增缓慢流动的极光天空、前景飘雪，以及带金色光环、雪坡和礼盒的雪地底座
- 树身上悬挂 6 张 4:5 拍立得照片（已放入 6 张真实照片，并裁掉底部相机水印/白边），聚成树后会自然立起并朝向树外侧；替换 `public/photos/1.jpg` 到 `6.jpg` 即可更新
- 背景音乐使用《Jingle Bells》（公有领域）旋律的原创音乐盒编曲，点击开场按钮时开始播放，底部按钮可随时开关
- 手机端关闭随滚动的画布尺寸监听、移动端抗锯齿和毛玻璃，并降低移动端像素比，修复 WebGL 画布闪烁
- 手机端使用稳定轻量渲染路径（不启用 Bloom/Vignette 后处理，改用轻量发光粒子保留灯带光晕）；照片按张独立异步加载并自动重试，单张失败只保留空相框、不影响其余照片；HDR 环境与场景就绪解耦，加载失败只跳过环境，不会卡死进度条
- 手机端 3D 照片使用 640×800 轻量纹理和无光照材质；照片同时内嵌进懒加载的 JS 数据模块，手机端树上的照片与灯箱不再依赖图片 URL 请求，避免个别浏览器图片加载失败导致空白
- 点击树上的任意照片可以放大查看，弹层使用金色边框、深绿绒面与冬青红果的圣诞相框；支持左右按钮、键盘方向键和手机左右滑动切换照片
- 手机端自动降低粒子数量、彩灯数量和渲染像素比，尽量保证手机流畅
- 手势识别改为点击「开启手势」后才请求摄像头；摄像头被拒绝或加载失败不影响触摸/鼠标操作
- 手势识别模块按需加载，首屏不会下载 MediaPipe 代码包
- Three.js、MediaPipe wasm/模型、HDR 环境贴图全部放在项目内，不依赖 `cdn.jsdelivr.net`
- 使用相对路径构建，可直接部署到 GitHub Pages 的子路径
- 开场点击界面只显示 `Merry Christmas`；进入后主标题为 `Merry Christmas`，副标题为「傻瓜陈锦鱼」

## 🚀 本地运行

需要 Node.js 18+（建议 20 或 22）和 pnpm：

```bash
pnpm install
pnpm run dev
```

构建生产版本：

```bash
pnpm run build
pnpm run preview
```

## 🖼️ 替换成自己的照片

1. 准备 4:5 竖版照片（建议 900 × 1125 或更高），单张不超过 500 KB。
2. 按顺序覆盖 `public/photos/1.jpg`、`2.jpg`……`6.jpg`。
3. 运行 `python scripts/generate-photo-data.py`（需要 Python 和 Pillow），脚本会生成 640 × 800 的 `public/photos/mobile/1.jpg` 到 `6.jpg`，并重写手机端内嵌照片数据 `src/photoData.ts`。
4. 如果以后要增减照片数量，同步修改 `src/App.tsx` 中的：
   - `TOTAL_NUMBERED_PHOTOS`
   - `CONFIG.counts.ornaments`

照片会被打包进网站，任何拿到链接的人都能访问；公开部署前请确认照片可以公开。

## 🎵 背景音乐

- 音乐文件为 `public/audio/christmas.mp3`，由本项目用合成器生成，旋律为公有领域的《Jingle Bells》。
- 浏览器限制自动播放，因此会在第一次点击开场按钮时开始；如果未自动播放，可点击底部的「开启音乐」。
- 如需更换音乐，替换 `public/audio/christmas.mp3` 即可（建议使用可商用的版权音乐）。

## 🎮 交互

- 电脑：鼠标拖拽旋转，滚轮缩放；默认是散开状态，点击「聚成圣诞树 / 散开成星云」切换形态
- 手机：单指拖动旋转，双指缩放；底部按钮切换形态
- 点击树上的照片可打开圣诞相框查看大图；点击左右箭头、按键盘 `←` / `→` 或在手机上左右滑动可切换照片；点击空白处、右上角关闭按钮或按 `Esc` 关闭
- 进入主画面后，标题、统计和操作按钮会依次淡入
- 手势（可选）：点击「开启手势」并允许摄像头后，张开手掌散开、握拳聚成树；手机上同样可以使用，但需要浏览器支持摄像头并授权

## ☁️ 部署

推送到 `main` 分支后，`.github/workflows/deploy.yml` 会自动安装依赖、构建并部署到 GitHub Pages。

如果仓库的 Pages 尚未启用，在仓库的 **Settings → Pages → Build and deployment → Source** 中选择 **GitHub Actions**，然后重新运行工作流。

## 🛠️ 技术栈

- React 18、Vite、TypeScript
- Three.js、React Three Fiber、@react-three/drei、@react-three/postprocessing
- MediaPipe Tasks Vision（Gesture Recognizer）
- 本地 HDR 环境贴图

## 📄 来源与许可

原始项目：[moleculemmeng020425/christmas-tree](https://github.com/moleculemmeng020425/christmas-tree)

原项目以 MIT License 发布；本仓库在此基础上增加了移动端降级、本地资源打包、拍照表情排版、标题与部署配置。原始版权归原作者所有，详见 [LICENSE](LICENSE)。
