// Shared runtime for the customer portal and staff CRM: API client (with CSRF), hash router,
// safe HTML templating, tables, modal forms, toasts, sign-in screen.
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// tagged template that escapes interpolations unless wrapped with raw()
class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
export const raw = (s) => new Raw(s);
export const html = (strings, ...vals) => raw(strings.reduce((out, s, i) => {
  const v = vals[i - 1];
  const val = v instanceof Raw ? v.s : Array.isArray(v) ? v.map((x) => (x instanceof Raw ? x.s : esc(x))).join("") : esc(v);
  return out + val + s;
}));

const csrf = () => (document.cookie.match(/(?:^|; )tig_csrf=([^;]+)/) || [])[1] || "";

export async function api(path, { method = "GET", body, form } = {}) {
  const opts = { method, headers: { "x-csrf-token": csrf() }, credentials: "same-origin" };
  if (form) opts.body = form;
  else if (body !== undefined) { opts.body = JSON.stringify(body); opts.headers["content-type"] = "application/json"; }
  const res = await fetch(path, opts);
  if (res.status === 204) return null;
  const ct = res.headers.get("content-type") || "";
  const data = ct.includes("json") ? await res.json() : await res.text();
  if (!res.ok) {
    const d = data?.detail;
    const err = new Error(typeof d === "string" ? d : d?.message || `Request failed (${res.status}).`);
    err.status = res.status; err.fields = d?.fields;
    throw err;
  }
  return data;
}

export function toast(msg, isErr = false) {
  const t = document.createElement("div");
  t.className = "toast" + (isErr ? " err" : "");
  t.setAttribute("role", isErr ? "alert" : "status");
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), isErr ? 6000 : 3000);
}

export const fmtDate = (s) => (s ? new Date(s.length === 10 ? s + "T00:00:00" : s + (s.endsWith("Z") ? "" : "Z")).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "—");
export const fmtDateTime = (s) => (s ? new Date(s + (s.endsWith("Z") ? "" : "Z")).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—");
export const money = (v, cur = "USD") => (v === null || v === undefined ? "Not recorded" : new Intl.NumberFormat(undefined, { style: "currency", currency: cur || "USD", maximumFractionDigits: 0 }).format(v));
export const pill = (s) => html`<span class="pill ${String(s).split(" ").join(" ")}">${s}</span>`;

// ---------- router ----------
export function router(routes, mount, onChange) {
  const go = async () => {
    const path = location.hash.replace(/^#/, "") || "/";
    for (const [pattern, view] of routes) {
      const m = path.match(new RegExp("^" + pattern.replace(/:(\w+)/g, "(?<$1>[^/]+)") + "$"));
      if (m) {
        onChange?.(path);
        mount.innerHTML = skeleton();
        try { await view(mount, m.groups || {}); }
        catch (e) {
          if (e.status === 401) return location.reload();
          mount.innerHTML = html`<div class="panel"><h2>This page could not load</h2><p>${e.message}</p><p><a href="#/">Go to the overview</a></p></div>`.s;
        }
        mount.focus?.({ preventScroll: true });
        window.scrollTo(0, 0);
        return;
      }
    }
    mount.innerHTML = html`<div class="panel"><h2>Page not found</h2><p><a href="#/">Go to the overview</a></p></div>`.s;
  };
  addEventListener("hashchange", go);
  go();
  return go;
}

// ---------- tables ----------
export function table(rows, cols, { href, empty = "Nothing here yet.", emptyHint = "" } = {}) {
  if (!rows.length) return html`<div class="table-wrap"><div class="empty-state"><strong>${empty}</strong>${emptyHint}</div></div>`;
  return html`<div class="table-wrap"><table class="data"><thead><tr>${cols.map((c) => html`<th scope="col" class="${c.num ? "num" : ""}">${c.label}</th>`)}</tr></thead>
  <tbody>${rows.map((r) => html`<tr ${raw(href ? `data-href="${esc(href(r))}" tabindex="0"` : "")}>${cols.map((c) => html`<td class="${c.num ? "num" : ""}">${raw(String(c.render ? c.render(r) : esc(r[c.key] ?? "—")))}</td>`)}</tr>`)}</tbody></table></div>`;
}
document.addEventListener("click", (e) => {
  const tr = e.target.closest("tr[data-href]");
  if (tr && !e.target.closest("a,button,input,select")) location.hash = tr.dataset.href;
});
document.addEventListener("keydown", (e) => {
  const tr = e.target.closest?.("tr[data-href]");
  if (tr && e.key === "Enter") location.hash = tr.dataset.href;
});

// ---------- modal forms ----------
// fields: [{name,label,type:'text'|'email'|'number'|'date'|'select'|'textarea'|'checkbox'|'password', options:[[v,l]], value, required, wide, hint}]
export function formModal({ title, fields, submitLabel = "Save", onSubmit, extra }) {
  const dlg = document.createElement("dialog");
  dlg.className = "modal";
  const input = (f) => {
    const id = "m-" + f.name, v = f.value ?? "";
    const req = f.required ? "required" : "";
    if (f.type === "select") return html`<select id="${id}" name="${f.name}" ${raw(req)}>${f.options.map(([ov, ol]) => html`<option value="${ov}" ${raw(String(ov) === String(v) ? "selected" : "")}>${ol}</option>`)}</select>`;
    if (f.type === "textarea") return html`<textarea id="${id}" name="${f.name}" ${raw(req)} rows="${f.rows || 4}">${v}</textarea>`;
    if (f.type === "checkbox") return html`<label class="check"><input type="checkbox" id="${id}" name="${f.name}" ${raw(v ? "checked" : "")}> ${f.checkLabel || f.label}</label>`;
    return html`<input id="${id}" name="${f.name}" type="${f.type || "text"}" value="${v}" ${raw(req)} ${raw(f.step ? `step="${f.step}"` : "")} autocomplete="off">`;
  };
  dlg.innerHTML = html`<form method="dialog" novalidate>
    <header><h2>${title}</h2><button type="button" aria-label="Close" data-x>×</button></header>
    <div class="body"><p class="form-error" hidden></p><div class="fgrid">
      ${fields.map((f) => html`<div class="field ${f.wide || f.type === "textarea" ? "wide" : ""}">${f.type === "checkbox" ? "" : html`<label for="m-${f.name}">${f.label}</label>`}${input(f)}${f.hint ? html`<p class="hint">${f.hint}</p>` : ""}</div>`)}
    </div>${raw(extra || "")}</div>
    <footer><button type="button" class="btn ghost sm" data-x>Cancel</button><button class="btn sm" type="submit">${submitLabel}</button></footer></form>`.s;
  document.body.appendChild(dlg);
  const close = () => { dlg.close(); dlg.remove(); };
  $$("[data-x]", dlg).forEach((b) => b.addEventListener("click", close));
  dlg.addEventListener("cancel", close);
  $("form", dlg).addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target), data = {};
    for (const f of fields) {
      let v = f.type === "checkbox" ? fd.has(f.name) : fd.get(f.name);
      if (f.type === "number") v = v === "" ? null : Number(v);
      else if (["select", "date"].includes(f.type) && v === "") v = null;
      else if (f.int && v !== null && v !== "") v = Number(v);
      if (typeof v === "string") v = v.trim() || (f.type === "textarea" || f.type === "text" ? (f.keepEmpty ? "" : null) : v);
      data[f.name] = v;
    }
    const err = $(".form-error", dlg), btn = $("button[type=submit]", dlg);
    const missing = fields.filter((f) => f.required && (data[f.name] === null || data[f.name] === ""));
    if (missing.length) { err.hidden = false; err.textContent = `Fill in: ${missing.map((f) => f.label).join(", ")}.`; return; }
    btn.disabled = true;
    try { await onSubmit(data, dlg); close(); }
    catch (ex) { err.hidden = false; err.textContent = ex.fields ? Object.entries(ex.fields).map(([k, v]) => `${k}: ${v}`).join("; ") : ex.message; }
    finally { btn.disabled = false; }
  });
  dlg.showModal();
  $("input,select,textarea", dlg)?.focus();
  return dlg;
}

export function confirmModal(title, text, label = "Confirm") {
  return new Promise((resolve) => {
    formModal({ title, fields: [], submitLabel: label, extra: html`<p>${text}</p>`.s, onSubmit: async () => resolve(true) });
    $("dialog.modal [data-x]")?.addEventListener("click", () => resolve(false));
  });
}

// ---------- sign-in screen ----------
export function authScreen({ mount, staff = false, onDone }) {
  const art = html`<div class="art"><a class="brand" href="/"><img src="/assets/logo-192.png" alt=""><span>TIG GROUP</span></a>
    <div><div class="eyebrow">${staff ? "TIG // STAFF ACCESS" : "TIG // CUSTOMER ACCESS"}</div><h1>${staff ? "Staff" : "Customer"}<span class="stroke">${staff ? "workspace." : "portal."}</span></h1></div>
    <p>${staff ? "Enquiries, CRM, quotations and website administration in one place." : "Follow your enquiries, quotations, documents and shipments with TIG Group."}</p>
    <img class="eagle" src="/assets/logo-512.png" alt=""></div>`;
  const reg = !staff;
  mount.innerHTML = html`<div class="auth">${art}<div class="pane">
    ${reg ? html`<div class="tabs" role="tablist"><button role="tab" aria-selected="true" data-tab="login">Sign in</button><button role="tab" aria-selected="false" data-tab="register">Create account</button></div>` : html`<h2>Sign in</h2>`}
    <div data-pane></div></div></div>`.s;
  const pane = $("[data-pane]", mount);
  const loginForm = (needOtp = false, creds = {}) => {
    pane.innerHTML = html`<form class="form" novalidate>
      <p class="form-error" hidden></p>
      ${needOtp ? html`<div class="field"><label for="a-otp">6-digit code from your authenticator app</label><input id="a-otp" name="otp" inputmode="numeric" autocomplete="one-time-code" maxlength="6" required></div>` :
      html`<div class="field"><label for="a-email">Email</label><input id="a-email" name="email" type="email" autocomplete="username" required></div>
      <div class="field"><label for="a-pw">Password</label><input id="a-pw" name="password" type="password" autocomplete="current-password" required></div>`}
      <div><button class="btn" type="submit">${needOtp ? "Verify and sign in" : "Sign in"}</button></div>
      ${!staff ? html`<p class="small muted">Forgot your password? Contact TIG Group from the <a href="/contact">contact page</a> and the team will reset it after verifying your identity.</p>` : ""}
    </form>`.s;
    const f = $("form", pane);
    $("input", f).focus();
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      const data = { ...creds, ...Object.fromEntries(new FormData(f)) };
      const err = $(".form-error", f);
      try {
        const r = await api("/api/auth/login", { method: "POST", body: data });
        if (r.mfa_required) return loginForm(true, data);
        if (staff && r.role === "customer") throw new Error("This is a customer account. Use the customer portal.");
        if (!staff && r.role !== "customer") { location.href = "/staff"; return; }
        onDone(r);
      } catch (ex) { err.hidden = false; err.textContent = ex.message; }
    });
  };
  const registerForm = () => {
    pane.innerHTML = html`<form class="form" novalidate><p class="form-error" hidden></p>
      <div class="field"><label for="r-name">Full name</label><input id="r-name" name="full_name" autocomplete="name" required></div>
      <div class="field"><label for="r-email">Work email</label><input id="r-email" name="email" type="email" autocomplete="email" required><p class="hint">Use the email you send enquiries from, so earlier requests appear in your account.</p></div>
      <div class="field"><label for="r-co">Company</label><input id="r-co" name="company_name" autocomplete="organization"></div>
      <div class="row">
        <div class="field"><label for="r-ph">Phone</label><input id="r-ph" name="phone" type="tel" autocomplete="tel"></div>
        <div class="field"><label for="r-ct">Country</label><input id="r-ct" name="country" autocomplete="country-name"></div></div>
      <div class="field"><label for="r-pw">Password</label><input id="r-pw" name="password" type="password" autocomplete="new-password" required minlength="10"><p class="hint">At least 10 characters with upper and lower case letters and a number.</p></div>
      <div><button class="btn" type="submit">Create account</button></div></form>`.s;
    const f = $("form", pane);
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      const data = Object.fromEntries(new FormData(f));
      Object.keys(data).forEach((k) => { if (data[k] === "") data[k] = null; });
      const err = $(".form-error", f);
      try { onDone(await api("/api/auth/register", { method: "POST", body: data })); }
      catch (ex) { err.hidden = false; err.textContent = ex.fields ? Object.entries(ex.fields).map(([k, v]) => `${k}: ${v}`).join("; ") : ex.message; }
    });
  };
  $$("[data-tab]", mount).forEach((t) => t.addEventListener("click", () => {
    $$("[data-tab]", mount).forEach((x) => x.setAttribute("aria-selected", String(x === t)));
    t.dataset.tab === "login" ? loginForm() : registerForm();
  }));
  loginForm();
}

export async function signOut() {
  await api("/api/auth/logout", { method: "POST" }).catch(() => {});
  location.hash = "";
  location.reload();
}

export function timelineBlock(items, { entityType, entityId, onAdded, canAdd = true } = {}) {
  const form = canAdd ? html`<form class="note-form" data-note><label class="skip" for="note-body">Add to the timeline</label>
    <textarea id="note-body" name="body" placeholder="Add a note, call summary or email record" required></textarea>
    <div class="toolbar"><select name="kind" aria-label="Type"><option value="note">Note</option><option value="call">Call</option><option value="email">Email</option><option value="meeting">Meeting</option></select><button class="btn sm" type="submit">Add to timeline</button></div></form>` : "";
  const list = items.length ? html`<ul class="timeline">${items.map((a) => html`<li class="${a.kind}"><span class="meta">${a.by}, ${fmtDateTime(a.at)} (${a.kind})</span><p>${a.body}</p></li>`)}</ul>` : html`<p class="muted">No activity yet.</p>`;
  setTimeout(() => {
    const f = document.querySelector("[data-note]");
    f?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const d = Object.fromEntries(new FormData(f));
      await api("/api/crm/activities", { method: "POST", body: { ...d, entity_type: entityType, entity_id: entityId } });
      toast("Added to timeline");
      onAdded?.();
    });
  });
  return html`<div class="panel"><h2>Timeline</h2>${form}${list}</div>`;
}


// =====================================================================================
// Premium UI kit: icons, theme, tooltips, charts, notifications, command palette, shell
// =====================================================================================
const ICONS = {
  home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  inbox: '<path d="M3 13l3-8h12l3 8v6H3z"/><path d="M3 13h5l1 3h6l1-3h5"/>',
  check: '<path d="M4 12l5 5L20 6"/>',
  tasks: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 12l3 3 5-6"/>',
  target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r="1"/>',
  kanban: '<rect x="3" y="4" width="5" height="16" rx="1.5"/><rect x="10" y="4" width="5" height="10" rx="1.5"/><rect x="17" y="4" width="4" height="13" rx="1.5"/>',
  file: '<path d="M6 2h9l5 5v15H6z"/><path d="M15 2v5h5M9 13h8M9 17h6"/>',
  building: '<path d="M4 21V5l8-3v19M12 9h8v12M8 8h.01M8 12h.01M8 16h.01M16 13h.01M16 17h.01"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5c2 .6 3.2 2.3 3.6 5.5"/>',
  ship: '<path d="M3 17l2 4h14l2-4-9-3z"/><path d="M6 15V8h12v7M12 4v4"/>',
  box: '<path d="M3 7l9-4 9 4v10l-9 4-9-4z"/><path d="M3 7l9 4 9-4M12 11v10"/>',
  pen: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M14 6l4 4"/>',
  spark: '<path d="M12 3l2 5 5 2-5 2-2 5-2-5-5-2 5-2z"/><path d="M19 15l1 2 2 1-2 1-1 2-1-2-2-1 2-1z"/>',
  shield: '<path d="M12 2l8 3v6c0 5-3.5 9-8 11-4.5-2-8-6-8-11V5z"/>',
  log: '<path d="M4 6h16M4 12h16M4 18h10"/>',
  server: '<rect x="3" y="4" width="18" height="7" rx="2"/><rect x="3" y="13" width="18" height="7" rx="2"/><path d="M7 7.5h.01M7 16.5h.01"/>',
  sliders: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 21h4"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  alert: '<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18h.01"/>',
  doc: '<path d="M6 2h9l5 5v15H6z"/><path d="M15 2v5h5"/>',
  logout: '<path d="M15 4h4v16h-4M10 17l5-5-5-5M15 12H3"/>',
  note: '<path d="M5 4h14v12l-4 4H5z"/><path d="M15 20v-4h4"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
  phone: '<path d="M5 3h4l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2z"/>',
  bolt: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
};
export const icon = (n, cls = "i") => raw(`<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ""}</svg>`);
export const initials = (name) => String(name || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("");

// ---------- theme ----------
export function toggleTheme() {
  const t = document.documentElement.dataset.theme === "light" ? "dark" : "light";
  document.documentElement.dataset.theme = t;
  try { localStorage.setItem("tig_portal_theme", t); } catch {}
  return t;
}

// ---------- tooltip (any element with data-tip; charts set it on hit areas) ----------
const tipEl = document.createElement("div");
tipEl.className = "tip"; tipEl.hidden = true; tipEl.setAttribute("role", "tooltip");
document.addEventListener("DOMContentLoaded", () => document.body.appendChild(tipEl));
if (document.body) document.body.appendChild(tipEl);
export function showTip(htmlStr, x, y) { tipEl.innerHTML = htmlStr; tipEl.style.left = x + "px"; tipEl.style.top = y + "px"; tipEl.hidden = false; }
export function hideTip() { tipEl.hidden = true; }
const tipFor = (el) => { const r = el.getBoundingClientRect(); showTip(el.dataset.tip, r.left + r.width / 2, r.top); };
document.addEventListener("mouseover", (e) => { const t = e.target.closest?.("[data-tip]"); if (t) tipFor(t); });
document.addEventListener("mouseout", (e) => { if (e.target.closest?.("[data-tip]")) hideTip(); });
document.addEventListener("focusin", (e) => { const t = e.target.closest?.("[data-tip]"); if (t) tipFor(t); });
document.addEventListener("focusout", hideTip);

// ---------- skeleton ----------
export function skeleton() {
  return `<div class="dash" aria-busy="true" aria-label="Loading"><div class="sk" style="height:44px;width:38%"></div>
    <div class="grid4">${'<div class="sk" style="height:132px"></div>'.repeat(4)}</div>
    <div class="grid2"><div class="sk" style="height:300px"></div><div class="sk" style="height:300px"></div></div></div>`;
}

// ---------- charts ----------
const niceMax = (v) => { if (v <= 4) return 4; const p = 10 ** Math.floor(Math.log10(v)); const m = v / p; return (m <= 2 ? 2 : m <= 5 ? 5 : 10) * p; };
let chartSeq = 0;

/** Area/line chart for one series over time. points: [{label, value, tip}] */
export function areaChart(points, { height = 220, unit = "" } = {}) {
  const id = "ch" + ++chartSeq;
  if (!points.length) return html`<p class="nodata">No data recorded for this period.</p>`;
  const W = 640, H = height, L = 34, R = 8, T = 10, B = 26;
  const max = niceMax(Math.max(...points.map((p) => p.value), 1));
  const x = (i) => L + (points.length === 1 ? (W - L - R) / 2 : (i * (W - L - R)) / (points.length - 1));
  const y = (v) => T + (H - T - B) * (1 - v / max);
  const path = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join("");
  const area = `${path}L${x(points.length - 1).toFixed(1)},${y(0)}L${x(0).toFixed(1)},${y(0)}Z`;
  const ticks = [0, max / 2, max];
  const every = Math.ceil(points.length / 6);
  const step = points.length > 1 ? (W - L - R) / (points.length - 1) : W - L - R;
  const svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(points.length + " points, peak " + Math.max(...points.map((p) => p.value)) + unit)}">
    <defs><linearGradient id="${id}g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--mark)" stop-opacity=".32"/><stop offset="1" stop-color="var(--mark)" stop-opacity="0"/></linearGradient></defs>
    <g class="grid">${ticks.map((t) => `<line x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}"/>`).join("")}</g>
    <g class="axis">${ticks.map((t) => `<text x="${L - 8}" y="${y(t) + 4}" text-anchor="end">${t}</text>`).join("")}
      ${points.map((p, i) => (i % every === 0 || i === points.length - 1 ? `<text x="${x(i)}" y="${H - 6}" text-anchor="middle">${esc(p.label)}</text>` : "")).join("")}</g>
    <path d="${area}" fill="url(#${id}g)"/><path class="line" d="${path}"/>
    <line class="cross" x1="0" x2="0" y1="${T}" y2="${H - B}" visibility="hidden"/><circle class="hoverdot" r="5" visibility="hidden"/>
    ${points.map((p, i) => `<rect class="hit" x="${x(i) - step / 2}" y="${T}" width="${step}" height="${H - T - B}" data-i="${i}" data-cx="${x(i)}" data-cy="${y(p.value)}"/>`).join("")}
  </svg>`;
  setTimeout(() => {
    const el = document.getElementById(id); if (!el) return;
    const svgEl = el.querySelector("svg"), cross = el.querySelector(".cross"), dot = el.querySelector(".hoverdot");
    el.querySelectorAll(".hit").forEach((r) => {
      r.addEventListener("mouseenter", () => {
        const p = points[+r.dataset.i], cx = +r.dataset.cx, cy = +r.dataset.cy;
        cross.setAttribute("x1", cx); cross.setAttribute("x2", cx); cross.setAttribute("visibility", "visible");
        dot.setAttribute("cx", cx); dot.setAttribute("cy", cy); dot.setAttribute("visibility", "visible");
        const b = svgEl.getBoundingClientRect(), sx = b.width / W;
        showTip(`<b>${esc(p.value)}${esc(unit)}</b> ${esc(p.tip || p.label)}`, b.left + cx * sx, b.top + cy * sx);
      });
    });
    svgEl.addEventListener("mouseleave", () => { cross.setAttribute("visibility", "hidden"); dot.setAttribute("visibility", "hidden"); hideTip(); });
  });
  return raw(`<div class="chart" id="${id}">${svg}</div>`);
}

/** Tiny trend line for KPI cards (no axes; values are in the card). */
export function sparkline(values) {
  if (!values.length || values.every((v) => !v)) return raw('<div class="spark"></div>');
  const W = 200, H = 38, max = Math.max(...values, 1);
  const pts = values.map((v, i) => `${(i * W) / Math.max(values.length - 1, 1)},${H - 3 - (v / max) * (H - 8)}`);
  return raw(`<svg class="spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true" style="width:100%;display:block">
    <polyline points="${pts.join(" ")}" fill="none" stroke="var(--mark)" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round"/></svg>`);
}

/** Horizontal bars: one hue, value labels in text ink, hover tooltip. rows: [{label, value, sub, href}] */
export function hbars(rows, { empty = "No data recorded for this period." } = {}) {
  if (!rows.length || rows.every((r) => !r.value)) return html`<p class="nodata">${empty}</p>`;
  const max = Math.max(...rows.map((r) => r.value), 1);
  return html`<div class="hbars">${rows.map((r) => {
    const inner = html`<span class="lab">${r.label}</span><span class="trk"><span class="fil" style="display:block;width:${(r.value / max) * 100}%"></span></span><span class="val">${r.value}${r.sub ? html`<small>${r.sub}</small>` : ""}</span>`;
    const tip = esc(`${r.label}: ${r.value}${r.sub ? " (" + r.sub + ")" : ""}`);
    return r.href ? html`<a class="hbar" href="${r.href}" data-tip="${raw(tip)}" style="color:inherit">${inner}</a>` : html`<div class="hbar" tabindex="0" data-tip="${raw(tip)}">${inner}</div>`;
  })}</div>`;
}

export function delta(pct, prevLabel) {
  if (pct === null || pct === undefined) return html`<span class="delta flat">New</span><span>no earlier data</span>`;
  const cls = pct > 0 ? "up" : pct < 0 ? "down" : "flat";
  const sym = pct > 0 ? "▲" : pct < 0 ? "▼" : "■";
  return html`<span class="delta ${cls}">${sym} ${Math.abs(pct)}%</span><span>vs ${prevLabel}</span>`;
}

// ---------- notifications bell ----------
async function loadBell(btn) {
  const d = await api("/api/auth/notifications").catch(() => null);
  if (!d) return;
  const dot = btn.querySelector(".dot");
  dot.hidden = !d.unread; dot.textContent = d.unread > 9 ? "9+" : d.unread;
  btn._data = d;
}
function bell(btn) {
  loadBell(btn); setInterval(() => loadBell(btn), 60000);
  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    const old = btn.parentNode.querySelector(".drop");
    if (old) return old.remove();
    const d = btn._data || { items: [] };
    const box = document.createElement("div");
    box.className = "drop"; box.setAttribute("role", "dialog"); box.setAttribute("aria-label", "Notifications");
    box.innerHTML = html`<header>Notifications ${d.unread ? html`<button data-read>Mark all as read</button>` : ""}</header>
      ${d.items.length ? d.items.map((n) => html`<a class="item ${n.read ? "" : "unread"}" href="${n.link ? n.link.replace(/^\/(staff|portal)/, "") || "#/" : "#/"}"><b>${n.title}</b>${n.body ? html`<small>${n.body}</small>` : ""}<small>${fmtDateTime(n.created_at)}</small></a>`) : html`<div class="empty">You're all caught up.</div>`}`.s;
    btn.parentNode.appendChild(box);
    box.querySelector("[data-read]")?.addEventListener("click", async (ev) => { ev.stopPropagation(); await api("/api/auth/notifications/read", { method: "POST" }); box.remove(); loadBell(btn); });
    box.querySelectorAll("a.item").forEach((a) => a.addEventListener("click", () => box.remove()));
  });
  document.addEventListener("click", (e) => { if (!e.target.closest(".drop")) btn.parentNode.querySelector(".drop")?.remove(); });
}

// ---------- command palette (Ctrl/Cmd + K) ----------
export function commandPalette({ nav, search }) {
  let dlg;
  const open = () => {
    if (dlg) return;
    dlg = document.createElement("dialog"); dlg.className = "palette";
    dlg.innerHTML = html`<div class="p-in">${icon("search")}<input placeholder="Search records or jump to a page" aria-label="Search" autocomplete="off"><kbd class="small muted">Esc</kbd></div><ul role="listbox"></ul>`.s;
    document.body.appendChild(dlg); dlg.showModal();
    const input = dlg.querySelector("input"), list = dlg.querySelector("ul");
    let items = [], sel = 0, timer;
    const draw = (groups) => {
      items = groups.flatMap((g) => g.items);
      sel = Math.min(sel, Math.max(items.length - 1, 0));
      let k = -1;
      list.innerHTML = items.length ? groups.filter((g) => g.items.length).map((g) => `<li class="p-group">${esc(g.title)}</li>` + g.items.map((it) => { k++; return `<li class="${k === sel ? "sel" : ""}" role="option"><a href="${esc(it.href)}" data-k="${k}">${it.icon ? icon(it.icon).s : ""}<span>${esc(it.label)}${it.sub ? `<br><small>${esc(it.sub)}</small>` : ""}</span><span class="ty">${esc(it.type || "")}</span></a></li>`; }).join("")).join("")
        : `<li class="p-empty">No matches. Try a reference like ENQ-2026 or a company name.</li>`;
      list.querySelectorAll("a").forEach((a) => a.addEventListener("click", close));
    };
    const run = () => {
      const q = input.value.trim().toLowerCase();
      const pages = nav.filter((n) => !q || n.label.toLowerCase().includes(q)).slice(0, q ? 6 : 8).map((n) => ({ ...n, type: "PAGE" }));
      draw([{ title: "Pages", items: pages }]);
      clearTimeout(timer);
      if (search && q.length >= 2) timer = setTimeout(async () => {
        const res = await search(q).catch(() => []);
        draw([{ title: "Pages", items: pages }, { title: "Records", items: res.map((r) => ({ ...r, type: r.type.toUpperCase() })) }]);
      }, 180);
    };
    input.addEventListener("input", () => { sel = 0; run(); });
    input.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") { sel = Math.min(sel + 1, items.length - 1); e.preventDefault(); }
      else if (e.key === "ArrowUp") { sel = Math.max(sel - 1, 0); e.preventDefault(); }
      else if (e.key === "Enter" && items[sel]) { location.hash = items[sel].href.replace(/^#/, ""); close(); return; }
      else return;
      list.querySelectorAll("li[role=option]").forEach((li, i) => li.classList.toggle("sel", i === sel));
      list.querySelector("li.sel")?.scrollIntoView({ block: "nearest" });
    });
    dlg.addEventListener("close", close);
    dlg.addEventListener("click", (e) => { if (e.target === dlg) close(); });
    run(); input.focus();
  };
  const close = () => { if (!dlg) return; const d = dlg; dlg = null; if (d.open) d.close(); d.remove(); };
  document.addEventListener("keydown", (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); open(); } });
  return open;
}

// ---------- app shell (sidebar + topbar) ----------
// groups: [[title, [[href, label, icon, badgeKey?], ...]], ...]
export function appShell(root, { title, subtitle, groups, me, onSignOut, palette }) {
  const navItems = groups.flatMap(([, items]) => items);
  root.innerHTML = html`<div class="app-shell">
    <aside class="side" data-sidebar aria-label="Navigation">
      <a class="brand" href="/" title="Open the TIG Group website"><img src="/assets/logo-192.png" alt=""><span><b>TIG GROUP</b><small>${subtitle}</small></span></a>
      <nav>${groups.map(([g, items]) => html`${g ? html`<div class="group">${g}</div>` : ""}${items.map(([h, l, ic, badge]) => html`<a href="${h}">${icon(ic)}<span>${l}</span>${badge ? html`<span class="badge" data-badge="${badge}" hidden></span>` : ""}</a>`)}`)}</nav>
      <div class="who"><span class="avatar">${initials(me.full_name)}</span><span class="meta"><b>${me.full_name}</b><span>${me.sub}</span></span>
        <button class="iconbtn" data-out title="Sign out" aria-label="Sign out">${icon("logout")}</button></div>
    </aside>
    <div class="mainwrap">
      <div class="topbar">
        <button class="iconbtn menu-toggle" data-menu aria-label="Open menu">${icon("menu")}</button>
        <button class="searchbtn" data-search>${icon("search")}<span>Search ${title}</span><kbd>Ctrl K</kbd></button>
        <span class="spacer"></span>
        <button class="iconbtn" data-theme-toggle aria-label="Switch light or dark theme" title="Switch theme">${icon(document.documentElement.dataset.theme === "light" ? "moon" : "sun")}</button>
        <span class="relative"><button class="iconbtn" data-bell aria-label="Notifications">${icon("bell")}<span class="dot" hidden></span></button></span>
        <span class="avatar sm" title="${me.full_name}">${initials(me.full_name)}</span>
      </div>
      <main class="main" id="view" tabindex="-1"></main>
    </div></div>`.s;
  $("[data-out]", root).addEventListener("click", onSignOut);
  $("[data-menu]", root).addEventListener("click", () => $("[data-sidebar]", root).classList.toggle("open"));
  const tt = $("[data-theme-toggle]", root);
  tt.addEventListener("click", () => { const t = toggleTheme(); tt.innerHTML = icon(t === "light" ? "moon" : "sun").s; });
  bell($("[data-bell]", root));
  const openPalette = commandPalette({ nav: navItems.map(([h, l, ic]) => ({ href: h, label: l, icon: ic })), search: palette });
  $("[data-search]", root).addEventListener("click", openPalette);
  return {
    view: $("#view", root),
    setActive(path) {
      const top = "#/" + (path.split("?")[0].split("/")[1] || "");
      $$(".side nav a", root).forEach((a) => a.classList.toggle("active", a.getAttribute("href") === top || (top === "#/opportunities" && a.getAttribute("href") === "#/pipeline")));
      $("[data-sidebar]", root).classList.remove("open");
    },
    setBadges(map) {
      $$("[data-badge]", root).forEach((b) => { const v = map[b.dataset.badge]; b.hidden = !v; b.textContent = v > 99 ? "99+" : v; });
    },
  };
}
