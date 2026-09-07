# Photo Alive Studio

为照片叠加可预览的氛围动效，并提供效果选择、导出设置和本地作品入口。

## Project contract

- Package: `@eazo/photo-alive-studio`
- Local URL: <http://127.0.0.1:5106>
- Runtime: static HTML/CSS/JavaScript via Vite
- Locale: English (`en-US`)
- E2E: `tests/e2e/project.spec.ts`

## Commands

```bash
pnpm --filter @eazo/photo-alive-studio dev --host 127.0.0.1
pnpm --filter @eazo/photo-alive-studio build
pnpm exec playwright test --project=photo-chromium-mobile
```

Photos remain local to the browser demo; export capability depends on browser media support.

## Project documents

- [Product](./PRODUCT.md) · [Design](./DESIGN.md) · [Content](./CONTENT.md)
- [Architecture](./ARCHITECTURE.md) · [Testing](./TESTING.md) · [Release](./RELEASE.md)
