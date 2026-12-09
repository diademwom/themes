#!/usr/bin/env node
// Purpose: Takes the gallery's screenshots of each theme in the real Calomir: the demo image pinned in
//          screenshots.json, dressed by scripts/screenshots/stage.mjs, with this repository's theme installed.
// Usage: npm run screenshots -- perplexed true-dark     (some themes; "calomir" is Calomir's built-in theme)
//        npm run screenshots -- --all                   (every theme, Calomir's built-in one included)
//        npm run screenshots -- --all --image ghcr.io/shalar/calomir@sha256:…   (another Calomir)
// Output: dist/previews/<id>/<version>/: home-desktop-<mode>.webp, home-phone-<mode>.webp,
//         settings-desktop-<mode>.webp, settings-phone-<mode>.webp, and shots.json listing them. <mode> is dark and
//         light, or default for a theme with one look. publish-to-rawn.mjs copies them to Rawn's previews/themes/.
// Needs: Docker (the demo runs with host networking, so it reaches the fake services on 127.0.0.1) and Playwright's
//        Chromium (`npx playwright install chromium`). Free ports: 18600 (the demo; SCREENSHOT_PORT changes it),
//        18490–18493 (its sample apps and fake calendar services) and 18610–18611 (the fakes here).
// Notes: Desktop is 1440×900 and phone 412×915, both at 2× pixels, as WebP (Chromium encodes it). Animations are
//        off and every widget has drawn before a shot. Posters are generated from their titles, so they're the same
//        on every run; dates follow the day the screenshots are taken.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { chromium, devices } from "playwright";
import { buildBundle } from "./bundle.mjs";
import { listThemes } from "./themes.mjs";
import { startFakeServices } from "./screenshots/fake-services.mjs";
import { stage } from "./screenshots/stage.mjs";

const root = resolve(import.meta.dirname, "..");
const config = JSON.parse(readFileSync(join(root, "screenshots.json"), "utf8"));
const args = process.argv.slice(2);
const imageAt = args.indexOf("--image");
const image = imageAt >= 0 ? args[imageAt + 1] : config.image;
const wanted = args.filter((arg, index) => !arg.startsWith("--") && !(imageAt >= 0 && index === imageAt + 1));
const all = args.includes("--all");
/**
 * Calomir's own theme, built into every instance (so it isn't in this repository or Rawn): photographed too, without
 * installing anything, under the pinned Calomir's version.
 */
const BUILTIN = {
  id: "calomir", builtin: true, problems: [],
  gemstone: { version: config.calomir, title: "Calomir", description: "Calomir's own theme, built into every instance: a crimson accent on deep indigo, or on light grey in light mode. Solid cards." },
};
const themes = [
  ...(all || wanted.includes(BUILTIN.id) ? [BUILTIN] : []),
  ...listThemes(root).filter((theme) => all || wanted.includes(theme.id)),
];
if (themes.length === 0) {
  console.error("Usage: npm run screenshots -- <theme id>… | --all [--image <ref>]");
  process.exit(1);
}
for (const theme of themes.filter((candidate) => candidate.problems.length > 0)) {
  console.error(`${theme.id}: ${theme.problems.join(" ")} Run \`npm run check\`.`);
  process.exit(1);
}

/** The demo listens here (host networking: pick a port nothing else uses). */
const PORT = Number(process.env.SCREENSHOT_PORT ?? 18600);
const BASE = `http://127.0.0.1:${String(PORT)}`;
const CONTAINER = "calomir-previews";
const DESKTOP = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 };
const { defaultBrowserType: _ignored, ...pixel } = devices["Pixel 7"];
const PHONE = { ...pixel, deviceScaleFactor: 2 };
const QUIET = "*, *::before, *::after { animation: none !important; transition: none !important; caret-color: transparent !important; }";

const pause = (ms) => new Promise((done) => { setTimeout(done, ms); });

async function waitFor(what, check, seconds = 180) {
  for (let i = 0; i < seconds; i += 1) {
    if (what !== "the widgets" && !running()) throw new Error(`The demo container stopped while waiting for ${what}. Its log ended with:\n${lastLog}`);
    try {
      if (await check()) return;
    } catch {
      // Not up yet.
    }
    await pause(1000);
  }
  throw new Error(`Timed out waiting for ${what}.`);
}

let lastLog = "";
/** Whether the demo container is still up (it's started with --rm, so a crash removes it). */
function running() {
  try {
    lastLog = execFileSync("docker", ["logs", "--tail", "15", CONTAINER], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    return docker("inspect", "-f", "{{.State.Running}}", CONTAINER) === "true";
  } catch {
    return false;
  }
}

function docker(...command) {
  return execFileSync("docker", command, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}

/**
 * Calomir lets each person make 120 calls a minute per widget, and a Home load costs Recently added about 11 (its
 * list and 10 posters), so Home loads are paced: at most 8 a minute.
 */
const homeLoads = [];
async function paceHome() {
  const now = Date.now();
  const recent = homeLoads.filter((at) => now - at < 60_000);
  if (recent.length >= 8) await pause(60_000 - (now - recent[0]) + 500);
  homeLoads.push(Date.now());
}

/** Whether a widget on the page says it was refused for asking too often (then the shot is retaken). */
async function refused(page) {
  for (const frame of page.frames().filter((candidate) => candidate !== page.mainFrame())) {
    if ((await frame.locator("body").innerText().catch(() => "")).includes("asking too often")) return true;
  }
  return false;
}

/** Waits until every widget on Home has started, drawn, and loaded its pictures. */
async function settled(page) {
  await page.waitForLoadState("networkidle");
  const frames = page.locator(".widget iframe");
  await waitFor("the widgets", async () => (await frames.count()) >= 4, 60);
  for (const frame of page.frames().filter((candidate) => candidate !== page.mainFrame())) {
    await frame.waitForFunction(() => document.querySelector("[aria-busy='true']") === null && [...document.images].every((img) => img.complete), undefined, { timeout: 30_000 }).catch(() => undefined);
  }
  await page.evaluate(async () => { await document.fonts.ready; });
  await pause(1200);
}

/** A PNG screenshot as WebP, encoded by Chromium itself. */
async function webp(page, png) {
  const url = await page.evaluate(async (data) => {
    const picture = new Image();
    picture.src = `data:image/png;base64,${data}`;
    await picture.decode();
    const canvas = document.createElement("canvas");
    canvas.width = picture.naturalWidth;
    canvas.height = picture.naturalHeight;
    canvas.getContext("2d").drawImage(picture, 0, 0);
    return canvas.toDataURL("image/webp", 0.86);
  }, png.toString("base64"));
  return Buffer.from(url.slice(url.indexOf(",") + 1), "base64");
}

async function shoot(page, encoder, file, out) {
  const png = await page.screenshot();
  const bytes = await webp(encoder, png);
  writeFileSync(join(out, file), bytes);
  const size = page.viewportSize();
  return { width: size.width * 2, height: size.height * 2, bytes: bytes.length };
}

const fakes = await startFakeServices();
let browser;
try {
  try { docker("rm", "-f", CONTAINER); } catch { /* none running */ }
  console.log(`Starting ${image}`);
  docker("run", "-d", "--rm", "--name", CONTAINER, "--network", "host", "-e", `PORT=${String(PORT)}`, image);
  browser = await chromium.launch();
  const admin = await browser.newContext({ baseURL: BASE });
  await waitFor("Calomir", async () => (await admin.request.post("/api/auth/login", { data: { username: "admin", password: "password" } })).ok());
  // The demo installs Rawn's widgets in the background at start.
  await waitFor("the demo's widgets", async () => {
    const packages = await (await admin.request.get("/api/admin/widget-packages")).json();
    return ["recently-added", "downloads", "now-playing"].every((id) => packages.some((pkg) => pkg.manifest?.id === id && pkg.enabled));
  });
  // …and adds its calendar to Home after that; dressing Home before it exists would leave it at the end, as a month.
  await waitFor("the demo's calendar", async () => (await (await admin.request.get("/api/admin/widgets")).json()).some((widget) => widget.type === "calendar"));
  await stage(admin.request, fakes);
  const state = await admin.storageState();
  const contexts = {};
  for (const [device, profile] of [["desktop", DESKTOP], ["phone", PHONE]]) {
    const context = await browser.newContext({ ...profile, baseURL: BASE, storageState: state, bypassCSP: true, colorScheme: "dark" });
    await context.addInitScript(({ quiet, desktop }) => {
      if (desktop && window === window.top) window.localStorage.setItem("calomir.navPinned", "1");
      document.addEventListener("DOMContentLoaded", () => {
        const style = document.createElement("style");
        style.textContent = quiet;
        document.head.append(style);
      });
    }, { quiet: QUIET, desktop: device === "desktop" });
    contexts[device] = context;
  }
  const encoder = await admin.newPage();

  for (const theme of themes) {
    const { version } = theme.gemstone;
    const out = join(root, "dist", "previews", theme.id, version);
    rmSync(out, { recursive: true, force: true });
    mkdirSync(out, { recursive: true });
    if (theme.builtin !== true) {
      const installed = await admin.request.post("/api/admin/themes/bundle", { data: { name: theme.id, data: Buffer.from(buildBundle(theme)).toString("base64") } });
      if (!installed.ok()) throw new Error(`Installing ${theme.id}: ${installed.status()} ${await installed.text()}`);
    }
    const view = await (await admin.request.get("/api/appearance")).json();
    const modes = (view.themes.find((candidate) => candidate.name === theme.id)?.modes ?? []).filter((mode) => mode === "dark" || mode === "light");
    const shots = [];
    for (const mode of modes.length > 0 ? modes : ["default"]) {
      const chosen = await admin.request.put("/api/me/appearance", { data: { theme: theme.id, mode: mode === "default" ? "dark" : mode, card: null, cardOpacity: null } });
      if (!chosen.ok()) throw new Error(`Choosing ${theme.id} ${mode}: ${chosen.status()} ${await chosen.text()}`);
      for (const device of ["desktop", "phone"]) {
        const page = await contexts[device].newPage();
        await paceHome();
        await page.goto("/");
        await settled(page);
        if (await refused(page)) {
          console.log(`${theme.id} ${mode} ${device}: a widget hit Calomir's call limit; retaking in a minute.`);
          await pause(61_000);
          homeLoads.length = 0;
          homeLoads.push(Date.now());
          await page.reload();
          await settled(page);
          if (await refused(page)) throw new Error(`${theme.id} ${mode} ${device}: a widget is still refused for asking too often.`);
        }
        const home = `home-${device}-${mode}.webp`;
        shots.push({ file: home, page: "home", device, mode, ...(await shoot(page, encoder, home, out)) });
        await page.goto("/settings/people/users");
        await page.waitForLoadState("networkidle");
        await page.getByRole("button", { name: "Add user" }).first().click();
        await page.getByRole("dialog").waitFor();
        await page.getByRole("dialog").getByLabel("Username").fill("sam");
        await page.keyboard.press("Tab");
        await pause(400);
        const settings = `settings-${device}-${mode}.webp`;
        shots.push({ file: settings, page: "settings", device, mode, ...(await shoot(page, encoder, settings, out)) });
        await page.close();
      }
    }
    writeFileSync(join(out, "shots.json"), `${JSON.stringify({ theme: theme.id, version, title: theme.gemstone.title, ...(theme.builtin === true ? { builtin: true, description: theme.gemstone.description } : {}), calomir: image, shots }, null, 2)}\n`);
    console.log(`${theme.id} ${version}: ${shots.length} shots, ${Math.round(shots.reduce((sum, shot) => sum + shot.bytes, 0) / 1024)} KB`);
  }
} finally {
  await browser?.close();
  try { docker("rm", "-f", CONTAINER); } catch { /* already gone */ }
  await fakes.stop();
}
