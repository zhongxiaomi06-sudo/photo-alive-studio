# Photo Alive Studio Architecture

## 模块

- `app.js`：图片选择、舞台、效果 UI 与本地作品库。
- `engine.js`：确定性画布效果。
- `capture.js`、`gif.js`：导出参数、进度与浏览器编码 fallback。
- `i18n.js`：固定 `en-US` 绑定。
- `sound.js`：首次交互背景床与持久静音。

## 状态与存储

当前图片使用 object/data URL；作品库使用 IndexedDB。导出在用户动作后执行，不把二进制上传到服务器。

## Resilience

用户取消文件、图片解码失败、编码器缺失、存储受限或音频被拒绝时保持舞台可用并给出清楚提示。

## 性能

画布按设备像素比上限渲染；减少动态效果生成静止代表帧；长导出需进度与取消策略。
