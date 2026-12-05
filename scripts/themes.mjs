// Purpose: Finds the themes in this repository and checks each folder's layout and gemstone.json.
// Public APIs: listThemes(root) → [{ id, dir, gemstone, files, problems }], compareVersions(a, b) → -1 | 0 | 1,
//              RESERVED_IDS.
// Notes: A theme is themes/<id>/ with theme.json and gemstone.json. Everything in the folder except gemstone.json is
//        what goes into the bundle (Rawn's build zips it the same way), so only bundle files are allowed beside them.
//        The rules mirror Rawn's build (repo-client) and Calomir's theme name and bundle rules, so a mistake shows
//        here instead of in Rawn's CI or on install.
import { existsSync, lstatSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** Calomir's theme name rule (src/themes/theme-catalog.ts THEME_NAME), which also fits Rawn's entry id rule. */
const ID = /^[a-z0-9][a-z0-9_-]{0,63}$/;
/** Semantic version as Rawn accepts it: 1.2.3 or 1.2.3-beta.1, no leading zeros, no build metadata. */
const VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(-[0-9A-Za-z-]+(\.[0-9A-Za-z-]+)*)?$/;
/** Files a Calomir theme bundle may hold (docs/themes.md, "Theme bundles"). */
const BUNDLE_FILE = /^(theme\.json|(backdrop|backdrop-dark|backdrop-light)\.(svg|png|jpg|webp)|(icon|icon-dark|icon-light)\.(svg|png|webp))$/;
const GEMSTONE_KEYS = new Set(["version", "title", "description", "requires"]);

/**
 * Ids that can't be used: Calomir's hidden base theme. (`calomir` itself is hosted here, as the published copy of
 * Calomir's default theme; Calomir instances keep their built-in one, which can't be replaced.)
 */
export const RESERVED_IDS = new Set(["calomir-base"]);

function checkGemstone(gemstone) {
  const problems = [];
  if (typeof gemstone !== "object" || gemstone === null || Array.isArray(gemstone)) {
    return ["gemstone.json must be an object."];
  }
  for (const key of Object.keys(gemstone)) {
    if (!GEMSTONE_KEYS.has(key)) problems.push(`gemstone.json: unknown field "${key}".`);
  }
  if (typeof gemstone.version !== "string" || !VERSION.test(gemstone.version)) {
    problems.push("gemstone.json: version must be a semantic version such as 1.0.0.");
  }
  if (typeof gemstone.title !== "string" || gemstone.title.trim() === "" || gemstone.title.length > 128) {
    problems.push("gemstone.json: title must be 1 to 128 characters.");
  }
  if (gemstone.description !== undefined && (typeof gemstone.description !== "string" || gemstone.description.length > 1000)) {
    problems.push("gemstone.json: description must be at most 1000 characters.");
  }
  const requires = gemstone.requires;
  if (typeof requires !== "object" || requires === null || typeof requires.calomir !== "string" || !VERSION.test(requires.calomir)) {
    problems.push('gemstone.json: requires must give the oldest Calomir the theme works with, e.g. { "calomir": "1.1.0-alpha.2" }.');
  }
  return problems;
}

export function listThemes(root) {
  const base = join(root, "themes");
  if (!existsSync(base)) return [];
  return readdirSync(base, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
    .map((entry) => {
      const id = entry.name;
      const dir = join(base, id);
      const problems = [];
      if (!ID.test(id)) problems.push(`"${id}" isn't a valid theme id: 1 to 64 of a-z 0-9 - _, starting with a letter or digit.`);
      if (RESERVED_IDS.has(id)) problems.push(`"${id}" is reserved by Calomir; pick another id.`);
      const files = [];
      for (const name of readdirSync(dir).sort()) {
        const stat = lstatSync(join(dir, name));
        if (name === "gemstone.json") continue;
        if (stat.isSymbolicLink() || !stat.isFile()) problems.push(`${name}: only plain files are allowed (no folders or links).`);
        else if (!BUNDLE_FILE.test(name)) problems.push(`${name}: not a file a theme bundle may hold (theme.json, backdrop*, icon*).`);
        else files.push(name);
      }
      if (!files.includes("theme.json")) problems.push("theme.json is missing.");
      let gemstone = null;
      if (!existsSync(join(dir, "gemstone.json"))) {
        problems.push("gemstone.json is missing (version, title, description, requires).");
      } else {
        try {
          gemstone = JSON.parse(readFileSync(join(dir, "gemstone.json"), "utf8"));
          problems.push(...checkGemstone(gemstone));
        } catch {
          problems.push("gemstone.json isn't valid JSON.");
        }
      }
      return { id, dir, gemstone, files, problems };
    })
    .sort((a, b) => a.id.localeCompare(b.id));
}

/** Compares two semantic versions (pre-releases sort before their release, as in semver). */
export function compareVersions(a, b) {
  const [coreA, preA] = a.split("-", 2);
  const [coreB, preB] = b.split("-", 2);
  const pa = coreA.split(".").map(Number);
  const pb = coreB.split(".").map(Number);
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] < pb[i] ? -1 : 1;
  }
  if (preA === preB) return 0;
  if (preA === undefined) return 1;
  if (preB === undefined) return -1;
  const xa = preA.split(".");
  const xb = preB.split(".");
  for (let i = 0; i < Math.max(xa.length, xb.length); i++) {
    if (xa[i] === undefined) return -1;
    if (xb[i] === undefined) return 1;
    const na = /^\d+$/.test(xa[i]);
    const nb = /^\d+$/.test(xb[i]);
    if (na && nb && Number(xa[i]) !== Number(xb[i])) return Number(xa[i]) < Number(xb[i]) ? -1 : 1;
    if (na !== nb) return na ? -1 : 1;
    if (xa[i] !== xb[i]) return xa[i] < xb[i] ? -1 : 1;
  }
  return 0;
}
