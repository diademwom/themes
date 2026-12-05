#!/usr/bin/env node
// Purpose: Writes dist/preview/<id>.html: a small mock dashboard in every mode of a theme, side by side, styled
//          with the CSS Calomir would generate for it (backdrop image and gradient included). Open it in a browser
//          to judge how a theme looks; `npm run check` only says whether Calomir would accept it.
// Usage: npm run preview -- little-laser
// Notes: Mirrors how Calomir's styles.css uses the tokens (links in accent; the active nav entry and active pill on an
//        accent-soft background with text-primary). Uses the same engine setup as check.mjs. The theme's images are copied next to the page and the CSS
//        points at them. The mock only uses the theme's tokens, so it's a sketch of Calomir, not Calomir itself.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { ThemeEngine } from "@diademwom/theme-engine";
import { readThemeBundle } from "@diademwom/theme-engine/bundle";
import { buildBundle } from "./bundle.mjs";
import { BASE_THEME, baseTheme } from "./calomir/base-theme.js";
import { themeContract } from "./calomir/theme-contract.js";
import { listThemes } from "./themes.mjs";

const root = resolve(import.meta.dirname, "..");
const id = process.argv[2];
const theme = listThemes(root).find((t) => t.id === id);
if (!theme) {
  console.error(id ? `No theme named ${id} under themes/.` : "Usage: npm run preview -- <theme id>");
  process.exit(1);
}
if (theme.problems.length > 0) {
  console.error(`${id}: ${theme.problems.join(" ")}`);
  process.exit(1);
}

const IMG = "/__theme-image__/";
const engine = new ThemeEngine({ contract: themeContract, defaultTheme: "calomir", contrast: "reject", imageUrl: (name) => `${IMG}${name}` });
const builtin = JSON.parse(readFileSync(join(root, "scripts", "calomir", "calomir.theme.json"), "utf8"));
await engine.load(BASE_THEME, baseTheme(builtin), { protected: true });
const bundle = readThemeBundle(buildBundle(theme), { file: `${id}.zip` });
if (!bundle.ok) {
  console.error(bundle.errors.map((e) => e.message).join("\n"));
  process.exit(1);
}
const document = JSON.parse(bundle.theme);
const result = await engine.validate(id, document, { file: `${id}.json`, images: bundle.images, extends: BASE_THEME });
if (!result.ok) {
  console.error(`${id} doesn't pass Calomir's checks; run npm run check.\n${result.errors.map((e) => e.message).join("\n")}`);
  process.exit(1);
}

const out = join(root, "dist", "preview");
mkdirSync(out, { recursive: true });
// Engine image names are "theme-<id>-<file stem>"; point each at a copy of the file beside the page.
const files = new Map(theme.files.filter((f) => f !== "theme.json").map((f) => [`theme-${id}-${f.replace(/\.[^.]+$/, "")}`, f]));
for (const file of files.values()) copyFileSync(join(theme.dir, file), join(out, `${id}-${file}`));
const css = result.theme.toCss().replace(/url\("?\/__theme-image__\/([^")]+)"?\)/g, (_, name) => `url("${id}-${files.get(name) ?? name}")`);

const contexts = document?.modifiers?.mode?.contexts;
const modes = contexts && typeof contexts === "object" ? Object.keys(contexts) : [""];
const pane = (mode) => `
<section class="page" data-theme="${id}"${mode ? ` data-mode="${mode}"` : ""}>
  <header><b>Calomir</b><nav><a>Home</a><a class="on">Media</a><a>Requests</a></nav><span class="muted">${mode || "one look"}</span></header>
  <main>
    <div class="card"><h2>Now playing</h2><p class="secondary">An album, a track</p><p class="muted">Plex · Living room · 3:12 / 6:21</p>
      <div class="bar"><i></i></div>
      <p><button class="primary">Request</button> <button>Details</button> <a class="link">Open link</a></p></div>
    <div class="card"><h2>Calendar</h2>
      <p class="tabs"><a class="tab">Week</a> <a class="tab active">Month</a> <a class="tab">Agenda</a></p>
      <p><span class="badge ok">Done</span> <span class="badge info">Upcoming</span> <span class="badge warn">Missing</span> <span class="badge bad">Failed</span></p>
      <label class="secondary">Search</label><input value="Focused input" class="focus"><p class="muted">Hint text in the muted colour.</p></div>
  </main>
</section>`;

writeFileSync(join(out, `${id}.html`), `<!doctype html>
<meta charset="utf-8"><title>${theme.gemstone.title} preview</title>
<style>
${css}
body{margin:0;display:grid;grid-template-columns:repeat(${modes.length},1fr);font:15px/1.45 system-ui,sans-serif}
.page{min-height:100vh;background-color:var(--color-background);background-image:var(--backdrop-layers);background-repeat:var(--backdrop-repeat);background-size:var(--backdrop-size);background-position:var(--backdrop-position);color:var(--color-text-primary)}
header{display:flex;gap:24px;align-items:center;padding:12px 20px;background:var(--color-surface-raised);border-bottom:1px solid var(--color-border-subtle)}
nav{display:flex;gap:6px;flex:1}nav a{color:var(--color-text-primary);padding:6px 10px;border-radius:var(--radius-control)}nav a.on{background:var(--color-accent-soft)}
.tabs{display:flex;gap:6px;margin:0 0 10px}.tab{padding:6px 12px;border-radius:999px;border:1px solid var(--color-border-subtle);color:var(--color-text-primary)}.tab.active{background:var(--color-accent-soft);border-color:var(--color-accent)}
main{display:grid;gap:18px;padding:28px;max-width:560px}
.card{background:var(--color-surface);border:1px solid var(--color-border-subtle);border-radius:var(--radius-card);box-shadow:var(--shadow-raised);padding:16px 18px}
h2{margin:0 0 6px;font-size:17px}.secondary{color:var(--color-text-secondary);margin:2px 0}.muted{color:var(--color-text-muted);margin:2px 0}
.bar{height:6px;border-radius:3px;background:var(--color-surface-strong);margin:10px 0}.bar i{display:block;width:50%;height:100%;border-radius:3px;background:var(--color-accent)}
button{font:inherit;border-radius:var(--radius-control);padding:7px 14px;border:1px solid var(--color-border-strong);background:var(--color-surface-strong);color:var(--color-text-primary)}
button.primary{background:var(--color-accent);color:var(--color-on-accent);border-color:transparent;font-weight:600}.link{color:var(--color-accent);margin-left:8px}
.badge{display:inline-block;padding:2px 9px;border-radius:999px;font-size:13px}
.ok{background:var(--color-success-soft);color:var(--color-success)}.info{background:var(--color-info-soft);color:var(--color-info)}
.warn{background:var(--color-warning-soft);color:var(--color-warning)}.bad{background:var(--color-danger-soft);color:var(--color-danger)}
input{display:block;width:100%;box-sizing:border-box;margin:6px 0;font:inherit;padding:7px 10px;border-radius:var(--radius-control);border:1px solid var(--color-border-strong);background:var(--color-surface-strong);color:var(--color-text-primary)}
input.focus{outline:2px solid var(--color-focus);outline-offset:1px}
</style>
${modes.map(pane).join("")}
`);
console.log(`dist/preview/${id}.html`);
