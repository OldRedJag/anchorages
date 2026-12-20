"use strict";
{
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const PTS = ["N","NNE","NE","ENE","E","ESE","SE","SSE","S","SSW","SW","WSW","W","WNW","NW","NNW"];
const WIND8 = ["N","NE","E","SE","S","SW","W","NW"];
const R_NM = 3440.065, RANGE = 10;
const WALKS = "https://claude.ai/artifact/9PanerVZHxdKvrbv7Pbi78";
const store = { get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} } };

// ---- shelter text -> set of 16-point indexes, or null if unknown
const idx = s => PTS.indexOf(s);
const arc = (a, b) => { const out = [], cw = (b - a + 16) % 16, ccw = (a - b + 16) % 16, step = cw <= ccw ? 1 : -1; for (let i = a; ; i = (i + step + 16) % 16) { out.push(i); if (i === b) break; } return out; };
function shelter(t) {
  t = (t || "").trim(); if (!t) return null;
  if (t === "All") return new Set(PTS.map((_, i) => i));
  const m = t.match(/^All but (\w+)$/);
  if (m) { const x = idx(m[1]); return new Set(PTS.map((_, i) => i).filter(i => Math.min((i - x + 16) % 16, (x - i + 16) % 16) > 1)); }
  const parts = t.split("-").map(idx); if (parts.some(p => p < 0)) return null;
  if (parts.length === 1) { const x = parts[0]; return new Set([(x + 15) % 16, x, (x + 1) % 16]); }
  const s = new Set(); for (let i = 0; i < parts.length - 1; i++) arc(parts[i], parts[i + 1]).forEach(v => s.add(v)); return s;
}
for (const a of ANCH) a.set = shelter(a.sh);
const hav = (p, q) => { const r = Math.PI / 180, dl = (q[0] - p[0]) * r, dn = (q[1] - p[1]) * r; const h = Math.sin(dl / 2) ** 2 + Math.cos(p[0] * r) * Math.cos(q[0] * r) * Math.sin(dn / 2) ** 2; return 2 * R_NM * Math.asin(Math.sqrt(h)); };
const brg = (p, q) => { const r = Math.PI / 180, y = Math.sin((q[1] - p[1]) * r) * Math.cos(q[0] * r), x = Math.cos(p[0] * r) * Math.sin(q[0] * r) - Math.sin(p[0] * r) * Math.cos(q[0] * r) * Math.cos((q[1] - p[1]) * r); return (Math.atan2(y, x) / r + 360) % 360; };
const card = d => PTS[Math.round(((d % 360) + 360) % 360 / 22.5) % 16];
const card8 = d => WIND8[Math.round(((d % 360) + 360) % 360 / 45) % 8];
const gmap = p => "https://www.google.com/maps/search/?api=1&query=" + p[0] + "," + p[1];

// ---- state
const state = Object.assign({ dest: "Port Fitzroy (Kaiaraara Bay)", wind: "SW", swell: "None", sort: "az", pin: null }, store.get("anchor-plan", {}), { open: null });
const save = () => store.set("anchor-plan", { dest: state.dest, wind: state.wind, swell: state.swell, sort: state.sort, pin: state.pin, view: state.view });
const wx = store.get("anchor-wx", {}); // bay name -> {t, h:{...}}

const opts = [...ANCH.map(a => a.n), ...PLACES.map(p => p.n)].sort((a, b) => a.localeCompare(b));
$("dest").innerHTML = '<option value="__pin">Map pin</option>' + opts.map(n => `<option>${esc(n)}</option>`).join("");
const destPos = () => state.dest === "__pin" && state.pin ? state.pin : (ANCH.find(a => a.n === state.dest) || PLACES.find(p => p.n === state.dest) || ANCH[0]).p;
$("winds").innerHTML = ["Any", ...WIND8].map(w => `<button type="button" data-w="${w}">${w}</button>`).join("");
$("swell").innerHTML = ["None", ...WIND8].map(w => `<button type="button" data-w="${w}">${w}</button>`).join("");

const verdict = a => {
  if (a.noAnchor) return { k: "bad", t: "No anchoring" };
  if (state.wind === "Any") return { k: "unk", t: a.sh ? "Shelter " + a.sh : "Check guide" };
  if (!a.set) return { k: "unk", t: "Check guide" };
  return a.set.has(idx(state.wind)) ? { k: "ok", t: "Sheltered" } : { k: "bad", t: "Exposed" };
};
// resolve a CSS colour variable to rgb() (light-dark() values can't be read by the map or 3D code directly)
const cssCache = {};
const cssCol = name => { const k = name + matchMedia("(prefers-color-scheme: dark)").matches; if (cssCache[k]) return cssCache[k]; const el = document.createElement("i"); el.style.color = `var(${name})`; document.body.append(el); const c = getComputedStyle(el).color; el.remove(); return (cssCache[k] = c || "#888"); };
const colour = v => cssCol(v.k === "ok" ? "--ok" : v.k === "bad" ? "--bad" : "--mut");
const rank = r => (r.a.noAnchor || (CAU[r.a.cau]?.lvl === 3) ? 3 : r.v.k === "ok" ? 0 : r.v.k === "unk" ? 1 : 2);

// ---- map
const map = L.map("map", { zoomControl: true, attributionControl: true, worldCopyJump: false });
map.createPane("low").style.zIndex = 150; // under the map tiles: shows only where no tile has loaded
const outline = L.layerGroup().addTo(map);
fetch("coast.json").then(r => r.json()).then(rings => {
  L.polygon(rings.map(r => r.map(([lo, la]) => [la, lo])), { color: "#8a7a45", weight: 1, fillColor: "#efdfa9", fillOpacity: 1, interactive: false, pane: "low" }).addTo(outline);
}).catch(() => {});
L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 17, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(map);
const ring = L.circle(destPos(), { radius: RANGE * 1852, color: "#b0136e", weight: 2, dashArray: "6 5", fill: false, interactive: false }).addTo(map);
const markers = new Map();
for (const a of ANCH) {
  const m = L.circleMarker(a.p, { radius: 8, weight: 2, color: "#fff", fillOpacity: 1 }).addTo(map);
  m.bindTooltip(a.n.replace(/ \(.*\)$/, ""), { direction: "right", offset: [8, 0] });
  m.on("click", () => { state.open = a.n; drawList(); paint(); loadMore(a); document.querySelector(`.row[data-n="${CSS.escape(a.n)}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" }); });
  markers.set(a.n, m);
}
function paint() {
  for (const a of ANCH) { const m = markers.get(a.n), v = verdict(a), sel = state.open === a.n; m.setStyle({ fillColor: colour(v), radius: sel ? 11 : 8, color: sel ? "#10202c" : "#fff" }); if (sel) m.bringToFront(); }
  ring.setLatLng(destPos());
  const z = map.getZoom(); for (const a of ANCH) { const t = markers.get(a.n).getTooltip(); if (z >= 12) markers.get(a.n).openTooltip(); else markers.get(a.n).closeTooltip(); }
}
if (state.view) map.setView(state.view.c, state.view.z); else map.setView(destPos(), 11);
let t = 0; map.on("moveend", () => { state.view = { c: map.getCenter(), z: map.getZoom() }; save(); clearTimeout(t); t = setTimeout(() => { drawList(); paint(); }, 100); });

// ---- list
function nearby() {
  const b = map.getBounds(), d = destPos();
  return ANCH.filter(a => b.contains(a.p)).map(a => ({ a, d: hav(d, a.p), b: brg(d, a.p), v: verdict(a) }))
    .sort((x, y) => state.sort === "best" ? rank(x) - rank(y) || x.d - y.d : x.a.n.localeCompare(y.a.n));
}
const ASH = typeof ASHORE === "object" ? ASHORE : {};
const srcName = a => ({ nrc: "Northland schedule (AYBA/NRC, 2014)", doc: "DOC", trust: "Rotoroa Island Trust", bnz: "Boating NZ" }[a.src] || "Estimate. Check the Akarana handbook");
function row({ a, d, b, v }) {
  const c = CAU[a.cau], open = state.open === a.n, roll = state.swell !== "None" && !a.noAnchor && a.set && !a.set.has(idx(state.swell));
  const tags = `<span class="tag t-${v.k}">${esc(v.t)}</span>${a.g ? `<span class="tag t-unk">Grade ${esc(a.g)}</span>` : ""}${roll ? `<span class="tag t-bad">May roll</span>` : ""}${c ? `<span class="tag t-cau">Caulerpa</span>` : ""}`;
  let det = "";
  if (open) {
    const as = ASH[a.n];
    det = `<div class="det">
    ${c ? `<div class="cau"><b>Caulerpa:</b> ${esc(c.t)}</div>` : ""}
    <dl><dt>Shelter from</dt><dd>${esc(a.sh || "Not in the source")}</dd><dt>Holding</dt><dd>${esc(a.h || "Not in the source")}</dd>
    ${a.note ? `<dt>Notes</dt><dd>${esc(a.note)}</dd>` : ""}${roll ? `<dt>Swell</dt><dd>Open to ${esc(state.swell)}: a ${esc(state.swell)} swell may roll in. Rough guide only.</dd>` : ""}<dt>Source</dt><dd>${esc(srcName(a))}</dd></dl>
    ${a.src === "est" ? `<p class="est">Shelter and holding here are estimates, not from a guide.</p>` : ""}<p class="est">${a.osm ? "Position from OpenStreetMap." : "Position is approximate."}</p>
    <div class="ashore"><b>Ashore</b>${as ? `<ul>${as.items.map(i => `<li>${esc(i)}</li>`).join("")}</ul>${as.v ? "" : `<p class="est">From general knowledge, not checked.</p>`}` : `<p class="est">Nothing recorded for this bay yet.</p>`}</div>
    <div class="btns"><button class="btn fill" data-act="wx" data-n="${esc(a.n)}">Conditions</button><button class="btn" data-act="3d" data-n="${esc(a.n)}">3D view</button><button class="btn" data-act="itin" data-n="${esc(a.n)}">${itin.stops.some(s => s.n === a.n) ? "Add again to itinerary" : "Add to itinerary"}</button><a class="btn" href="${gmap(a.p)}">Google Maps</a>${a.walks ? `<a class="btn" href="${WALKS}">Fitzroy walks</a>` : ""}</div>
    <div class="wx" id="wx-${esc(a.n.replace(/\W/g, ""))}">${wx[a.n] ? wxHtml(a, wx[a.n]) : ""}</div>
    <div class="more" id="more-${esc(a.n.replace(/\W/g, ""))}">${moreHtml(a)}</div></div>`;
  }
  return `<li><button class="row" type="button" data-n="${esc(a.n)}" aria-expanded="${open}"><span class="dot" style="background:${colour(v)}"></span><span class="nm"><b>${esc(a.n)}</b><span>${tags}</span></span><span class="dist">${d < 0.3 ? "Here" : d.toFixed(1) + " nm<br><span style=\"font-weight:400;color:var(--mut)\">" + card(b) + "</span>"}</span></button>${det}</li>`;
}
function drawList() {
  const rows = nearby(), name = state.dest === "__pin" ? "the map pin" : state.dest, ok = rows.filter(r => r.v.k === "ok").length;
  $("rtitle").textContent = rows.length + " bay" + (rows.length === 1 ? "" : "s") + " in view";
  $("rsum").textContent = (state.wind === "Any" ? "" : ok + " sheltered from a " + state.wind + " wind. ") + "Distances from " + name + ".";
  $("list").innerHTML = rows.length ? rows.map(row).join("") : '<li style="padding:14px 2px;color:var(--mut)">No bays in view. Zoom out or move the map.</li>';
  document.querySelectorAll("#winds button").forEach(b => b.setAttribute("aria-pressed", b.dataset.w === state.wind));
  document.querySelectorAll("#swell button").forEach(b => b.setAttribute("aria-pressed", b.dataset.w === state.swell));
  document.querySelectorAll("#sort button").forEach(b => b.setAttribute("aria-pressed", b.dataset.s === state.sort));
  $("dest").value = state.dest;
}

// ---- conditions from Open-Meteo
const arrow = deg => `<span class="arr" style="transform:rotate(${(deg + 180) % 360}deg)" aria-hidden="true">↑</span>`;
async function loadWx(a) {
  const box = document.getElementById("wx-" + a.n.replace(/\W/g, ""));
  if (box) box.innerHTML = '<p class="est">Loading conditions…</p>';
  const [la, lo] = a.p;
  const fu = `https://api.open-meteo.com/v1/forecast?latitude=${la}&longitude=${lo}&hourly=wind_speed_10m,wind_direction_10m,wind_gusts_10m&wind_speed_unit=kn&timezone=GMT&forecast_days=3`;
  const mu = `https://marine-api.open-meteo.com/v1/marine?latitude=${la}&longitude=${lo}&hourly=wave_height,swell_wave_height,swell_wave_direction,swell_wave_period,sea_level_height_msl,ocean_current_velocity,ocean_current_direction&timezone=GMT&forecast_days=3&cell_selection=sea`;
  try {
    const [f, m] = await Promise.all([fetch(fu).then(r => { if (!r.ok) throw 0; return r.json(); }), fetch(mu).then(r => r.ok ? r.json() : null).catch(() => null)]);
    wx[a.n] = { t: Date.now(), f: f.hourly, m: m?.hourly || null };
    for (const k of Object.keys(wx)) if (Date.now() - wx[k].t > 5 * 864e5) delete wx[k];
    store.set("anchor-wx", wx);
  } catch (e) {
    if (box) box.innerHTML = (wx[a.n] ? wxHtml(a, wx[a.n]) : "") + '<p class="est">Couldn\'t load new conditions. You may have no signal.</p>';
    return;
  }
  if (box) box.innerHTML = wxHtml(a, wx[a.n]);
}
function tides(times, lvl) {
  const out = []; for (let i = 1; i < lvl.length - 1; i++) { const p = lvl[i - 1], c = lvl[i], n = lvl[i + 1]; if (c == null || p == null || n == null) continue;
    if (c > p && c >= n) out.push(["High", times[i], c]); else if (c < p && c <= n) out.push(["Low", times[i], c]); } return out;
}
function wxHtml(a, w) {
  const f = w.f, m = w.m, now = Date.now(), age = Math.round((now - w.t) / 36e5);
  const T = f.time.map(s => new Date(s + ":00Z").getTime());
  let i0 = T.findIndex(x => x >= now - 18e5); if (i0 < 0) i0 = T.length - 1;
  const dayFmt = new Intl.DateTimeFormat("en-NZ", { weekday: "short", hour: "numeric", timeZone: "Pacific/Auckland" });
  const cur = `<p class="now"><b>${f.time[i0] ? "Now" : "Last"}:</b> wind ${card8(f.wind_direction_10m[i0])} ${Math.round(f.wind_speed_10m[i0])} kn, gusts ${Math.round(f.wind_gusts_10m[i0])}${m && m.swell_wave_height?.[i0] != null ? ` · swell ${m.swell_wave_height[i0].toFixed(1)} m from ${card8(m.swell_wave_direction[i0])}, ${Math.round(m.swell_wave_period[i0])} s` : ""}</p>
    <button class="lnk" data-act="use" data-n="${esc(a.n)}" data-w="${card8(f.wind_direction_10m[i0])}" data-s="${m && m.swell_wave_height?.[i0] > 0.3 ? card8(m.swell_wave_direction[i0]) : "None"}">Use this wind${m ? " and swell" : ""} for the shelter check</button>`;
  let rows = ""; for (let i = i0; i < T.length && i < i0 + 48; i += 3) {
    rows += `<tr><td>${dayFmt.format(T[i])}</td><td>${arrow(f.wind_direction_10m[i])} ${card8(f.wind_direction_10m[i])} ${Math.round(f.wind_speed_10m[i])}</td><td>${Math.round(f.wind_gusts_10m[i])}</td>${m ? `<td>${m.wave_height?.[i]?.toFixed(1) ?? "–"}</td><td>${m.swell_wave_height?.[i] != null ? m.swell_wave_height[i].toFixed(1) + " " + card8(m.swell_wave_direction[i]) + " " + Math.round(m.swell_wave_period[i]) + "s" : "–"}</td><td>${m.ocean_current_velocity?.[i] != null ? (m.ocean_current_velocity[i] / 1.852).toFixed(1) + " kn " + card8(m.ocean_current_direction[i]) : "–"}</td>` : ""}</tr>`;
  }
  let tide = "";
  if (m?.sea_level_height_msl?.some(x => x != null)) {
    const tt = tides(m.time, m.sea_level_height_msl).filter(x => new Date(x[1] + ":00Z").getTime() >= now - 36e5).slice(0, 6);
    tide = `<p class="now"><b>Tides (indicative):</b> ${tt.map(([k, s, h]) => `${k} ${dayFmt.format(new Date(s + ":00Z"))} (${h.toFixed(1)} m)`).join(" · ") || "no turning points in range"}</p><p class="est">From an 8 km model grid: times can be well out inside harbours. Check LINZ tide tables.</p>`;
  }
  return cur + tide + `<div class="scroll"><table><thead><tr><th>Time</th><th>Wind kn</th><th>Gust</th>${m ? "<th>Waves m</th><th>Swell</th><th>Current</th>" : ""}</tr></thead><tbody>${rows}</tbody></table></div>
    <p class="est">Loaded ${age < 1 ? "just now" : age + " h ago"}${age >= 6 ? " — tap Conditions again for a fresh forecast" : ""}. Wind direction is where it blows from. Data: Open-Meteo.</p>`;
}

// ---- events
$("dest").addEventListener("change", e => { state.dest = e.target.value; const a = ANCH.find(x => x.n === state.dest); state.open = a ? a.n : null; map.setView(destPos(), a ? 13 : 11); save(); paint(); drawList(); if (a) { loadMore(a); setTimeout(() => document.querySelector(`.row[data-n="${CSS.escape(a.n)}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" }), 400); } });
$("winds").addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; state.wind = b.dataset.w; save(); paint(); drawList(); });
$("swell").addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; state.swell = b.dataset.w; save(); drawList(); });
$("sort").addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; state.sort = b.dataset.s; save(); drawList(); });
$("pinhere").addEventListener("click", () => { const c = map.getCenter(); state.pin = [+c.lat.toFixed(4), +c.lng.toFixed(4)]; state.dest = "__pin"; save(); paint(); drawList(); });
$("list").addEventListener("click", e => {
  const act = e.target.closest("[data-act]");
  if (act) { const a = ANCH.find(x => x.n === act.dataset.n); if (!a) return;
    if (act.dataset.act === "wx") loadWx(a);
    else if (act.dataset.act === "3d") open3d(a);
    else if (act.dataset.act === "more") loadMore(a, true);
    else if (act.dataset.act === "itin") { addToItin(a); act.textContent = "Added (stop " + itin.stops.length + ")"; }
    else if (act.dataset.act === "use") { state.wind = act.dataset.w; state.swell = act.dataset.s; save(); paint(); drawList(); }
    return; }
  const b = e.target.closest(".row"); if (!b) return;
  state.open = state.open === b.dataset.n ? null : b.dataset.n; paint(); drawList();
  const oa = ANCH.find(x => x.n === state.open); if (oa) loadMore(oa);
});


// ---- more about a bay when online: photos (Wikimedia Commons), OpenStreetMap features, Wikipedia
const more = store.get("anchor-more", {});
const OVERPASS = ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter"];
const strip = s => String(s || "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
async function overpass(q) {
  for (const u of OVERPASS) { try { const r = await fetch(u, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: "data=" + encodeURIComponent(q) }); if (r.ok) { const j = await r.json(); if (j.elements) return j; } } catch (e) {} }
  throw new Error("overpass");
}
const SEA = { rock: "Rock", wreck: "Wreck", obstruction: "Obstruction", reef: "Reef", mooring: "Mooring", buoy_cardinal: "Cardinal buoy", buoy_lateral: "Lateral buoy", beacon_cardinal: "Cardinal beacon", beacon_lateral: "Lateral beacon", beacon_isolated_danger: "Isolated danger beacon", buoy_isolated_danger: "Isolated danger buoy", light_minor: "Light", light_major: "Light", cable_submarine: "Submarine cable", pipeline_submarine: "Submarine pipeline", restricted_area: "Restricted area", anchorage: "Charted anchorage", harbour: "Harbour" };
const AMEN = { toilets: "Toilets", drinking_water: "Drinking water", shower: "Showers", cafe: "Cafe", restaurant: "Restaurant", pub: "Pub", fuel: "Fuel", bbq: "Barbecue", shelter: "Shelter", waste_disposal: "Rubbish bins", recycling: "Recycling", ferry_terminal: "Ferry terminal" };
async function loadMore(a, force) {
  const k = a.n, old = more[k];
  if (!force && old && Date.now() - old.t < 14 * 864e5) return;
  if (!navigator.onLine) return;
  more[k] = Object.assign({}, old || {}, { busy: true }); refreshMore(a);
  const [la, lo] = a.p, res = { t: Date.now() };
  const commons = fetch(`https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*&generator=geosearch&ggscoord=${la}|${lo}&ggsradius=2000&ggslimit=15&ggsnamespace=6&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=480`).then(r => r.json()).then(j => {
    const ps = Object.values(j.query?.pages || {}).map(p => { const i = p.imageinfo?.[0]; if (!i?.thumburl || !/\.(jpe?g|png)$/i.test(p.title || "")) return null; const m = i.extmetadata || {};
      return { src: i.thumburl, page: i.descriptionurl, by: strip(m.Artist?.value).slice(0, 60), lic: strip(m.LicenseShortName?.value), what: strip(m.ImageDescription?.value).slice(0, 90) || p.title.replace(/^File:|\.[a-z]+$/gi, "") }; }).filter(Boolean);
    res.photos = ps.slice(0, 6); }).catch(() => { res.photos = old?.photos; });
  const wiki = fetch(`https://en.wikipedia.org/w/api.php?action=query&format=json&origin=*&generator=geosearch&ggscoord=${la}|${lo}&ggsradius=8000&ggslimit=6&prop=extracts|info&exintro=1&explaintext=1&exsentences=2&inprop=url`).then(r => r.json()).then(j => {
    res.wiki = Object.values(j.query?.pages || {}).sort((x, y) => (x.index || 0) - (y.index || 0)).map(p => ({ t: p.title, x: strip(p.extract).slice(0, 320), u: p.fullurl })).filter(w => w.x); }).catch(() => { res.wiki = old?.wiki; });
  const q = `[out:json][timeout:25];(way(around:2500,${la},${lo})["highway"~"^(path|footway|track|bridleway)$"]["name"];relation(around:3500,${la},${lo})["route"="hiking"];nwr(around:2500,${la},${lo})["tourism"~"^(viewpoint|attraction|camp_site|museum|picnic_site|information)$"]["name"];nwr(around:2500,${la},${lo})["historic"]["name"];nwr(around:1500,${la},${lo})["amenity"~"^(toilets|drinking_water|shower|cafe|restaurant|pub|fuel|bbq|shelter|waste_disposal|recycling|ferry_terminal)$"];nwr(around:1500,${la},${lo})["shop"];nwr(around:1500,${la},${lo})["man_made"~"^(pier|jetty)$"];nwr(around:1500,${la},${lo})["leisure"="slipway"];nwr(around:2000,${la},${lo})["seamark:type"];nwr(around:2000,${la},${lo})["natural"="reef"];);out center tags;`;
  const osm = overpass(q).then(j => {
    const g = { walks: [], sights: [], fac: [], haz: [], moor: 0 }, seen = new Set();
    for (const e of j.elements) { const t = e.tags || {}, c = e.center || { lat: e.lat, lon: e.lon }; if (c.lat == null) continue;
      const p = [c.lat, c.lon], d = hav(a.p, p), w = card8(brg(a.p, p)), item = (name, kind) => ({ name, kind, d: +d.toFixed(1), w });
      const st = t["seamark:type"];
      if (st === "mooring") { g.moor++; continue; }
      if (st || t.natural === "reef") { const kind = SEA[st] || (t.natural === "reef" ? "Reef" : st.replace(/_/g, " ")); const extra = [t["seamark:rock:water_level"] || t["seamark:wreck:water_level"] || t["seamark:obstruction:water_level"], t["seamark:wreck:category"]].filter(Boolean).join(", ").replace(/_/g, " ");
        const key = kind + (t.name || "") + Math.round(d * 10); if (!seen.has(key)) { seen.add(key); g.haz.push(item((t.name || t["seamark:name"] || kind) + (extra ? " (" + extra + ")" : ""), kind)); } continue; }
      if (t.route === "hiking" || t.highway) { const nm = t.name; if (nm && !seen.has("w" + nm)) { seen.add("w" + nm); g.walks.push(Object.assign(item(nm, t.route ? "Walking route" : ({ path: "Track", footway: "Path", track: "Farm track", bridleway: "Bridle track" }[t.highway] || "Track")), { op: t.operator || "" })); } continue; }
      if (t.tourism || t.historic) { const nm = t.name; if (nm && !seen.has("s" + nm)) { seen.add("s" + nm); g.sights.push(item(nm, t.historic ? "Historic: " + t.historic.replace(/_/g, " ") : t.tourism.replace(/_/g, " "))); } continue; }
      const kind = AMEN[t.amenity] || (t.shop ? "Shop" + (t.shop !== "yes" ? " (" + t.shop.replace(/_/g, " ") + ")" : "") : t.man_made ? (t.man_made === "pier" ? "Wharf" : "Jetty") : t.leisure === "slipway" ? "Boat ramp" : "");
      if (kind) { const key = kind + (t.name || "") + Math.round(d * 5); if (!seen.has(key)) { seen.add(key); g.fac.push(item(t.name ? t.name + " · " + kind : kind, kind)); } } }
    for (const k2 of ["walks", "sights", "fac", "haz"]) g[k2].sort((x, y) => x.d - y.d), g[k2] = g[k2].slice(0, 12);
    res.osm = g; }).catch(() => { res.osm = old?.osm; res.osmFail = true; });
  await Promise.all([commons, wiki, osm]);
  more[k] = res; for (const n of Object.keys(more)) if (Date.now() - (more[n].t || 0) > 60 * 864e5) delete more[n];
  store.set("anchor-more", more); refreshMore(a);
}
function moreHtml(a) {
  const m = more[a.n];
  if (!m) return navigator.onLine ? '<p class="est">Loading photos and local detail…</p>' : '<p class="est">Open this bay once with signal to load photos and local detail.</p>';
  if (m.busy && !m.t) return '<p class="est">Loading photos and local detail…</p>';
  const li = (x) => `<li>${esc(x.name)} <span class="est">· ${esc(x.kind && !x.name.includes(x.kind) ? x.kind + " · " : "")}${x.d < 0.1 ? "here" : x.d + " nm " + x.w}</span></li>`;
  const sec = (h, arr, note) => arr?.length ? `<h4>${h}</h4><ul class="mlist">${arr.map(li).join("")}</ul>${note ? `<p class="est">${note}</p>` : ""}` : "";
  const o = m.osm || {};
  let h = "";
  if (m.photos?.length) h += `<h4>Photos taken nearby</h4><div class="photos">${m.photos.map(p => `<figure><a href="${esc(p.page)}"><img loading="lazy" src="${esc(p.src)}" alt="${esc(p.what)}"></a><figcaption>${esc(p.what)}<br><span class="est">${esc(p.by || "Unknown")} · ${esc(p.lic || "see licence")} · Wikimedia Commons</span></figcaption></figure>`).join("")}</div><p class="est">Photos taken within about 1 nm; they may show the area rather than this exact bay.</p>`;
  else if (m.t) h += '<p class="est">No freely licensed photos found near this bay.</p>';
  h += sec("Walks and tracks", o.walks, "Named tracks within about 1.5 nm, from OpenStreetMap. Check DOC for closures before you go.");
  h += sec("Things to see", o.sights);
  h += sec("Facilities ashore", o.fac);
  h += sec("Hazards and marks nearby", o.haz, "From OpenStreetMap and OpenSeaMap, which are incomplete. Your chart is the authority.");
  if (o.moor) h += `<p>${o.moor} mooring${o.moor > 1 ? "s" : ""} mapped within about 1 nm.</p>`;
  if (m.osmFail && !m.osm) h += '<p class="est">The OpenStreetMap service didn\'t answer; tap Refresh details to try again.</p>';
  if (m.wiki?.length) h += `<h4>Read about the area</h4>${m.wiki.map(w => `<p><a href="${esc(w.u)}">${esc(w.t)}</a>: ${esc(w.x)}</p>`).join("")}<p class="est">From Wikipedia.</p>`;
  h += `<p class="est">Loaded ${new Date(m.t).toLocaleDateString("en-NZ", { day: "numeric", month: "short" })}. ${m.busy ? "Refreshing…" : `<button class="lnk" data-act="more" data-n="${esc(a.n)}">Refresh details</button>`}</p>`;
  return h;
}
function refreshMore(a) { const el = document.getElementById("more-" + a.n.replace(/\W/g, "")); if (el) el.innerHTML = moreHtml(a); }

// ---- itinerary
const HOME = "Westhaven Marina";
const itin = Object.assign({ start: "", speed: 6, stops: [], from: HOME, to: HOME }, store.get("anchor-itin", {}));
const saveItin = () => store.set("anchor-itin", itin);
const route = L.polyline([], { color: "#b0136e", weight: 3, opacity: 0.8, dashArray: "2 6", interactive: false }).addTo(map);
const bayBy = n => ANCH.find(x => x.n === n) || PLACES.find(x => x.n === n);
if (!bayBy(itin.from)) itin.from = HOME; if (!bayBy(itin.to)) itin.to = HOME;
{ const opts = [...PLACES.map(p => p.n), ...ANCH.map(a => a.n)].filter((n, i, a) => a.indexOf(n) === i).sort((x, y) => x === HOME ? -1 : y === HOME ? 1 : x.localeCompare(y));
  for (const id of ["itfrom", "itto"]) $(id).innerHTML = opts.map(n => `<option>${esc(n)}</option>`).join(""); }
const legHtml = (a, b) => { const d = hav(a.p, b.p) * 1.2, h = d / Math.max(1, itin.speed);
  return [d, `<li class="leg">↓ about ${d.toFixed(0)} nm ${card8(brg(a.p, b.p))}, roughly ${h < 1 ? Math.round(h * 60) + " min" : Math.floor(h) + " h " + String(Math.round((h % 1) * 60)).padStart(2, "0")} at ${itin.speed} kn</li>`]; };
const addDays = (s, n) => { const [y, m, d] = s.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };
const fmtDay = s => { const [y, m, d] = s.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString("en-NZ", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }); };
const itinWx = store.get("anchor-itinwx", {});
function nightWx(stop, date) {
  const w = itinWx[stop.n]; if (!w || !date) return null;
  const f = w.f, idxs = []; for (let i = 0; i < f.time.length; i++) { const t = new Date(f.time[i] + ":00Z"), local = new Date(t.toLocaleString("en-US", { timeZone: "Pacific/Auckland" })), ds = local.getFullYear() + "-" + String(local.getMonth() + 1).padStart(2, "0") + "-" + String(local.getDate()).padStart(2, "0"), hr = local.getHours();
    if ((ds === date && hr >= 18) || (ds === addDays(date, 1) && hr <= 7)) idxs.push(i); }
  if (!idxs.length) return null;
  let sx = 0, sy = 0, mx = 0, mg = 0; for (const i of idxs) { const r = f.wind_direction_10m[i] * Math.PI / 180, s = f.wind_speed_10m[i]; sx += Math.sin(r) * s; sy += Math.cos(r) * s; mx = Math.max(mx, s); mg = Math.max(mg, f.wind_gusts_10m[i]); }
  const dir = (Math.atan2(sx, sy) * 180 / Math.PI + 360) % 360;
  let sw = null; if (w.m?.swell_wave_height) { const mi = idxs.filter(i => w.m.swell_wave_height[i] != null); if (mi.length) { const hs = Math.max(...mi.map(i => w.m.swell_wave_height[i])), sd = w.m.swell_wave_direction[mi[0]]; sw = { h: hs, d: sd }; } }
  return { dir, mx, mg, sw };
}
async function loadItinWx() {
  $("itwx").disabled = true; $("itwx").textContent = "Loading forecasts…";
  for (const s of itin.stops) { const b = bayBy(s.n); if (!b) continue;
    try { const [la, lo] = b.p;
      const f = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${la}&longitude=${lo}&hourly=wind_speed_10m,wind_direction_10m,wind_gusts_10m&wind_speed_unit=kn&timezone=GMT&forecast_days=16`).then(r => r.json());
      const m = await fetch(`https://marine-api.open-meteo.com/v1/marine?latitude=${la}&longitude=${lo}&hourly=swell_wave_height,swell_wave_direction&timezone=GMT&forecast_days=8&cell_selection=sea`).then(r => r.ok ? r.json() : null).catch(() => null);
      itinWx[s.n] = { t: Date.now(), f: f.hourly, m: m?.hourly || null }; } catch (e) {} }
  store.set("anchor-itinwx", itinWx); $("itwx").disabled = false; $("itwx").textContent = "Check forecast for each night"; drawItin();
}
function drawItin() {
  $("itstart").value = itin.start; $("itspeed").value = itin.speed; $("itfrom").value = itin.from; $("itto").value = itin.to;
  const S = itin.stops, A = bayBy(itin.from), Z = bayBy(itin.to);
  route.setLatLngs(S.length ? [A, ...S.map(s => bayBy(s.n)), Z].filter(Boolean).map(b => b.p) : []);
  if (!S.length) { $("itlist").innerHTML = '<li class="est">Open a bay and tap <b>Add to itinerary</b>. Add as many stops as you like, then set the nights at each.</li>'; $("itsum").textContent = ""; return; }
  let day = itin.start, total = 0, html = A ? `<li class="stop end"><b>Set off from ${esc(A.n)}</b>${day ? ` <span class="est">${fmtDay(day)}</span>` : ""}</li>` : "";
  S.forEach((s, i) => { const b = bayBy(s.n), prev = i ? bayBy(S[i - 1].n) : A;
    if (prev && b) { const [d, lh] = legHtml(prev, b); total += d; html += lh; }
    let nights = "";
    for (let k = 0; k < s.nights; k++) { const date = day ? addDays(day, k) : null, nw = nightWx(s, date);
      let v = ""; if (nw && b?.set !== undefined) { const shel = b.set ? b.set.has(Math.round(nw.dir / 22.5) % 16) : null, roll = nw.sw && nw.sw.h > 0.4 && b.set && !b.set.has(Math.round(nw.sw.d / 22.5) % 16);
        v = ` · <span class="tag t-${shel === true ? "ok" : shel === false ? "bad" : "unk"}">${shel === true ? "Sheltered" : shel === false ? "Exposed" : "Check guide"}</span> ${card8(nw.dir)} ${Math.round(nw.mx)} kn, gusts ${Math.round(nw.mg)}${nw.sw ? `, swell ${nw.sw.h.toFixed(1)} m ${card8(nw.sw.d)}` : ""}${roll ? ' <span class="tag t-bad">May roll</span>' : ""}`; }
      else if (date && itinWx[s.n]) v = ' · <span class="est">no forecast yet (forecasts reach about 16 days)</span>';
      nights += `<div class="night">${date ? fmtDay(date) : "Night " + (k + 1)}${v}</div>`; }
    html += `<li class="stop"><div class="sh"><b>${i + 1}. ${esc(s.n)}</b><span class="ctl2"><button data-it="up" data-i="${i}" aria-label="Move up"${i ? "" : " disabled"}>↑</button><button data-it="down" data-i="${i}" aria-label="Move down"${i < S.length - 1 ? "" : " disabled"}>↓</button><button data-it="rm" data-i="${i}" aria-label="Remove ${esc(s.n)}">✕</button></span></div>
      <div class="sh"><span>Nights: <button data-it="minus" data-i="${i}" aria-label="One night fewer">−</button> ${s.nights} <button data-it="plus" data-i="${i}" aria-label="One more night">+</button></span><button class="lnk" data-it="show" data-i="${i}">Show on map</button></div>${nights}</li>`;
    if (day) day = addDays(day, s.nights); });
  const last = bayBy(S[S.length - 1].n);
  if (last && Z) { const [d, lh] = legHtml(last, Z); total += d; html += lh + `<li class="stop end"><b>Back at ${esc(Z.n)}</b>${day ? ` <span class="est">${fmtDay(day)}</span>` : ""}</li>`; }
  $("itlist").innerHTML = html;
  const n = S.reduce((t, s) => t + s.nights, 0);
  $("itsum").textContent = `${S.length} stop${S.length > 1 ? "s" : ""}, ${n} night${n !== 1 ? "s" : ""}, about ${total.toFixed(0)} nm${itin.start ? ", back by " + fmtDay(day) : ""}. Distances are straight lines plus 20%: plan your actual course on the chart.`;
}
$("itlist").addEventListener("click", e => { const b = e.target.closest("[data-it]"); if (!b) return; const i = +b.dataset.i, S = itin.stops;
  if (b.dataset.it === "up" && i > 0) [S[i - 1], S[i]] = [S[i], S[i - 1]];
  else if (b.dataset.it === "down" && i < S.length - 1) [S[i + 1], S[i]] = [S[i], S[i + 1]];
  else if (b.dataset.it === "rm") S.splice(i, 1);
  else if (b.dataset.it === "plus") S[i].nights = Math.min(14, S[i].nights + 1);
  else if (b.dataset.it === "minus") S[i].nights = Math.max(0, S[i].nights - 1);
  else if (b.dataset.it === "show") { const a = bayBy(S[i].n); if (a) { map.setView(a.p, 13); state.open = a.n; paint(); drawList(); $("map").scrollIntoView({ behavior: "smooth" }); } return; }
  saveItin(); drawItin(); });
$("itstart").addEventListener("change", e => { itin.start = e.target.value; saveItin(); drawItin(); });
$("itfrom").addEventListener("change", e => { itin.from = e.target.value; saveItin(); drawItin(); });
$("itto").addEventListener("change", e => { itin.to = e.target.value; saveItin(); drawItin(); });
$("itspeed").addEventListener("change", e => { itin.speed = Math.max(1, Math.min(30, +e.target.value || 6)); saveItin(); drawItin(); });
$("itwx").addEventListener("click", loadItinWx);
$("itclear").addEventListener("click", () => { if (itin.stops.length && $("itclear").dataset.sure !== "1") { $("itclear").dataset.sure = "1"; $("itclear").textContent = "Tap again to clear"; setTimeout(() => { $("itclear").dataset.sure = ""; $("itclear").textContent = "Clear itinerary"; }, 3000); return; } itin.stops = []; saveItin(); drawItin(); $("itclear").dataset.sure = ""; $("itclear").textContent = "Clear itinerary"; });
$("itgpx").addEventListener("click", () => {
  const x = s => String(s).replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";");
  const pts = itin.stops.length ? [bayBy(itin.from), ...itin.stops.map(s => bayBy(s.n)), bayBy(itin.to)].filter(Boolean) : [];
  const g = `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Anchorage planner" xmlns="http://www.topografix.com/GPX/1/1">\n` + pts.map(a => `<wpt lat="${a.p[0]}" lon="${a.p[1]}"><name>${x(a.n)}</name><sym>Anchor</sym></wpt>`).join("\n") + `\n<rte><name>Itinerary</name>\n` + pts.map(a => `<rtept lat="${a.p[0]}" lon="${a.p[1]}"><name>${x(a.n)}</name></rtept>`).join("\n") + "\n</rte>\n</gpx>\n";
  const url = URL.createObjectURL(new Blob([g], { type: "application/gpx+xml" })), link = document.createElement("a"); link.href = url; link.download = "itinerary.gpx"; document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000);
});
function addToItin(a) { itin.stops.push({ n: a.n, nights: 1 }); saveItin(); drawItin(); }

// ---- GPX for Navionics
$("gpx").addEventListener("click", () => {
  const d = destPos(), pts = ANCH.filter(a => hav(d, a.p) <= 25);
  const x = s => String(s).replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";");
  const g = `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Anchorage planner" xmlns="http://www.topografix.com/GPX/1/1">\n` + pts.map(a =>
    `<wpt lat="${a.p[0]}" lon="${a.p[1]}"><name>${x(a.n)}</name><desc>${x([a.noAnchor ? "No anchoring" : "", a.sh ? "Shelter from " + a.sh : "", a.h ? "Holding " + a.h : "", a.cau ? "Caulerpa rules" : "", "Approx position"].filter(Boolean).join(". "))}</desc><sym>Anchor</sym></wpt>`).join("\n") + "\n</gpx>\n";
  const url = URL.createObjectURL(new Blob([g], { type: "application/gpx+xml" })), link = document.createElement("a");
  link.href = url; link.download = "anchorages.gpx"; document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000);
  $("gpxnote").textContent = `Saved ${pts.length} bays within 25 nm of ${state.dest === "__pin" ? "the map pin" : state.dest}. Open the file with Navionics to import them.`;
});

// ---- 3D terrain view from elevation tiles
let three = null, raf = 0;
const LIB3 = "https://cdn.jsdelivr.net/npm/three@0.128.0/build/three.min.js", LIBOC = "https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/controls/OrbitControls.js";
function loadScript(src) { return new Promise((ok, bad) => { const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = bad; document.head.append(s); }); }
const tileXY = (la, lo, z) => { const n = 2 ** z, x = (lo + 180) / 360 * n, r = la * Math.PI / 180, y = (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n; return [x, y]; };
function getTile(z, x, y) {
  return new Promise((ok, bad) => { const img = new Image(); img.crossOrigin = "anonymous"; img.onload = () => ok(img); img.onerror = bad; img.src = `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`; });
}
async function open3d(a) {
  $("v3d").classList.add("on"); $("v3dt").textContent = "3D: " + a.n; $("v3dmsg").textContent = "Loading terrain…";
  try {
    if (!window.THREE) { await loadScript(LIB3); await loadScript(LIBOC); }
    const Z = 12, [fx, fy] = tileXY(a.p[0], a.p[1], Z), tx = Math.floor(fx), ty = Math.floor(fy);
    const N = 3, cv = document.createElement("canvas"); cv.width = cv.height = 256 * N; const cx = cv.getContext("2d", { willReadFrequently: true });
    await Promise.all([...Array(N * N)].map(async (_, k) => { const i = k % N, j = Math.floor(k / N); const img = await getTile(Z, tx - 1 + i, ty - 1 + j); cx.drawImage(img, i * 256, j * 256); }));
    const px = cx.getImageData(0, 0, cv.width, cv.height).data, G = 192, step = cv.width / G, H = new Float32Array(G * G);
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) { const o = ((Math.floor(j * step) * cv.width) + Math.floor(i * step)) * 4; let h = px[o] * 256 + px[o + 1] + px[o + 2] / 256 - 32768; if (h > 700 || h < -500) h = NaN; H[j * G + i] = h; }
    for (let k = 0; k < H.length; k++) if (isNaN(H[k])) { const n = [H[k - 1], H[k + 1], H[k - G], H[k + G]].filter(v => v != null && !isNaN(v)); H[k] = n.length ? n.reduce((s, v) => s + v, 0) / n.length : 0; }
    for (let j = 1; j < G - 1; j++) for (let i = 1; i < G - 1; i++) { const k = j * G + i, nb = [H[k - 1], H[k + 1], H[k - G], H[k + G]], m = Math.max(...nb); if (H[k] > m + 60) H[k] = nb.reduce((s, x) => s + x, 0) / 4; } const lat = a.p[0] * Math.PI / 180, km = 40075 * Math.cos(lat) / 2 ** Z * N, ex = 2.2;
    const uv = p => { const [x, y] = tileXY(p[0], p[1], Z); return [(x - (tx - 1)) / N, (y - (ty - 1)) / N]; };
    const pins = ANCH.map(b => { const [pu, pv] = uv(b.p); return { b, u: pu, v: pv }; }).filter(o => o.u > 0.02 && o.u < 0.98 && o.v > 0.02 && o.v < 0.98);
    build3d(H, G, km, ex, ...uv(a.p), a, pins);
    $("v3dmsg").textContent = "Drag to turn, pinch to zoom. Tap a pin to jump there. Height ×" + ex + ".";
    const nw = tile2ll(tx - 1, ty - 1, Z), se = tile2ll(tx + 2, ty + 2, Z);
    load3dExtras(`${tx},${ty}`, [se[0], nw[1], nw[0], se[1]], uv, three);
  } catch (e) { $("v3dmsg").textContent = "Couldn't load the terrain. You need signal the first time you open the 3D view for an area."; }
}
const tile2ll = (x, y, z) => { const n = 2 ** z, lo = x / n * 360 - 180, la = Math.atan(Math.sinh(Math.PI * (1 - 2 * y / n))) * 180 / Math.PI; return [la, lo]; };
// ---- walking tracks and points of interest for the 3D area, from OpenStreetMap; kept on the phone for offline use
const X3 = store.get("anchor-3dx", {});
const POIK = { viewpoint: "Viewpoint", attraction: "Attraction", camp_site: "Campsite", museum: "Museum", picnic_site: "Picnic site", information: "Information", peak: "Summit", beach: "Beach", waterfall: "Waterfall", cave_entrance: "Cave", hut: "Hut", wilderness_hut: "Hut" };
async function fetch3dExtras(bb) {
  const b = bb.map(x => x.toFixed(4)).join(",");
  const q = `[out:json][timeout:40];(way["highway"~"^(path|footway|track|bridleway|steps)$"]["footway"!~"^(sidewalk|crossing)$"]["access"!~"^(private|no)$"](${b}););out geom 2500;(nwr["tourism"~"^(viewpoint|attraction|camp_site|museum|picnic_site|wilderness_hut)$"](${b});nwr["historic"]["name"](${b});node["natural"~"^(peak|cave_entrance)$"]["name"](${b});nwr["natural"="beach"]["name"](${b});nwr["waterway"="waterfall"]["name"](${b}););out center tags 400;`;
  const j = await overpass(q), tr = [], po = [], seen = new Set();
  for (const e of j.elements) { const t = e.tags || {};
    if (e.type === "way" && e.geometry && t.highway) { const g = []; let last = null;
      for (const p of e.geometry) { const q2 = [+p.lat.toFixed(5), +p.lon.toFixed(5)]; if (!last || hav(last, q2) > 0.012) { g.push(q2); last = q2; } }
      const end = e.geometry[e.geometry.length - 1], ep = [+end.lat.toFixed(5), +end.lon.toFixed(5)]; if (g[g.length - 1] !== last || last[0] !== ep[0] || last[1] !== ep[1]) g.push(ep);
      if (g.length > 1) tr.push({ n: t.name || "", g }); continue; }
    const c = e.center || { lat: e.lat, lon: e.lon }; if (c.lat == null) continue;
    const kind = t.historic ? "Historic: " + t.historic.replace(/_/g, " ") : POIK[t.tourism] || POIK[t.natural] || (t.waterway === "waterfall" ? "Waterfall" : "Point of interest");
    const name = t.name || kind, key = name + Math.round(c.lat * 500) + Math.round(c.lon * 500); if (seen.has(key)) continue; seen.add(key);
    po.push({ n: name, k: kind, p: [+c.lat.toFixed(5), +c.lon.toFixed(5)], e: t.ele ? Math.round(+t.ele) || null : null }); }
  return { t: Date.now(), tr, po };
}
async function load3dExtras(key, bb, uv, owner) {
  let d = X3[key];
  if ((!d || Date.now() - d.t > 30 * 864e5) && navigator.onLine) { $("v3dkey").textContent = "Loading tracks and points of interest…";
    try { d = await fetch3dExtras(bb); X3[key] = d; const ks = Object.keys(X3).sort((p, q) => X3[q].t - X3[p].t); for (const k of ks.slice(8)) delete X3[k]; store.set("anchor-3dx", X3); if (!store.get("anchor-3dx", {})[key]) { for (const k of ks.slice(3)) delete X3[k]; store.set("anchor-3dx", X3); } }
    catch (e) { if (!d) { if (three === owner) $("v3dkey").textContent = "Couldn't load tracks and points of interest. Reopen the 3D view to try again."; return; } } }
  if (three !== owner) return;
  if (!d) { $("v3dkey").textContent = "Open this 3D view once with signal to see tracks and points of interest."; return; }
  addExtras(d, uv);
}
function addExtras(d, uv) {
  const T = three, { km, G, H, ex } = T;
  const hB = (pu, pv) => { const x = Math.min(G - 1.001, Math.max(0, pu * (G - 1))), y = Math.min(G - 1.001, Math.max(0, pv * (G - 1))), i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, h = (a, b) => Math.max(0, H[b * G + a]);
    return ((h(i, j) * (1 - fx) + h(i + 1, j) * fx) * (1 - fy) + (h(i, j + 1) * (1 - fx) + h(i + 1, j + 1) * fx) * fy) / 1000 * ex; };
  const inside = (u, v) => u > 0 && u < 1 && v > 0 && v < 1, W = 0.035, lift = 0.012;
  const vs = [], ls = [];
  for (const t of d.tr) { const pts = t.g.map(p => uv(p)); 
    for (let k = 0; k < pts.length - 1; k++) { const [u1, v1] = pts[k], [u2, v2] = pts[k + 1]; if (!inside(u1, v1) || !inside(u2, v2)) continue;
      const steps = Math.max(1, Math.ceil(Math.hypot(u2 - u1, v2 - v1) * km / 0.06));
      for (let m = 0; m < steps; m++) { const a0 = m / steps, a1 = (m + 1) / steps, ua = u1 + (u2 - u1) * a0, va = v1 + (v2 - v1) * a0, ub = u1 + (u2 - u1) * a1, vb = v1 + (v2 - v1) * a1;
        const xa = (ua - 0.5) * km, za = (va - 0.5) * km, xb = (ub - 0.5) * km, zb = (vb - 0.5) * km, ya = hB(ua, va) + lift, yb = hB(ub, vb) + lift;
        const dx = xb - xa, dz = zb - za, L2 = Math.hypot(dx, dz) || 1, nx = -dz / L2 * W / 2, nz = dx / L2 * W / 2;
        vs.push(xa + nx, ya, za + nz, xa - nx, ya, za - nz, xb + nx, yb, zb + nz, xa - nx, ya, za - nz, xb - nx, yb, zb - nz, xb + nx, yb, zb + nz);
        ls.push(xa, ya + 0.004, za, xb, yb + 0.004, zb); } } }
  const tc = new THREE.Color(cssCol("--trail")), pc = new THREE.Color(cssCol("--poi"));
  const grp = new THREE.Group();
  if (vs.length) { const g1 = new THREE.BufferGeometry(); g1.setAttribute("position", new THREE.Float32BufferAttribute(vs, 3));
    grp.add(new THREE.Mesh(g1, new THREE.MeshBasicMaterial({ color: tc, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })));
    const g2 = new THREE.BufferGeometry(); g2.setAttribute("position", new THREE.Float32BufferAttribute(ls, 3)); grp.add(new THREE.LineSegments(g2, new THREE.LineBasicMaterial({ color: tc }))); }
  const dot = new THREE.SphereGeometry(0.09, 12, 8), stem = new THREE.CylinderGeometry(0.012, 0.012, 0.22, 6), pm = new THREE.MeshBasicMaterial({ color: pc });
  let np = 0;
  for (const o of d.po) { const [u, v] = uv(o.p); if (!inside(u, v)) continue; const x = (u - 0.5) * km, z = (v - 0.5) * km, y = hB(u, v);
    const m1 = new THREE.Mesh(dot, pm); m1.position.set(x, y + 0.24, z); const m2 = new THREE.Mesh(stem, pm); m2.position.set(x, y + 0.11, z); grp.add(m1, m2);
    T.addLabel({ poi: o, pos: new THREE.Vector3(x, y + 0.34, z) }); np++; }
  T.scene.add(grp); T.extras = grp; T.showX = true; $("v3dx").hidden = false; $("v3dx").setAttribute("aria-pressed", "true");
  const nt = d.tr.length;
  $("v3dkey").innerHTML = nt || np ? `<span class="kt"></span> Walking tracks (${nt}) <span class="kp"></span> Points of interest (${np}) <span class="est">· OpenStreetMap, loaded ${new Date(d.t).toLocaleDateString("en-NZ", { day: "numeric", month: "short" })}</span>` : "No mapped tracks or points of interest in this area.";
}
function build3d(H, G, km, ex, u, v, a, pins) {
  cancelAnimationFrame(raf); const c = $("v3dc"); c.width = c.clientWidth * devicePixelRatio; c.height = c.clientHeight * devicePixelRatio;
  if (three) three.r.dispose();
  const r = new THREE.WebGLRenderer({ canvas: c, antialias: true }); r.setPixelRatio(devicePixelRatio); r.setSize(c.clientWidth, c.clientHeight, false);
  const dark = matchMedia("(prefers-color-scheme: dark)").matches;
  const scene = new THREE.Scene(); scene.background = new THREE.Color(dark ? 0x0b1620 : 0xdcecf6);
  const cam = new THREE.PerspectiveCamera(45, c.clientWidth / c.clientHeight, 0.05, 200);
  const geo = new THREE.PlaneGeometry(km, km, G - 1, G - 1); geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position, col = new Float32Array(pos.count * 3), cl = new THREE.Color();
  for (let k = 0; k < pos.count; k++) { const h = H[k]; pos.setY(k, (h > 0 ? h : Math.max(h, -60) * 0.3) / 1000 * ex);
    if (h <= 1.5) cl.setRGB(dark ? 0.1 : 0.55, dark ? 0.25 : 0.75, dark ? 0.4 : 0.9).lerp(new THREE.Color(dark ? 0x081420 : 0x3d7fb0), Math.min(1, -h / 60));
    else if (h < 6) cl.setRGB(0.93, 0.87, 0.66); else { const t = Math.min(1, h / 600); cl.setRGB(0.32 + 0.3 * t, 0.5 - 0.1 * t, 0.28 + 0.1 * t); }
    col.set([cl.r, cl.g, cl.b], k * 3); }
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3)); geo.computeVertexNormals();
  scene.add(new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true })));
  scene.add(new THREE.AmbientLight(0xffffff, 0.55)); const sun = new THREE.DirectionalLight(0xffffff, 0.8); sun.position.set(-5, 8, -3); scene.add(sun);
  const bx = (u - 0.5) * km, bz = (v - 0.5) * km;
  const hAt = (pu, pv) => { const i = Math.min(G - 1, Math.max(0, Math.round(pu * (G - 1)))), j = Math.min(G - 1, Math.max(0, Math.round(pv * (G - 1)))); return Math.max(0, H[j * G + i]) / 1000 * ex; };
  const cone = new THREE.ConeGeometry(0.1, 0.42, 12), pinObjs = [];
  for (const o of pins) { const sel = o.b.n === a.n, m = new THREE.Mesh(sel ? new THREE.ConeGeometry(0.14, 0.6, 16) : cone, new THREE.MeshBasicMaterial({ color: sel ? 0xb0136e : colour(verdict(o.b)) }));
    const px = (o.u - 0.5) * km, pz = (o.v - 0.5) * km, py = hAt(o.u, o.v); m.rotation.x = Math.PI; m.position.set(px, py + (sel ? 0.36 : 0.26), pz); scene.add(m); pinObjs.push({ b: o.b, pos: new THREE.Vector3(px, py + 0.5, pz), sel }); }
  const lab = $("v3dlab"); lab.innerHTML = pinObjs.map((p, i) => `<button type="button" data-i="${i}" class="${p.sel ? "sel" : ""}">${esc(p.b.n.replace(/ \(.*\)$/, ""))}</button>`).join("");
  const labs = [...lab.children];
  const addLabel = o => { const el = document.createElement("button"); el.type = "button"; el.className = "poi"; el.dataset.i = pinObjs.length; el.textContent = o.poi.n; pinObjs.push(o); labs.push(el); lab.append(el); };
  const rank = p => p.sel ? 0 : p.poi ? (three?.showX ? 2 : 9) : 1;
  const project = () => { const W = c.clientWidth, Hh = c.clientHeight, boxes = [];
    pinObjs.map((p, i) => { const s = p.pos.clone().project(cam); return { i, x: (s.x + 1) / 2 * W, y: (1 - s.y) / 2 * Hh, z: s.z, r: rank(p) }; })
      .sort((p, q) => (p.r - q.r) || (p.z - q.z))
      .forEach(o => { const el = labs[o.i], w = el.offsetWidth || 80, hgt = 30, box = [o.x - w / 2, o.y - hgt, o.x + w / 2, o.y];
        const vis = o.r < 9 && o.z < 1 && o.x > 0 && o.x < W && o.y > 0 && o.y < Hh && !boxes.some(b => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1]);
        el.style.display = vis ? "" : "none"; if (vis) { boxes.push(box); el.style.transform = `translate(${Math.round(o.x - w / 2)}px,${Math.round(o.y - hgt - 6)}px)`; } });
    three.screen = pinObjs.map((p, i) => { const s = p.pos.clone().project(cam); return { i, x: (s.x + 1) / 2 * W, y: (1 - s.y) / 2 * Hh, z: s.z }; }); };
  const ctl = new THREE.OrbitControls(cam, c); ctl.target.set(bx, 0, bz); cam.position.set(bx, km * 0.45, bz + km * 0.55); ctl.maxPolarAngle = Math.PI * 0.47; ctl.update();
  three = { r, pinObjs, scene, km, G, H, ex, addLabel, showX: false }; $("v3dx").hidden = true; $("v3dkey").textContent = ""; let n = 0; const loop = () => { raf = requestAnimationFrame(loop); ctl.update(); r.render(scene, cam); if (n++ % 3 === 0) project(); }; loop();
  showPick(null);
}
$("v3dclose").addEventListener("click", () => { $("v3d").classList.remove("on"); cancelAnimationFrame(raf); showPick(null); });
// tap a label, or tap near several pins to choose between them
function showPick(list) {
  const el = $("v3dpick"); if (!list || !list.length) { el.hidden = true; el.innerHTML = ""; return; }
  el.hidden = false;
  el.innerHTML = (list.length > 1 ? `<p class="est">${list.length} bays here — pick one:</p>` : "") + list.map(b => `<div class="pk"><b>${esc(b.n)}</b><span class="tag t-${verdict(b).k}">${esc(verdict(b).t)}</span><div class="btns"><button class="btn fill" data-pk="go" data-n="${esc(b.n)}">Jump here in 3D</button><button class="btn" data-pk="det" data-n="${esc(b.n)}">Details</button></div></div>`).join("") + '<button class="lnk" data-pk="x">Close</button>';
}
function showPoi(list) {
  const el = $("v3dpick"); el.hidden = false;
  el.innerHTML = list.map(o => `<div class="pk"><b>${esc(o.n)}</b> <span class="est">${esc(o.k !== o.n ? o.k : "")}${o.e ? " · " + o.e + " m" : ""}</span><div class="btns"><a class="btn" href="${gmap(o.p)}">Google Maps</a></div></div>`).join("") + '<p class="est">From OpenStreetMap. Check DOC for track closures and landing rules.</p><button class="lnk" data-pk="x">Close</button>';
}
$("v3dlab").addEventListener("click", e => { const b = e.target.closest("button[data-i]"); if (!b || !three) return; const me = three.screen[+b.dataset.i], P = three.pinObjs;
  if (P[+b.dataset.i].poi) { const near = three.screen.filter(s => P[s.i].poi && s.z < 1 && Math.hypot(s.x - me.x, s.y - me.y) < 30).map(s => P[s.i].poi); showPoi(near.length ? near.slice(0, 6) : [P[+b.dataset.i].poi]); return; }
  const near = three.screen.filter(s => P[s.i].b && s.z < 1 && Math.hypot(s.x - me.x, s.y - me.y) < 36).map(s => P[s.i].b); showPick(near.length ? near : [P[+b.dataset.i].b]); });
$("v3dx").addEventListener("click", () => { if (!three?.extras) return; three.showX = !three.showX; three.extras.visible = three.showX; $("v3dx").setAttribute("aria-pressed", String(three.showX)); });
{ let down = null; $("v3dc").addEventListener("pointerdown", e => { down = [e.clientX, e.clientY]; });
  $("v3dc").addEventListener("pointerup", e => { if (!down || !three?.screen || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return; const r = $("v3dc").getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    const near = three.screen.filter(s => three.pinObjs[s.i].b && s.z < 1 && Math.hypot(s.x - x, s.y - (y - 20)) < 40).map(s => three.pinObjs[s.i].b); if (near.length) showPick(near); }); }
$("v3dpick").addEventListener("click", e => { const b = e.target.closest("[data-pk]"); if (!b) return; const a = ANCH.find(x => x.n === b.dataset.n);
  if (b.dataset.pk === "go" && a) open3d(a);
  else if (b.dataset.pk === "det" && a) { $("v3dclose").click(); state.open = a.n; map.setView(a.p, 13); paint(); drawList(); loadMore(a); setTimeout(() => document.querySelector(`.row[data-n="${CSS.escape(a.n)}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" }), 400); }
  else showPick(null); });
addEventListener("keydown", e => { if (e.key === "Escape" && $("v3d").classList.contains("on")) $("v3dclose").click(); });

// ---- online status and offline cache
const net = () => { const on = navigator.onLine; $("net").textContent = on ? "Online" : "Offline: showing saved data"; $("net").style.background = on ? "transparent" : "var(--warn)"; $("net").style.color = on ? "var(--ok)" : "var(--ink)"; };
addEventListener("online", net); addEventListener("offline", net); net();
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});

drawItin(); paint(); drawList();
}
