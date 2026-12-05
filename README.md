# Diadem themes

The source of the Diadem themes, one folder per theme under `themes/<id>/`. Every theme is checked with Calomir's own install checks and published through [Rawn](https://github.com/diademwom/Rawn), the gemstone repository that apps such as [Calomir](https://github.com/Shalar/Calomir) install from.

| Theme | Modes | What it looks like |
|---|---|---|
| [`calomir`](themes/calomir) | dark, light | Calomir's default theme, with the Calomir logo as its icon. The published copy for repositories; Calomir instances use their built-in one. |
| [`legendary-hero`](themes/legendary-hero) | dark, light | Gold and a hero's green over forest night or parchment. A subtle backdrop of three golden triangles, faintly tinted red, blue and green, which the status colours echo. Frosted glass cards. |
| [`little-laser`](themes/little-laser) | dark, light | Lidarr's green with laser cyan and violet (errors in magenta, never red), over a subtle backdrop of laser beams fanning across the page and the faint grooves of a record. Tinted glass cards in dark mode. |
| [`true-dark`](themes/true-dark) | one look | Pure black with Calomir's crimson accent, for OLED screens and dark rooms. Adapted from Calomir V2's True Dark. |

`calomir` is Calomir's default theme, maintained here as Rawn's published copy. Calomir itself ships it built in and can't replace that one from a repository, so a change here reaches other apps and Rawn's index, not Calomir's built-in theme (keep the two in step by hand).

## Working on a theme

```sh
npm install
npm run check      # run Calomir's install checks on every theme
npm run package    # write dist/<id>-<version>.zip
npm run preview -- true-dark   # write dist/preview/true-dark.html: a mock dashboard in each mode
```

`npm run check -- true-dark` checks just one. The preview uses the CSS Calomir would generate for the theme, backdrop included, so it shows how a theme looks; the check only says whether Calomir would accept it. A zip from `dist/` can be installed in Calomir under **Settings → Appearance → Themes → Install a theme** to try it out.

`npm run check` runs exactly what Calomir runs when a theme is installed: the bundle reader (sizes, allowed files, image and SVG safety), every required token with the right type and nothing extra (only the backdrop and icon tokens may be left out), and WCAG AA contrast (4.5:1) in every mode, including against the backdrop. It uses Calomir's token contract and hidden base theme, copied into [`scripts/calomir/`](scripts/calomir) by `npm run sync:calomir`.

How themes work (tokens, modes, backdrops, icons, bundles) is in Calomir's [docs/themes.md](https://github.com/Shalar/Calomir/blob/main/docs/themes.md). The quickest way to design one is Calomir's theme builder (**Settings → Appearance → Themes → New theme**), then **Download as .zip** and unpack it into a folder here.

## Adding a theme

1. Create `themes/<id>/` (the id is 1 to 64 of `a-z 0-9 - _`, and not `calomir-base`) with:
   - `theme.json`: the theme, in the DTCG format Calomir uses;
   - optionally its images: `backdrop`, `backdrop-dark`, `backdrop-light` (`.svg`, `.png`, `.jpg`, `.webp`) and `icon`, `icon-dark`, `icon-light` (`.svg`, `.png`, `.webp`). Nothing else may be in the folder;
   - `gemstone.json`: `version`, `title`, an optional `description`, and `requires` with the oldest Calomir the theme works with, e.g. `{ "calomir": "1.1.0-alpha.2" }` (the first version that installs themes from a repository). A theme with glass cards (`card.glass`) needs the first Calomir that has them. Calomir shows the theme as incompatible on anything older.
2. Run `npm run check`.
3. Add it to the table above.

## Releasing

Raise `version` in the theme's `gemstone.json` and push to `main`. CI checks every theme, then copies each one whose version is now higher than Rawn's into Rawn's `packages/themes/<id>/` and pushes. Rawn's own workflow then zips it (everything but `gemstone.json`), signs the index and publishes it. Commits that don't raise a version never change what's in Rawn, and a version lower than Rawn's fails the run.

By hand, with Rawn checked out next to this repository: `npm run check && npm run publish:rawn -- ../Rawn`.

## When Calomir's theme contract changes

Calomir rarely adds required tokens, but when it does, installed themes must provide them. After such a Calomir release:

```sh
npm run sync:calomir -- ../Calomir   # refresh scripts/calomir/ from a Calomir checkout
npm run check                        # see which themes now fail
```

Fix the themes, raise their versions (and their `requires`, if they now use something only newer Calomirs have), and commit `scripts/calomir/` with them. CI warns when Calomir's `main` no longer matches the copy here. If the sync says Calomir moved to a newer `@diademwom/theme-engine`, update it in `package.json` too.

## Licence

This repository has two licences, like Rawn:

- **Code** (the scripts and workflows) is under the [MIT License](LICENSE).
- **Themes** (everything under `themes/`) are under [CC BY 4.0](LICENSE-ASSETS), unless a theme's own folder says otherwise. Credit them as "Shalar / Rawn".

`scripts/calomir/` is generated from [Calomir](https://github.com/Shalar/Calomir) (AGPL-3.0-or-later) and used only to check themes; its author relicenses these copies under the MIT License. The `calomir` theme and the Calomir logo (`themes/calomir/icon-*.svg`) also come from Calomir; their author relicenses them under CC BY 4.0, as in Rawn.
