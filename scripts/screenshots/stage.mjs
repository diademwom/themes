// Purpose: Dresses the Calomir demo for the theme screenshots, through its admin API: a homelab menu with real app
//          icons, and Home with Recently added, Coming up (the demo's calendar, as a list), Downloads and Now playing
//          reading the fake services.
// Public APIs: stage(api, fakes) where api is a signed-in Playwright APIRequestContext (admin)
// Notes: The demo's sample users, groups and fake calendar stay as they are. Widgets with data filters show nothing
//        until a rule allows it, so Administrators get "All" in every filter of the new widgets.
const APPS = "http://127.0.0.1:18490";

async function call(api, method, path, data) {
  const response = await api.fetch(path, { method, ...(data === undefined ? {} : { data }) });
  if (response.status() >= 400) {
    throw new Error(`${method} ${path} → ${response.status()}: ${await response.text()}`);
  }
  return response.status() === 204 ? undefined : response.json();
}

async function testedSecret(api, { name, service, credential, address }) {
  const { token } = await call(api, "POST", "/api/admin/secrets/test", { service, address, credential });
  const { id } = await call(api, "POST", "/api/admin/secrets", { name, service, credential, allowedOrigins: [address], test: { token, address } });
  return id;
}

async function menu(api, administrators) {
  const { entries } = await call(api, "GET", "/api/admin/menu");
  for (const entry of entries) {
    for (const child of entry.children ?? []) await call(api, "DELETE", `/api/admin/menu/entries/${child.id}`, {});
    await call(api, "DELETE", `/api/admin/menu/entries/${entry.id}`, {});
  }
  const item = (label, icon, path, extra = {}) => call(api, "POST", "/api/admin/menu/entries", { kind: "item", label, icon, url: `${APPS}${path}`, allowGroups: [administrators], ...extra });
  for (const [label, icon, path] of [
    ["Media", "hl-plex", "/media"], ["Requests", "hl-overseerr", "/requests"], ["Books", "hl-audiobookshelf", "/books"],
    ["Music", "hl-navidrome", "/music"], ["Photos", "hl-immich", "/photos"], ["Downloads", "hl-qbittorrent", "/downloads"],
    ["Files", "hl-nextcloud", "/files"],
  ]) {
    await item(label, icon, path);
  }
  const { id: network } = await call(api, "POST", "/api/admin/menu/entries", { kind: "folder", label: "Network", icon: "mdi-lan" });
  for (const [label, icon, path] of [["Router", "hl-opnsense", "/router"], ["DNS", "hl-pi-hole", "/dns"], ["Home", "hl-home-assistant", "/home"]]) {
    await item(label, icon, path, { parentId: network });
  }
}

/** Allows Administrators everything in each of a widget's data filters. */
async function allowAll(api, widgetId, administrators) {
  const sections = await call(api, "GET", `/api/admin/widgets/${widgetId}/scopes`);
  const rules = sections.flatMap((section) => {
    const all = (section.options ?? []).find((option) => option.kind === "all");
    return all === undefined ? [] : [{ groupId: administrators, scope: all.scope }];
  });
  if (rules.length > 0) await call(api, "PUT", `/api/admin/widgets/${widgetId}/scope-rules`, { rules });
}

export async function stage(api, fakes) {
  const groups = await call(api, "GET", "/api/admin/groups");
  const administrators = groups.find((group) => group.key === "administrators").id;
  await menu(api, administrators);

  const plexSecret = await testedSecret(api, { name: "Plex token", service: "plex", credential: { type: "key", value: fakes.plexToken }, address: fakes.plexUrl });
  const qbitSecret = await testedSecret(api, { name: "qBittorrent login", service: "qbittorrent", credential: { type: "login", ...fakes.qbitLogin }, address: fakes.qbitUrl });
  const plex = () => ({ id: crypto.randomUUID(), name: "Plex", kind: "plex", url: fakes.plexUrl, secretId: plexSecret });

  const widgets = await call(api, "GET", "/api/admin/widgets");
  const calendar = widgets.find((widget) => widget.type === "calendar");
  for (const widget of widgets.filter((candidate) => candidate !== calendar)) {
    await call(api, "DELETE", `/api/admin/widgets/${widget.id}`, {});
  }
  const add = async (type, title, settings) => {
    const { id } = await call(api, "POST", "/api/admin/widgets", { type, title, allowGroups: [administrators], settings });
    await allowAll(api, id, administrators);
    return id;
  };
  const recent = await add("recently-added", "Recently added", { services: [plex()], group: "server", count: 10, refreshMinutes: 240 });
  const downloads = await add("downloads", "Downloads", { services: [{ id: crypto.randomUUID(), name: "qBittorrent", kind: "qbittorrent", url: fakes.qbitUrl, secretId: qbitSecret }], hideFinished: false, refreshSeconds: 300 });
  const playing = await add("now-playing", "Now playing", { services: [plex()], showUsers: false, refreshSeconds: 300 });
  if (calendar !== undefined) {
    // The calendar as a list takes two columns, beside Downloads.
    await call(api, "PUT", `/api/admin/widgets/${calendar.id}`, { version: calendar.version, title: "Coming up", settings: { ...calendar.settings, view: "list", days: 7 } });
  }
  // Order: Recently added (the whole row), Coming up, Downloads, Now playing.
  let after = null;
  for (const id of [recent, calendar?.id, downloads, playing].filter((value) => value !== undefined)) {
    await call(api, "POST", `/api/admin/widgets/${id}/move`, { afterId: after });
    after = id;
  }
}
