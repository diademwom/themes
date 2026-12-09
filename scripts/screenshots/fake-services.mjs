// Purpose: Tiny stand-ins for the services the screenshots' widgets read: a Plex (recently added, what's playing,
//          libraries, posters) and a qBittorrent (downloads, categories), with made-up titles.
// Public APIs: startFakeServices({ plexPort, qbitPort }) → { plexUrl, qbitUrl, plexToken, qbitLogin, stop() }
// Notes: Every title, name and poster is invented (posters from ./posters.mjs), so the previews hold nothing that
//        belongs to anyone else. Times are relative to now, so "2 hours ago" reads the same on every run.
import { createServer } from "node:http";
import { posterPng } from "./posters.mjs";

const PLEX_TOKEN = "preview-plex-token";
const QBIT = { username: "preview", password: "preview-password" };
const SID = "preview-session";

const LIBRARIES = [{ key: "1", title: "Movies" }, { key: "2", title: "TV Shows" }, { key: "3", title: "Music" }];

/** Plex items newest first: [type, title, show or artist, season, episode, year, library, hours ago]. */
const RECENT = [
  ["movie", "Northern Lights", null, null, null, 2025, 1, 1],
  ["episode", "The Lighthouse Keeper", "Low Tide", 2, 4, null, 2, 3],
  ["movie", "The Quiet Harbor", null, null, null, 2024, 1, 5],
  ["album", "Paper Moons", "The Lanterns", null, null, 2025, 3, 8],
  ["movie", "Glass Orchard", null, null, null, 2023, 1, 20],
  ["season", "Season 3", "Copper Valley", 3, null, null, 2, 26],
  ["movie", "Signal Fire", null, null, null, 2025, 1, 30],
  ["movie", "A Map of Small Rivers", null, null, null, 2022, 1, 44],
  ["episode", "Old Roads", "Low Tide", 2, 3, null, 2, 50],
  ["album", "Weather Systems", "Kite Season", null, null, 2024, 3, 60],
  ["movie", "Midnight Garden", null, null, null, 2024, 1, 72],
  ["movie", "The Long Weekend", null, null, null, 2021, 1, 90],
];

function plexItem([type, title, parent, season, episode, year, library, hours], index, now) {
  const key = String(5000 + index);
  const thumb = `/library/metadata/${key}/thumb/1700000000`;
  const base = { ratingKey: key, type, title, addedAt: Math.round(now / 1000) - hours * 3600, librarySectionID: library, librarySectionTitle: LIBRARIES[library - 1].title, thumb };
  if (type === "movie") return { ...base, year };
  if (type === "episode") return { ...base, grandparentTitle: parent, parentIndex: season, index: episode, grandparentThumb: thumb };
  if (type === "season") return { ...base, parentTitle: parent, index: season };
  return { ...base, parentTitle: parent, year };
}

function sessions() {
  return [
    { sessionKey: "1", type: "movie", title: "Northern Lights", year: 2025, duration: 7_260_000, viewOffset: 2_700_000, librarySectionID: 1, thumb: "/library/metadata/5000/thumb/1700000000",
      User: { id: "1", title: "Dana" }, Player: { title: "Living room TV", product: "Plex for Android TV", state: "playing" }, TranscodeSession: { videoDecision: "directplay" } },
    { sessionKey: "2", type: "episode", title: "The Lighthouse Keeper", grandparentTitle: "Low Tide", parentIndex: 2, index: 4, duration: 2_880_000, viewOffset: 2_100_000, librarySectionID: 2,
      thumb: "/library/metadata/5001/thumb/1700000000", grandparentThumb: "/library/metadata/5001/thumb/1700000000",
      User: { id: "2", title: "Olly" }, Player: { title: "Olly's tablet", product: "Plex for iOS", state: "paused" }, TranscodeSession: { videoDecision: "transcode" } },
  ];
}

const TORRENTS = [
  ["Signal.Fire.2025.1080p.WEB", 0.82, "downloading", 6_400_000, 4_400_000_000, 120, "movies"],
  ["Low.Tide.S02E05.1080p.WEB", 0.37, "downloading", 3_100_000, 1_900_000_000, 380, "tv"],
  ["Weather.Systems.FLAC", 1, "uploading", 0, 410_000_000, 8_640_000, "music"],
  ["Copper.Valley.S03.1080p", 0.12, "stalledDL", 0, 18_200_000_000, 8_640_000, "tv"],
  ["The.Long.Weekend.2021.2160p", 0, "queuedDL", 0, 21_700_000_000, 8_640_000, "movies"],
];

function json(response, body) {
  response.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(body));
}

function listen(server, port) {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => resolve());
  });
}

export async function startFakeServices({ plexPort = 18610, qbitPort = 18611 } = {}) {
  const posters = new Map();
  const plex = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://plex");
    if (request.headers["x-plex-token"] !== PLEX_TOKEN) {
      response.writeHead(401).end();
      return;
    }
    const now = Date.now();
    const art = /^\/library\/metadata\/(\d+)\/thumb\/\d+$/.exec(url.pathname);
    if (art) {
      const seed = RECENT[Number(art[1]) - 5000]?.[1] ?? art[1];
      if (!posters.has(seed)) posters.set(seed, posterPng(seed));
      response.writeHead(200, { "content-type": "image/png" }).end(posters.get(seed));
      return;
    }
    switch (url.pathname) {
      case "/status/sessions": return json(response, { MediaContainer: { size: 2, Metadata: sessions() } });
      case "/library/recentlyAdded": return json(response, { MediaContainer: { size: RECENT.length, Metadata: RECENT.map((item, index) => plexItem(item, index, now)) } });
      case "/library/sections": return json(response, { MediaContainer: { Directory: LIBRARIES } });
      case "/accounts": return json(response, { MediaContainer: { Account: [{ id: 1, name: "Dana" }, { id: 2, name: "Olly" }] } });
      default: response.writeHead(404).end();
    }
  });
  const qbit = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://qbit");
    if (url.pathname === "/api/v2/auth/login" && request.method === "POST") {
      let body = "";
      request.on("data", (part) => { body += part; });
      request.on("end", () => {
        const form = new URLSearchParams(body);
        if (form.get("username") === QBIT.username && form.get("password") === QBIT.password) {
          response.writeHead(200, { "set-cookie": `SID=${SID}; HttpOnly; path=/`, "content-type": "text/plain" }).end("Ok.");
        } else {
          response.writeHead(200, { "content-type": "text/plain" }).end("Fails.");
        }
      });
      return;
    }
    if (!(request.headers.cookie ?? "").includes(`SID=${SID}`)) {
      response.writeHead(403).end("Forbidden");
      return;
    }
    if (url.pathname === "/api/v2/torrents/info") {
      return json(response, TORRENTS.map(([name, progress, state, dlspeed, size, eta, category], index) => ({ hash: `${String(index + 1).repeat(8)}`.padEnd(40, "a"), name, progress, state, dlspeed, upspeed: state === "uploading" ? 850_000 : 120_000, eta, size, category })));
    }
    if (url.pathname === "/api/v2/torrents/categories") {
      return json(response, { movies: { name: "movies" }, tv: { name: "tv" }, music: { name: "music" } });
    }
    response.writeHead(404).end();
  });
  await listen(plex, plexPort);
  await listen(qbit, qbitPort);
  return {
    plexUrl: `http://127.0.0.1:${plexPort}`,
    qbitUrl: `http://127.0.0.1:${qbitPort}`,
    plexToken: PLEX_TOKEN,
    qbitLogin: QBIT,
    stop: () => Promise.all([new Promise((resolve) => plex.close(resolve)), new Promise((resolve) => qbit.close(resolve))]),
  };
}
