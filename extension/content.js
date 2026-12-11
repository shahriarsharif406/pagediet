/* PageDiet content script (top frame). Reports load timing, tames video, and at "max"
   level brings images back lazily (only when they scroll into view, smallest srcset size). */
(() => {
  if (window.top !== window) return;
  const send = (m) => new Promise((res) => { try { chrome.runtime.sendMessage(m, (r) => res(r)); } catch { res(null); } });
  let level = "off";

  /* ---- timing report ---- */
  const t = { fcp: null, dcl: null, load: null };
  try {
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) if (e.name === "first-contentful-paint") t.fcp = Math.round(e.startTime);
    }).observe({ type: "paint", buffered: true });
  } catch {}
  addEventListener("load", () => setTimeout(() => {
    const n = performance.getEntriesByType("navigation")[0];
    if (n) { t.dcl = Math.round(n.domContentLoadedEventEnd); t.load = Math.round(n.loadEventEnd); }
    send({ type: "timing", timing: t }).then(() => showPill());
  }, 600));

  /* ---- video / audio ---- */
  function tameMedia(root) {
    root.querySelectorAll?.("video,audio").forEach((m) => {
      m.autoplay = false; m.preload = "none";
      try { m.pause(); } catch {}
    });
  }

  /* ---- lazy images (max) ---- */
  const PLACEHOLDER = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
  const done = new WeakSet();
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { io.unobserve(e.target); revive(e.target); }
  }, { rootMargin: "300px" });

  function smallestFor(img, srcset) {
    const want = Math.max(img.clientWidth || 320, 160) * (devicePixelRatio || 1);
    const c = srcset.split(",").map((s) => s.trim().split(/\s+/)).filter((p) => p[0])
      .map((p) => ({ url: p[0], w: /w$/.test(p[1] || "") ? parseFloat(p[1]) : (/x$/.test(p[1] || "") ? parseFloat(p[1]) * 400 : 0) }));
    if (!c.length) return null;
    c.sort((a, b) => a.w - b.w);
    return (c.find((x) => x.w >= want) || c[c.length - 1]).url;
  }
  function pickUrl(img) {
    let srcset = img.getAttribute("srcset");
    if (!srcset && img.parentElement && img.parentElement.tagName === "PICTURE") {
      const s = img.parentElement.querySelector("source[srcset]");
      if (s) srcset = s.getAttribute("srcset");
    }
    let u = srcset ? smallestFor(img, srcset) : null;
    u = u || img.dataset.pdSrc || img.getAttribute("src");
    if (!u || u.startsWith("data:")) return null;
    try { return new URL(u, document.baseURI).href; } catch { return null; }
  }
  async function revive(img) {
    const url = img.dataset.pdU;
    if (!url) return;
    const r = await send({ type: "allow-image", url });
    if (!r || !r.ok) return;
    done.add(img);
    img.removeAttribute("srcset"); img.removeAttribute("sizes");
    if (img.parentElement && img.parentElement.tagName === "PICTURE")
      img.parentElement.querySelectorAll("source").forEach((s) => s.remove());
    img.decoding = "async";
    img.src = url;
  }
  function prep(img) {
    if (done.has(img) || img.dataset.pdSeen === "1") return;
    img.dataset.pdSeen = "1";
    const u = pickUrl(img);
    if (!u) return;                       // data: URI or empty: nothing to defer
    img.dataset.pdU = u;
    // A blocked <img> collapses to display:none, which hides it from IntersectionObserver.
    // A 1x1 placeholder keeps its layout box (width/height attributes) so it can be observed.
    img.removeAttribute("srcset"); img.removeAttribute("sizes");
    if (img.parentElement && img.parentElement.tagName === "PICTURE") img.parentElement.querySelectorAll("source").forEach((x) => x.remove());
    img.src = PLACEHOLDER;
    if (!img.getAttribute("height") && !img.style.minHeight) img.style.minHeight = "24px";
    io.observe(img);
  }
  function scan(root) {
    if (level !== "max") return;
    if (root.tagName === "IMG") prep(root);
    root.querySelectorAll?.("img").forEach(prep);
  }

  /* ---- small status pill ---- */
  async function showPill() {
    if (level === "off" || document.getElementById("pagediet-pill")) return;
    const r = await send({ type: "get-stats" });
    const s = r && r.stats;
    if (!s) return;
    const host = document.createElement("div");
    host.id = "pagediet-pill";
    host.style.cssText = "position:fixed;left:10px;bottom:10px;z-index:2147483647;";
    const root = host.attachShadow({ mode: "closed" });
    const kb = (s.bytes / 1024).toFixed(0);
    root.innerHTML = `<style>
      .p{font:600 12px/1 system-ui,sans-serif;display:flex;gap:8px;align-items:center;background:#ffcf33;color:#2a1a00;
         padding:7px 10px;border-radius:999px;box-shadow:0 3px 0 #c98f00,0 6px 14px rgba(0,0,0,.25)}
      button{all:unset;cursor:pointer;background:#2a1a00;color:#ffcf33;padding:4px 8px;border-radius:999px;font-size:11px}
      .x{background:transparent;color:#2a1a00;padding:0 2px}
      .p.c{width:14px;height:14px;padding:0;gap:0;overflow:hidden;cursor:pointer;opacity:.7}.p.c>*{display:none}
    </style>
    <div class="p"><span>PageDiet ${level}</span><span>${s.blocked} blocked · ${kb} KB loaded</span>
      <button id="full">Show full page</button><button class="x" id="x">✕</button></div>`;
    root.getElementById("full").onclick = async () => { await send({ type: "set-level", level: "off", reload: true }); };
    root.getElementById("x").onclick = () => host.remove();
    const pill = root.querySelector(".p");
    const collapse = () => pill.classList.add("c");
    pill.addEventListener("click", () => { if (pill.classList.contains("c")) { pill.classList.remove("c"); setTimeout(collapse, 6000); } });
    setTimeout(collapse, 4000);
    (document.body || document.documentElement).appendChild(host);
  }

  /* ---- boot ---- */
  send({ type: "cs-init" }).then((r) => {
    level = (r && r.level) || "off";
    if (level === "off") return;
    const lvl = ["off", "light", "standard", "max"].indexOf(level);
    const mo = new MutationObserver((muts) => {
      for (const m of muts) {
        m.addedNodes.forEach((n) => {
          if (n.nodeType !== 1) return;
          if (lvl >= 2) tameMedia(n.tagName === "VIDEO" || n.tagName === "AUDIO" ? { querySelectorAll: () => [n] } : n);
          scan(n);
        });
        if (level === "max" && m.type === "attributes" && m.target.tagName === "IMG" && !done.has(m.target) && m.target.src !== PLACEHOLDER) {
          m.target.dataset.pdSeen = ""; prep(m.target);
        }
      }
    });
    mo.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["src", "srcset"] });
    document.addEventListener("DOMContentLoaded", () => { if (lvl >= 2) tameMedia(document); scan(document); });
  });
})();
