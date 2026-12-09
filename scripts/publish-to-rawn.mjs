#!/usr/bin/env node
// Purpose: Copies each theme whose version is newer than Rawn's into a Rawn checkout
//          (themes/<id>/ → packages/themes/<id>/). Nothing else in Rawn is touched.
// Usage: npm run check && node scripts/publish-to-rawn.mjs ../Rawn
//        node scripts/publish-to-rawn.mjs ../Rawn --pending   (only list the themes it would publish: `pending=<ids>`)
// Notes: The folder is copied as is: Rawn's build zips everything but gemstone.json, and reads the version, title,
//        description and `requires` (the oldest Calomir the theme works with) from gemstone.json for its index.
//        Only a raised version is published, so ordinary commits never change what admins install. A version lower
//        than Rawn's fails the run (someone went backwards). Rawn's `calomir` theme is synced from Calomir itself and
//        is never touched here. With GITHUB_OUTPUT set (in CI), writes `published=<ids>` for the commit message.
import { appendFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { compareVersions, listThemes } from "./themes.mjs";

const root = resolve(import.meta.dirname, "..");
const rawn = resolve(process.argv[2] ?? "../Rawn");
const pendingOnly = process.argv.includes("--pending");
const pending = [];
if (!existsSync(join(rawn, "repository.json"))) {
  console.error(`${rawn} isn't a Rawn checkout (no repository.json).`);
  process.exit(1);
}
const published = [];
let failed = false;
for (const theme of listThemes(root)) {
  if (theme.problems.length > 0) {
    console.error(`${theme.id}: ${theme.problems.join(" ")} Run \`npm run check\`.`);
    failed = true;
    continue;
  }
  const { version } = theme.gemstone;
  const target = join(rawn, "packages", "themes", theme.id);
  const current = existsSync(join(target, "gemstone.json"))
    ? JSON.parse(readFileSync(join(target, "gemstone.json"), "utf8")).version
    : null;
  const order = current === null ? 1 : compareVersions(version, current);
  if (order === 0) {
    console.log(`${theme.id}: ${version} is already in Rawn.`);
    continue;
  }
  if (order < 0) {
    console.error(`${theme.id}: ${version} is older than Rawn's ${current}. Raise the version instead.`);
    failed = true;
    continue;
  }
  if (pendingOnly) {
    pending.push(theme.id);
    continue;
  }
  rmSync(target, { recursive: true, force: true });
  mkdirSync(target, { recursive: true });
  for (const name of [...theme.files, "gemstone.json"]) cpSync(join(theme.dir, name), join(target, name));
  published.push(`${theme.id} ${version}`);
  console.log(`${theme.id}: ${current ?? "(new)"} → ${version}`);
}
if (pendingOnly) {
  console.log(`Pending: ${pending.join(" ") || "(none)"}`);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `pending=${pending.join(" ")}\n`);
  process.exit(failed ? 1 : 0);
}
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `published=${published.join(", ")}\n`);
process.exit(failed ? 1 : 0);
