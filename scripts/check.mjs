#!/usr/bin/env node
// Purpose: Checks every theme the way Calomir checks one on install, so nothing reaches Rawn that Calomir would refuse.
// Usage: npm run check            (all themes)    npm run check -- true-dark    (one)
// Notes: Mirrors Calomir's ThemeCatalog.check and AppearanceService bundle install, with Calomir's own contract and
//        hidden base copied into scripts/calomir/ (npm run sync:calomir): the folder and gemstone.json rules, the
//        bundle reader (size, images, SVG safety), every required token with the right type and nothing else
//        (only the backdrop and icon tokens may be left out), and WCAG AA contrast in every mode, including against
//        the backdrop gradient, on glass cards and on Calomir's layered backgrounds (layered-contrast.js). One check goes beyond Calomir's: text on selected items (selection-contrast.mjs),
//        which Calomir's contract doesn't cover yet. Exits 1 if any theme fails.
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { ThemeEngine } from "@diademwom/theme-engine";
import { readThemeBundle } from "@diademwom/theme-engine/bundle";
import { buildBundle } from "./bundle.mjs";
import { BASE_THEME, baseTheme, OPTIONAL_TOKENS } from "./calomir/base-theme.js";
import { glassContrastProblems } from "./calomir/card-glass.js";
import { layeredContrastProblems } from "./calomir/layered-contrast.js";
import { themeContract } from "./calomir/theme-contract.js";
import { SELECTION_MINIMUM, selectionContrast } from "./selection-contrast.mjs";
import { listThemes } from "./themes.mjs";

const root = resolve(import.meta.dirname, "..");
const source = JSON.parse(readFileSync(join(root, "scripts", "calomir", "source.json"), "utf8"));

/** Calomir's engine, set up as ThemeCatalog.create does (the built-in theme over the hidden base). */
async function calomirEngine() {
  const engine = new ThemeEngine({
    contract: themeContract,
    defaultTheme: "calomir",
    contrast: "reject",
    imageUrl: (name) => `/api/themes/images/${name}`,
  });
  const builtin = JSON.parse(readFileSync(join(root, "scripts", "calomir", "calomir.theme.json"), "utf8"));
  const base = await engine.load(BASE_THEME, baseTheme(builtin), { protected: true });
  const calomir = base.ok ? await engine.load("calomir", builtin, { protected: true, extends: BASE_THEME }) : base;
  if (!calomir.ok) {
    throw new Error(`Calomir's own theme doesn't load here; re-run npm run sync:calomir. ${calomir.errors.map((e) => e.message).join("; ")}`);
  }
  return engine;
}

function describe(diagnostic) {
  const where = diagnostic.tokenPath ?? diagnostic.pointer;
  return where === undefined ? diagnostic.message : `${where}: ${diagnostic.message}`;
}

function modesOf(document) {
  const contexts = document?.modifiers?.mode?.contexts;
  return contexts && typeof contexts === "object" ? Object.keys(contexts).join(", ") : "one look";
}

/** Runs Calomir's install checks on one theme and returns its problems (empty when it would install). */
async function checkTheme(engine, theme) {
  if (theme.problems.length > 0) return { problems: theme.problems, warnings: [] };
  const bytes = buildBundle(theme);
  const bundle = readThemeBundle(bytes, { file: `${theme.id}.zip` });
  if (!bundle.ok) return { problems: bundle.errors.map(describe), warnings: [] };
  let document;
  try {
    document = JSON.parse(bundle.theme);
  } catch {
    return { problems: ["theme.json isn't valid JSON."], warnings: [] };
  }
  // On its own, the theme may only lack the optional tokens; the base fills those in (as in Calomir).
  const options = { file: `${theme.id}.json`, images: bundle.images };
  const own = await engine.validate(theme.id, document, options);
  const blocking = own.ok
    ? []
    : own.errors.filter((e) => !(e.code === "missing-token" && e.tokenPath !== undefined && OPTIONAL_TOKENS.has(e.tokenPath)));
  if (blocking.length > 0) return { problems: blocking.map(describe), warnings: own.warnings.map(describe) };
  const result = await engine.validate(theme.id, document, { ...options, extends: BASE_THEME });
  if (!result.ok) return { problems: result.errors.map(describe), warnings: result.warnings.map(describe) };
  // Glass cards: text must stay readable on the translucent card over the backdrop (as Calomir's catalog checks).
  const glass = glassContrastProblems(result.theme);
  if (glass.length > 0) return { problems: glass.map(describe), warnings: result.warnings.map(describe) };
  // Text on Calomir's soft and layered backgrounds (selected items, notes, hovers, danger buttons): Calomir refuses a
  // new install that fails it, and only warns for one installed before it had this check.
  const layered = layeredContrastProblems(result.theme);
  if (layered.length > 0) return { problems: layered.map(describe), warnings: result.warnings.map(describe) };
  // Stricter than Calomir: selected items must be readable too (see selection-contrast.mjs).
  const unreadable = selectionContrast(result.theme)
    .filter((r) => r.ratio < SELECTION_MINIMUM)
    .map((r) => `selected items (nav, tabs, pills): color.text-primary on color.accent-soft over ${r.under} is ${r.ratio.toFixed(2)}:1 in ${r.variant}; needs ${SELECTION_MINIMUM}:1. Calomir uses accent-soft as a background, so make it a translucent tint of the accent.`);
  if (unreadable.length > 0) return { problems: unreadable, warnings: result.warnings.map(describe) };
  return { problems: [], warnings: result.warnings.map(describe), modes: modesOf(document), size: bytes.length };
}

const only = process.argv.slice(2);
const themes = listThemes(root).filter((theme) => only.length === 0 || only.includes(theme.id));
if (themes.length === 0) {
  console.error(only.length ? `No theme named ${only.join(", ")} under themes/.` : "No themes under themes/.");
  process.exit(1);
}
console.log(`Checking with Calomir ${source.calomir}'s theme checks (theme-engine ${source.themeEngine}).`);
const engine = await calomirEngine();
let failed = 0;
for (const theme of themes) {
  const { problems, warnings, modes, size } = await checkTheme(engine, theme);
  const label = `${theme.id}${theme.gemstone?.version ? ` ${theme.gemstone.version}` : ""}`;
  if (problems.length > 0) {
    failed++;
    console.error(`✗ ${label}`);
    for (const problem of problems) console.error(`    ${problem}`);
  } else {
    console.log(`✓ ${label} (${modes}; bundle ${size} bytes)`);
  }
  for (const warning of warnings) console.warn(`    warning: ${warning}`);
}
if (failed > 0) {
  console.error(`${failed} of ${themes.length} theme(s) failed (Calomir's install checks, or the selected-items check).`);
  process.exit(1);
}
