# Photo Alive Studio

Independent GitHub delivery repository for the Eazo Mini App `photo-alive-studio`. This repository contains exactly one Mini App and its paired reusable Skill.

- App source: [`apps/photo-alive-studio`](./apps/photo-alive-studio/)
- Skill: [`skills/storyboard-photo-motion`](./skills/storyboard-photo-motion/)
- Delivery status: [`HANDOFF-STATUS.md`](./HANDOFF-STATUS.md)
- GitHub: https://github.com/zhongxiaomi06-sudo/photo-alive-studio

## Run

```bash
pnpm install --frozen-lockfile
pnpm dev
```

## Verify

```bash
pnpm verify
pnpm test:e2e
```

The repository state remains governed by the app's `RELEASE.md`; a successful build is not Owner approval or `READY_FOR_EAZO`.
