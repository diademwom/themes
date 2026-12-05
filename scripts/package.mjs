#!/usr/bin/env node
// Purpose: Writes each theme's bundle to dist/<id>-<version>.zip, ready to install by hand in Calomir
//          (Settings → Appearance → Themes → Install a theme) before it's published.
// Usage: npm run package            (all themes)    npm run package -- true-dark    (one)
// Notes: Run `npm run check` first; this only packages. The bytes are the same Rawn's build makes from the folder.
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { buildBundle } from "./bundle.mjs";
import { listThemes } from "./themes.mjs";

const root = resolve(import.meta.dirname, "..");
const only = process.argv.slice(2);
mkdirSync(join(root, "dist"), { recursive: true });
let failed = false;
for (const theme of listThemes(root).filter((t) => only.length === 0 || only.includes(t.id))) {
  if (theme.problems.length > 0) {
    console.error(`${theme.id}: ${theme.problems.join(" ")}`);
    failed = true;
    continue;
  }
  const file = join("dist", `${theme.id}-${theme.gemstone.version}.zip`);
  writeFileSync(join(root, file), buildBundle(theme));
  console.log(`${theme.id}: ${file}`);
}
process.exit(failed ? 1 : 0);
