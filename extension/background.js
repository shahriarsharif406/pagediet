importScripts("trackers.js");

/* PageDiet background worker.
   - Levels: off / light / standard / max (+ "auto" = standard on slow or Save-Data connections)
   - Diet is enforced with per-tab declarativeNetRequest session rules.
   - Weight is measured from webRequest Content-Length headers (wire size). Bytes are
     approximate when a response has no Content-Length; the receipt says so. */

const LEVELS = ["off", "light", "standard", "max"];
const ALLOW_BASE = 1500000000;
const MAX_ALLOW = 2000;

const stats = new Map();      // tabId -> stats for the current main-frame load
const headerLen = new Map();  // requestId -> content-length
let allowCounter = 0;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const hostOf = (url) => { try { return new URL(url).hostname; } catch { return ""; } };

/* ---------- settings ---------- */
async function getSettings() {
  const { settings = {}, sites = {} } = await chrome.storage.local.get(["settings", "sites"]);
  return { defaultLevel: settings.defaultLevel || "auto", sites };
}
async function getOverrides() {
  const { overrides = {} } = await chrome.storage.session.get("overrides");
  return overrides;
}
async function setOverride(tabId, level) {
  const o = await getOverrides();
  if (level == null) delete o[tabId]; else o[tabId] = level;
  await chrome.storage.session.set({ overrides: o });
}
function connectionIsSlow() {
  try {
    const c = self.navigator.connection;
    if (!c) return false;
    return !!c.saveData || ["slow-2g", "2g", "3g"].includes(c.effectiveType);
  } catch { return false; }
}
async function resolveLevel(tabId, host) {
  const o = await getOverrides();
  if (o[tabId]) return { level: o[tabId], source: "override" };
  const { defaultLevel, sites } = await getSettings();
  const s = sites[host];
  if (s && s !== "default") return { level: s === "auto" ? (connectionIsSlow() ? "standard" : "off") : s, source: "site", setting: s };
  const d = defaultLevel === "auto" ? (connectionIsSlow() ? "standard" : "off") : defaultLevel;
  return { level: d, source: "default", setting: defaultLevel };
}

/* ---------- diet rules ----------
   Site/default rules are installed ahead of time (initiatorDomains), so they never race a navigation.
   Per-tab rules (tabIds) exist only for the temporary A/B override used by the receipt. */
function ruleSet(level, extra, idStart) {
  const lvl = LEVELS.indexOf(level);
  const defs = [];
  if (lvl >= 1) {
    defs.push({ requestDomains: self.PD_TRACKERS });
    defs.push({ domainType: "thirdParty", resourceTypes: ["font"] });
  }
  if (lvl >= 2) defs.push({ domainType: "thirdParty", resourceTypes: ["script", "sub_frame", "media"], excludedRequestDomains: self.PD_LIB_CDNS });
  if (lvl >= 3) { defs.push({ resourceTypes: ["font", "media"] }); defs.push({ resourceTypes: ["image"] }); }
  return defs.map((c, i) => ({ id: idStart + i, priority: 1, action: { type: "block" }, condition: { ...c, ...extra } }));
}
let lastGlobal = [];
async function rebuildGlobalRules() {
  const { defaultLevel, sites } = await getSettings();
  const eff = (v) => (v === "auto" ? (connectionIsSlow() ? "standard" : "off") : v);
  const rules = [];
  let id = 1;
  const hosts = Object.keys(sites);
  for (const h of hosts) {
    const l = eff(sites[h]);
    if (l === "off") continue;
    const rs = ruleSet(l, { initiatorDomains: [h] }, id); id += rs.length; rules.push(...rs);
  }
  const d = eff(defaultLevel);
  if (d !== "off") {
    const extra = hosts.length ? { excludedInitiatorDomains: hosts } : {};
    const rs = ruleSet(d, extra, id); id += rs.length; rules.push(...rs);
  }
  const old = (await chrome.declarativeNetRequest.getSessionRules()).map((r) => r.id).filter((x) => x < 1000000);
  await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: old, addRules: rules });
}

const tabRules = new Map(); // tabId -> rule ids
let nextTabRule = 1000000;
async function clearTabRules(tabId) {
  const ids = tabRules.get(tabId) || [];
  tabRules.delete(tabId);
  if (ids.length) await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: ids });
}
async function applyTabOverride(tabId, level) {
  await clearTabRules(tabId);
  // An override must beat the site rules, so these use higher priority; "off" gets an allow-all.
  const rs = ruleSet(level, { tabIds: [tabId] }, nextTabRule).map((r) => ({ ...r, priority: 5 }));
  nextTabRule += 10;
  const ids = rs.map((r) => r.id);
  if (level === "off") {
    const id = nextTabRule++;
    rs.push({ id, priority: 6, action: { type: "allowAllRequests" }, condition: { tabIds: [tabId], resourceTypes: ["main_frame", "sub_frame"] } });
    ids.push(id);
  }
  tabRules.set(tabId, ids);
  await chrome.declarativeNetRequest.updateSessionRules({ addRules: rs });
}

async function allowImage(tabId, url) {
  if (/[*^]/.test(url)) return false;
  const id = ALLOW_BASE + (allowCounter++ % MAX_ALLOW);
  await chrome.declarativeNetRequest.updateSessionRules({
    removeRuleIds: [id],
    addRules: [{ id, priority: 10, action: { type: "allow" }, condition: { urlFilter: "|" + url + "|", resourceTypes: ["image"], tabIds: [tabId] } }]
  });
  return true;
}

chrome.runtime.onInstalled.addListener(rebuildGlobalRules);
chrome.runtime.onStartup.addListener(rebuildGlobalRules);
chrome.storage.onChanged.addListener((ch, area) => { if (area === "local" && (ch.sites || ch.settings)) rebuildGlobalRules(); });
rebuildGlobalRules();
chrome.tabs.onRemoved.addListener((tabId) => { clearTabRules(tabId); stats.delete(tabId); setOverride(tabId, null); });

/* ---------- measuring ---------- */
function freshStats(tabId, url, level) {
  return { tabId, url, host: hostOf(url), level, requests: 0, bytes: 0, unknown: 0, blocked: 0,
           byType: {}, timing: null, startedAt: Date.now() };
}
chrome.webRequest.onBeforeRequest.addListener((d) => {
  if (d.tabId < 0) return;
  if (d.type === "main_frame") {
    const prev = stats.get(d.tabId);
    const fresh = freshStats(d.tabId, d.url, "off");
    stats.set(d.tabId, fresh);
    resolveLevel(d.tabId, hostOf(d.url)).then((r) => { fresh.level = r.level; });
  }
}, { urls: ["<all_urls>"] });

chrome.webRequest.onHeadersReceived.addListener((d) => {
  if (d.tabId < 0) return;
  const h = (d.responseHeaders || []).find((x) => x.name.toLowerCase() === "content-length");
  if (h) headerLen.set(d.requestId, parseInt(h.value, 10) || 0);
}, { urls: ["<all_urls>"] }, ["responseHeaders"]);

chrome.webRequest.onCompleted.addListener((d) => {
  const s = stats.get(d.tabId);
  const len = headerLen.get(d.requestId);
  headerLen.delete(d.requestId);
  if (!s || d.fromCache) return;
  s.requests++;
  const t = (s.byType[d.type] = s.byType[d.type] || { n: 0, bytes: 0 });
  t.n++;
  if (len == null) s.unknown++; else { s.bytes += len; t.bytes += len; }
}, { urls: ["<all_urls>"] });

chrome.webRequest.onErrorOccurred.addListener((d) => {
  headerLen.delete(d.requestId);
  const s = stats.get(d.tabId);
  if (s && d.error === "net::ERR_BLOCKED_BY_CLIENT") s.blocked++;
}, { urls: ["<all_urls>"] });

function snapshot(tabId) {
  const s = stats.get(tabId);
  return s ? JSON.parse(JSON.stringify(s)) : null;
}

async function reloadAndWait(tabId) {
  await new Promise((resolve) => {
    let done = false;
    const finish = () => { if (!done) { done = true; chrome.tabs.onUpdated.removeListener(fn); resolve(); } };
    const fn = (id, info) => { if (id === tabId && info.status === "complete") finish(); };
    chrome.tabs.onUpdated.addListener(fn);
    chrome.tabs.reload(tabId, { bypassCache: true });
    setTimeout(finish, 45000);
  });
  await sleep(1500); // let the page report timing
}

async function measure(tabId) {
  const tab = await chrome.tabs.get(tabId);
  const host = hostOf(tab.url);
  const target = (await resolveLevel(tabId, host)).level;
  const after = target === "off" ? "standard" : target;
  await setOverride(tabId, "off");
  await applyTabOverride(tabId, "off");
  await reloadAndWait(tabId);
  const before = snapshot(tabId);
  await setOverride(tabId, after);
  await applyTabOverride(tabId, after);
  await reloadAndWait(tabId);
  const afterSnap = snapshot(tabId);
  await setOverride(tabId, null);
  await clearTabRules(tabId);
  const receipt = { ts: Date.now(), host, url: tab.url, level: after, before: slim(before), after: slim(afterSnap) };
  await chrome.storage.session.set({ ["receipt:" + tabId]: receipt });
  return receipt;
}
function slim(s) {
  if (!s) return null;
  return { requests: s.requests, bytes: s.bytes, unknown: s.unknown, blocked: s.blocked, timing: s.timing, byType: s.byType };
}

/* ---------- messages ---------- */
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  (async () => {
    const tabId = msg.tabId ?? sender.tab?.id;
    switch (msg.type) {
      case "cs-init": {
        const { level } = await resolveLevel(tabId, hostOf(sender.tab.url));
        reply({ level });
        break;
      }
      case "allow-image": reply({ ok: await allowImage(tabId, msg.url) }); break;
      case "timing": {
        const s = stats.get(tabId);
        if (s) s.timing = msg.timing;
        reply({ ok: true });
        break;
      }
      case "get-stats": reply({ stats: snapshot(tabId) }); break;
      case "popup-state": {
        const tab = await chrome.tabs.get(tabId);
        const host = hostOf(tab.url);
        const r = await resolveLevel(tabId, host);
        const { settings = {}, sites = {} } = await chrome.storage.local.get(["settings", "sites"]);
        const { ["receipt:" + tabId]: receipt = null } = await chrome.storage.session.get("receipt:" + tabId);
        reply({ host, url: tab.url, supported: /^https?:/.test(tab.url), effective: r.level,
                siteSetting: sites[host] || "default", defaultLevel: settings.defaultLevel || "auto",
                slow: connectionIsSlow(), stats: snapshot(tabId), receipt });
        break;
      }
      case "set-level": {
        const tab = await chrome.tabs.get(tabId);
        const host = hostOf(tab.url);
        const { sites = {} } = await chrome.storage.local.get("sites");
        if (msg.level === "default") delete sites[host]; else sites[host] = msg.level;
        await chrome.storage.local.set({ sites });
        if (msg.reload) await chrome.tabs.reload(tabId);
        reply({ ok: true });
        break;
      }
      case "set-default": {
        const { settings = {} } = await chrome.storage.local.get("settings");
        settings.defaultLevel = msg.level;
        await chrome.storage.local.set({ settings });
        reply({ ok: true });
        break;
      }
      case "measure": reply({ receipt: await measure(tabId) }); break;
      case "verdict": {
        const { ["receipt:" + tabId]: r } = await chrome.storage.session.get("receipt:" + tabId);
        if (r) {
          const { log = [] } = await chrome.storage.local.get("log");
          log.push({ ...r, verdict: msg.verdict, note: msg.note || "" });
          await chrome.storage.local.set({ log: log.slice(-500) });
        }
        reply({ ok: !!r });
        break;
      }
      case "export-log": {
        const { log = [] } = await chrome.storage.local.get("log");
        reply({ log });
        break;
      }
      default: reply({ error: "unknown" });
    }
  })().catch((e) => reply({ error: String(e) }));
  return true;
});

// Test hook (used by tests/run.py through the service worker; harmless in production).
self.__pd = { snapshot, measure };
