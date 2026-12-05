// Purpose: Builds a theme's bundle: a zip of every file in themes/<id>/ except gemstone.json, all at the top level.
// Public APIs: buildBundle(theme) → Uint8Array
// Notes: This is what Calomir installs (Settings → Appearance → Themes → Install a theme) and what Rawn's build
//        produces from the same folder. Entries are sorted and dated 1980-01-01 so the same files always give the
//        same bytes; no folders, no extra fields (the equivalent of `zip -X`).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { zipSync } from "fflate";

const EPOCH = new Date(1980, 0, 1);

export function buildBundle(theme) {
  const entries = {};
  for (const name of theme.files) {
    entries[name] = [readFileSync(join(theme.dir, name)), { level: 9, mtime: EPOCH }];
  }
  return zipSync(entries);
}
