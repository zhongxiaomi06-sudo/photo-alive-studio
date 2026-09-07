---
name: storyboard-photo-motion
description: "Plan restrained motion for one still photo and demonstrate the effect and export choices in the Photo Alive Studio miniapp."
---

# Storyboard Photo Motion

Use this skill when someone wants one photograph to feel alive through subtle movement, depth, or atmosphere. Do not promise forensic restoration or generate claims about unidentified people.

## Workflow

1. Inspect or ask for the photograph's subject, focal point, intended mood, and output format.
2. Propose one dominant motion, one supporting effect, and areas that should stay still. Prefer restraint over moving every region.
3. Translate the storyboard into controls available in `apps/photo-alive-studio`; list effects the app does not support.
4. Run `node scripts/showcase.mjs --json`, start the app, add the user-authorized image, and execute the steps at 390×844.
5. Review preview and export state in the real app. Report format, motion choices, and any fallback.

Never upload or reuse a private photo beyond the user's requested workflow.
