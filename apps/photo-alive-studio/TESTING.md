# Photo Alive Studio Testing

## 自动化

项目 E2E 覆盖英文入口、Add a photo 与 Enhance。最终需覆盖示例/测试图输入、效果切换、MP4/GIF fallback、Ready、My Works、静音持久化和权限/取消路径。

静态领域函数应补单元测试：效果参数边界、GIF 帧序列、导出状态与 IndexedDB 错误。目前这是已知缺口。

## 视口

Chromium 320×568、390×844、1440×1000；WebKit 390×844；补横屏、减少动态与短屏导出 sheet。

## Mobile run 1 / 2

待执行 iPhone 17 / iOS 26.6 两轮，记录相册权限触发时机、Safari 编码、SHA、asset hash、截图/视频与结果。

## 已知缺口

真机相册/编码、单元测试、权利台账、性能与 Owner 审美签字未完成。

## 2026-09-04 自动化记录

目标范围 lint/build 通过；13 个测试文件共 131 项通过；九应用 Chromium/WebKit 五视口矩阵 45/45 通过，包含 320px 横向溢出修复。390×844 截图：`test-results/visual-nine/photo-alive-studio-390x844.png`。两轮真实 iPhone 与 Owner 签字仍阻塞。
