#!/usr/bin/env node
// Purpose: Copies themes' gallery screenshots (dist/previews/<id>/<version>/, from scripts/screenshots.mjs) into a
//          Rawn checkout at previews/themes/<id>/<version>/, replacing that theme's older screenshots.
// Usage: node scripts/previews-to-rawn.mjs ../Rawn perplexed true-dark     (some themes; "calomir" is the built-in one)
//        node scripts/previews-to-rawn.mjs ../Rawn --all                   (every theme with screenshots, built-in included)
// Notes: Only a theme whose screenshots of its current version are in dist/ (shots.json written) is copied, so a
//        failed screenshot run never leaves a half set in Rawn. previews/ isn't a gemstone: Rawn's build leaves it
//        out of the signed index, and scripts/gallery.mjs there puts it on the site. With GITHUB_OUTPUT set (in CI),
//        writes `previews=<ids>` for the commit message.
import { appendFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { listThemes } from "./themes.mjs";

const root = resolve(import.meta.dirname, "..");
const [rawnArg, ...rest] = process.argv.slice(2);
const rawn = resolve(rawnArg ?? "../Rawn");
if (!existsSync(join(rawn, "repository.json"))) {
  console.error(`${rawn} isn't a Rawn checkout (no repository.json).`);
  process.exit(1);
}
const all = rest.includes("--all");
const copied = [];
// Calomir's built-in theme isn't in this repository: its screenshots go under the pinned Calomir's version.
const builtin = { id: "calomir", gemstone: { version: JSON.parse(readFileSync(join(root, "screenshots.json"), "utf8")).calomir } };
for (const theme of [builtin, ...listThemes(root)].filter((candidate) => all || rest.includes(candidate.id))) {
  const { version } = theme.gemstone;
  const source = join(root, "dist", "previews", theme.id, version);
  if (!existsSync(join(source, "shots.json"))) {
    console.warn(`${theme.id}: no screenshots of ${version} in dist/previews; Rawn's stay as they are.`);
    continue;
  }
  const target = join(rawn, "previews", "themes", theme.id);
  rmSync(target, { recursive: true, force: true });
  mkdirSync(target, { recursive: true });
  cpSync(source, join(target, version), { recursive: true });
  copied.push(`${theme.id} ${version}`);
  console.log(`${theme.id}: screenshots of ${version} copied.`);
}
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `previews=${copied.join(", ")}\n`);
