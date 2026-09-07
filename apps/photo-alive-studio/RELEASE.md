# Photo Alive Studio Release

## 当前阶段

`BUILDING`；不发布。

## Handoff

源码、构建、七文档、E2E/视觉证据、示例资产与权利、导出兼容矩阵、skill `storyboard-photo-motion`、版本与回滚。

## Blockers

- iPhone 17 / iOS 26.6 两轮和 Owner 最终审美。
- Safari MP4/GIF 编码与大照片内存压力。
- 静态领域单元测试、rights ledger/data manifest 和隐私文案复核。
- 导出取消/失败恢复和 Eazo 宿主保存能力验收。

## Rollback

回到上一可验证 SHA；编码失败时保留预览和明确 fallback，不声称文件已保存。
