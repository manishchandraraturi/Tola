#!/usr/bin/env node
// Cross-platform wrapper for `npm run smoke:local`: it sets the local opt-in
// in Node itself, so the same command works in cmd, PowerShell and bash.
process.env.SMOKE_ALLOW_LOCAL = "1";
await import("./smoke.mjs");
