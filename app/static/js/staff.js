// Staff workspace: CRM, quotations, operations and website administration.
import { $, $$, api, appShell, areaChart, authScreen, confirmModal, delta, esc, fmtDate, fmtDateTime, formModal, hbars, html, icon, initials, money, pill, raw, router, signOut, sparkline, table, timelineBlock, toast } from "./app-core.js";

const root = $("#root");
let me = null, meta = null;
const rank = { customer: 0, staff: 1, manager: 2, admin: 3 };
const can = (role) => rank[me.role] >= rank[role];
const reload = () => dispatchEvent(new HashChangeEvent("hashchange"));
const staffName = (id) => meta.staff.find((s) => s.id === id)?.name || "Unassigned";
const staffOpts = () => [["", "Unassigned"], ...meta.staff.map((s) => [s.id, s.name])];
const divOpts = () => meta.divisions;

async function boot() {
  try { me = await api("/api/auth/me"); } catch { me = null; }
  if (!me) return authScreen({ mount: root, staff: true, onDone: () => boot() });
  if (me.role === "customer") { location.href = "/portal"; return; }
  try { meta = await api("/api/crm/meta"); }
  catch (e) {
    if (e.status === 403) return mfaGate(e.message);
    throw e;
  }
  shell();
}

function mfaGate(msg) {
  root.innerHTML = html`<div class="main" style="max-width:40rem;margin:0 auto"><div class="panel"><h2>Two-step sign-in required</h2><p>${msg}</p><button class="btn" data-setup>Set up two-step sign-in</button> <button class="btn ghost" data-out>Sign out</button></div></div>`.s;
  $("[data-setup]").addEventListener("click", () => mfaSetup(() => location.reload()));
  $("[data-out]").addEventListener("click", signOut);
}

function mfaSetup(done) {
  api("/api/auth/mfa/setup", { method: "POST" }).then((r) => formModal({
    title: "Set up two-step sign-in", submitLabel: "Turn on two-step sign-in",
    extra: html`<p>Add this account to an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password) using the setup key, then enter the 6-digit code it shows.</p>
      <dl class="kv"><dt>Setup key</dt><dd><code style="font-size:1.05rem;letter-spacing:.08em">${r.secret.match(/.{1,4}/g).join(" ")}</code></dd><dt>Setup link</dt><dd><a href="${r.otpauth_uri}">Open in authenticator app</a></dd></dl>`.s,
    fields: [{ name: "otp", label: "6-digit code", required: true, wide: true }],
    onSubmit: async (d) => { await api("/api/auth/mfa/enable", { method: "POST", body: d }); toast("Two-step sign-in is on"); done?.(); },
  }));
}

const NAV = [
  ["", [["#/", "Overview", "home"], ["#/enquiries", "Enquiries", "inbox", "enq"], ["#/tasks", "Tasks", "tasks", "tasks"]]],
  ["CRM", [["#/leads", "Leads", "target"], ["#/pipeline", "Pipeline", "kanban"], ["#/quotations", "Quotations", "file", "quotes"], ["#/companies", "Companies", "building"], ["#/contacts", "Contacts", "users"]]],
  ["OPERATIONS", [["#/shipments", "Shipments", "ship"]]],
  ["WEBSITE", [["#/catalogue", "Catalogue", "box"], ["#/content", "Page content", "pen"], ["#/knowledge", "AI knowledge", "spark"]]],
  ["ADMINISTRATION", [["#/users", "Users", "shield", null, "admin"], ["#/audit", "Activity log", "log", null, "admin"], ["#/system", "System", "server", null, "admin"], ["#/settings", "Pipeline settings", "sliders", null, "admin"], ["#/account", "My account", "user"]]],
];

let ui = null;
function shell() {
  const groups = NAV.map(([g, items]) => [g, items.filter((i) => !i[4] || can(i[4])).map(([h, l, ic, badge]) => [h, l, ic, badge])]).filter(([, items]) => items.length);
  ui = appShell(root, {
    title: "records", subtitle: "STAFF WORKSPACE", groups,
    me: { full_name: me.full_name, sub: `${me.role}${me.mfa_enabled ? ", two-step on" : ""}` },
    onSignOut: signOut,
    palette: (q) => api(`/api/crm/search?q=${encodeURIComponent(q)}`),
  });
  router(routes, ui.view, (path) => { ui.setActive(path); refreshBadges(); });
}

async function refreshBadges() {
  const d = await api("/api/crm/dashboard?days=30").catch(() => null);
  if (d) ui.setBadges({ enq: d.unassigned_enquiries, tasks: d.overdue_tasks, quotes: d.awaiting_approval });
}

const head = (title, sub, actions = "") => html`<div class="view-head"><div><h1>${title}</h1>${sub ? html`<p class="sub">${sub}</p>` : ""}</div><div class="toolbar">${raw(String(actions))}</div></div>`;
const on = (el, sel, fn) => $$(sel, el).forEach((b) => b.addEventListener("click", (e) => fn(b, e)));
const refLink = (href, text) => html`<a class="ref" href="${href}">${text}</a>`;
const bars = (obj) => {
  const entries = Object.entries(obj || {});
  if (!entries.length) return html`<p class="muted">No data recorded for this period.</p>`;
  const max = Math.max(...entries.map(([, v]) => v), 1);
  return html`<div class="bars">${entries.map(([k, v]) => html`<div class="bar"><span>${k}</span><div class="track"><div class="fill" style="width:${(v / max) * 100}%"></div></div><span class="n">${v}</span></div>`)}</div>`;
};
const moneySum = (m) => {
  const parts = Object.entries(m.by_currency || {}).map(([c, v]) => money(v, c));
  return html`${parts.length ? parts.join(" + ") : "No values recorded"}${m.without_value ? html`<br><span class="small muted">${m.without_value} without a recorded value</span>` : ""}`;
};

// ---------------- views ----------------
const routes = [
  ["/", async (el) => {
    const days = Number(sessionStorage.getItem("tig_dash_days") || 30);
    const d = await api(`/api/crm/dashboard?days=${days}`);
    const k = d.kpi, prevLabel = `previous ${days} days`;
    const series = d.enquiry_series.points.map((p) => ({
      value: p.count,
      label: new Date(p.start + "T00:00:00").toLocaleDateString(undefined, { day: "numeric", month: "short" }),
      tip: (d.enquiry_series.step_days > 1 ? "week of " : "") + new Date(p.start + "T00:00:00").toLocaleDateString(undefined, { weekday: d.enquiry_series.step_days > 1 ? undefined : "short", day: "numeric", month: "short" }),
    }));
    const pv = d.pipeline_value, pvParts = Object.entries(pv.by_currency);
    const hour = new Date().getHours(), greet = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
    const divLabel = Object.fromEntries(meta.divisions);
    const attn = [
      ["#/quotations", "file", "Quotations awaiting approval", "Approve before they can be sent", d.awaiting_approval],
      ["#/enquiries?status=New", "inbox", "Unassigned new enquiries", "Give each one an owner", d.unassigned_enquiries],
      ["#/tasks", "clock", "Overdue tasks", "Past their due date", d.overdue_tasks],
      ["#/leads", "target", "Lead follow-ups due", "Follow-up date today or earlier", d.followups_due],
    ];
    const kpiCard = (href, ic, label, value, foot, spark = "") => html`<a class="kpi" href="${href}"><div class="k-top"><span>${label}</span><span class="k-ic">${icon(ic)}</span></div>
      <div class="k-val">${value}</div><div class="k-foot">${foot}</div>${spark}</a>`;
    el.innerHTML = html`
      <div class="view-head"><div><div class="eyebrow">TIG // OVERVIEW</div><h1>${greet}, ${me.full_name.split(" ")[0]}</h1>
        <p class="sub">${can("manager") ? "All teams" : "Your records and unassigned work"}, last ${days} days.</p></div>
        <div class="toolbar"><div class="seg" role="group" aria-label="Period">${[7, 30, 90].map((n) => html`<button data-days="${n}" aria-pressed="${n === days}">${n}D</button>`)}</div>
          <button class="btn ghost sm" data-new-lead>${icon("plus")} Lead</button><a class="btn sm" href="#/quotations" data-new-quote>${icon("plus")} Quotation</a></div></div>
      <div class="dash">
        <div class="grid4">
          ${kpiCard("#/enquiries", "inbox", "New enquiries", k.new_enquiries.value, delta(k.new_enquiries.change_pct, prevLabel), sparkline(series.map((p) => p.value)))}
          ${kpiCard("#/leads", "target", "New leads", k.new_leads.value, delta(k.new_leads.change_pct, prevLabel))}
          ${kpiCard("#/pipeline", "kanban", "Open pipeline", html`${k.open_opportunities.value}<small>opportunities</small>`,
            html`<span>${pvParts.length ? pvParts.map(([c, v]) => money(v, c)).join(" + ") : "No values recorded"}${pv.without_value ? `, ${pv.without_value} without value` : ""}</span>`)}
          ${kpiCard("#/pipeline", "check", "Won", k.won.value, delta(k.won.change_pct, prevLabel))}
        </div>
        <div class="grid2">
          <div class="panel"><div class="ph"><h2>Enquiries received</h2><span class="small muted">${d.enquiry_series.step_days > 1 ? "per week" : "per day"}, ${days} days</span></div>
            ${areaChart(series, { height: 230, unit: series.length ? " enquiries" : "" })}
            <p class="chart summary">${k.new_enquiries.value} in this period${k.new_enquiries.prev ? `, ${k.new_enquiries.prev} in the previous ${days} days` : ""}.</p></div>
          <div class="col-stack">
            <div class="panel"><div class="ph"><h2>Needs attention</h2></div><div class="attn">
              ${attn.map(([h, ic, t, sub, n]) => html`<a href="${h}" class="${n ? "hot" : ""}"><span class="a-ic">${icon(ic)}</span><span class="a-t">${t}<small>${sub}</small></span><span class="a-n">${n}</span></a>`)}</div></div>
            <div class="rates">
              <div class="rate"><b>${k.lead_conversion_pct ?? "—"}${k.lead_conversion_pct != null ? "%" : ""}</b><span>Leads converted to opportunities</span><div class="meter"><i style="width:${k.lead_conversion_pct || 0}%"></i></div></div>
              <div class="rate"><b>${k.quote_win_rate_pct ?? "—"}${k.quote_win_rate_pct != null ? "%" : ""}</b><span>Quotation win rate${k.quotes_decided ? ` (${k.quotes_decided} decided)` : ""}</span><div class="meter"><i style="width:${k.quote_win_rate_pct || 0}%"></i></div></div>
            </div>
          </div>
        </div>
        <div class="grid3">
          <div class="panel"><div class="ph"><h2>Pipeline by stage</h2><a href="#/pipeline">Open board</a></div>
            ${hbars(d.opportunities_by_stage.map((s) => {
              const parts = Object.entries(s.value.by_currency);
              return { label: s.stage, value: s.count, sub: parts.length ? parts.map(([c, v]) => money(v, c)).join(" + ") : "", href: "#/pipeline" };
            }), { empty: "No open opportunities yet." })}</div>
          <div class="panel"><div class="ph"><h2>Enquiries by division</h2></div>
            ${hbars(Object.entries(d.enquiries_by_division).sort((a, b) => b[1] - a[1]).map(([k2, v]) => ({ label: divLabel[k2] || k2, value: v })))}</div>
          <div class="panel"><div class="ph"><h2>Lead sources</h2></div>
            ${hbars(Object.entries(d.lead_sources).sort((a, b) => b[1] - a[1]).map(([k2, v]) => ({ label: k2, value: v })))}</div>
        </div>
        <div class="grid3">
          <div class="panel"><div class="ph"><h2>Largest open opportunities</h2></div>
            ${d.top_opportunities.length ? html`<div class="attn">${d.top_opportunities.map((o) => html`<a href="#/opportunities/${o.id}"><span class="avatar sm">${initials(o.company || o.title)}</span><span class="a-t">${o.title}<small>${o.company || "No company"}, ${o.stage}</small></span><span class="fig" style="margin-left:auto;font-weight:600">${o.value != null ? money(o.value, o.currency) : "—"}</span></a>`)}</div>` : html`<p class="nodata">No open opportunities yet.</p>`}</div>
          <div class="panel"><div class="ph"><h2>Recent activity</h2></div>
            ${d.recent_activity.length ? html`<ul class="feed">${d.recent_activity.map((a) => html`<li class="${a.kind}"><span class="f-ic">${icon({ status: "bolt", email: "mail", call: "phone", meeting: "users", note: "note" }[a.kind] || "doc")}</span><div><p><a href="${a.href}" style="color:inherit"><span class="ref">${a.label}</span> ${a.body}</a></p><small>${a.by}, ${fmtDateTime(a.at)}</small></div></li>`)}</ul>` : html`<p class="nodata">No activity yet.</p>`}</div>
          <div class="panel"><div class="ph"><h2>My tasks</h2><a href="#/tasks">All tasks</a></div>
            ${d.my_tasks.length ? html`<ul class="tasklist">${d.my_tasks.map((t) => html`<li><input type="checkbox" data-done="${t.id}" aria-label="Mark ${t.title} done"><span>${t.title}</span><span class="due ${t.overdue ? "over" : ""}">${t.due_on ? fmtDate(t.due_on) : "No date"}</span></li>`)}</ul>` : html`<p class="nodata">No open tasks. Add follow-ups from any enquiry or lead.</p>`}
            ${d.awaiting_approval_list.length && can("manager") ? html`<div class="ph" style="margin-top:18px"><h2>To approve</h2></div><div class="attn">${d.awaiting_approval_list.map((q) => html`<a href="#/quotations/${q.id}"><span class="ref">${q.ref}</span><span class="a-t">${q.title}<small>${q.company || ""}</small></span><span class="fig" style="margin-left:auto">${money(q.amount, q.currency)}</span></a>`)}</div>` : ""}</div>
        </div>
      </div>`.s;
    $$("[data-days]", el).forEach((b) => b.addEventListener("click", () => { sessionStorage.setItem("tig_dash_days", b.dataset.days); reload(); }));
    $$("[data-done]", el).forEach((c) => c.addEventListener("change", async () => { await api(`/api/crm/tasks/${c.dataset.done}`, { method: "PATCH", body: { done: true } }); toast("Task completed"); reload(); }));
    $("[data-new-lead]", el).addEventListener("click", () => leadModal());
    $("[data-new-quote]", el).addEventListener("click", (e) => { e.preventDefault(); quoteEditor({}); });
  }],

  // ---- enquiries
  ["/enquiries", async (el) => {
    const params = new URLSearchParams(location.hash.split("?")[1] || "");
    const rows = await api("/api/crm/enquiries?" + params);
    el.innerHTML = html`${head("Enquiries", "Website forms, AI assistant hand-offs and portal requests.")}
      <form class="toolbar" style="margin-bottom:var(--s4)" data-filter>
        <input name="q" placeholder="Search reference, name, company" value="${params.get("q") || ""}" aria-label="Search">
        <select name="status" aria-label="Status"><option value="">All statuses</option>${meta.enquiry_statuses.map((s) => html`<option ${raw(params.get("status") === s ? "selected" : "")}>${s}</option>`)}</select>
        <label class="check"><input type="checkbox" name="mine" value="true" ${raw(params.get("mine") ? "checked" : "")}> Assigned to me</label>
        <button class="btn sm">Filter</button></form>
      ${table(rows, [
        { label: "Reference", render: (r) => html`<span class="ref">${r.ref}</span>` },
        { label: "From", render: (r) => html`${r.full_name}<br><span class="small muted">${r.company_name || r.email}</span>` },
        { label: "Type", render: (r) => html`${r.kind}<br><span class="small muted">${r.division}, ${r.source}</span>` },
        { label: "Status", render: (r) => pill(r.status) }, { label: "Owner", render: (r) => esc(staffName(r.assigned_to_id)) },
        { label: "Received", render: (r) => fmtDateTime(r.created_at) }],
        { href: (r) => `/enquiries/${r.id}`, empty: "No enquiries match.", emptyHint: " New website submissions appear here automatically." })}`.s;
    $("[data-filter]", el).addEventListener("submit", (e) => {
      e.preventDefault();
      const p = new URLSearchParams([...new FormData(e.target)].filter(([, v]) => v));
      location.hash = "#/enquiries?" + p;
    });
  }],
  ["/enquiries\\?.*", (el) => routes[1][1](el)],
  ["/enquiries/:id", async (el, { id }) => {
    const e = await api(`/api/crm/enquiries/${id}`);
    el.innerHTML = html`${head(e.ref, `${e.kind === "quotation" ? "Quotation request" : "Enquiry"} received ${fmtDateTime(e.created_at)} via ${e.source}`,
      html`<button class="btn brass sm" data-quote>Prepare quotation</button>${e.lead_id ? html`<a class="btn ghost sm" href="#/leads/${e.lead_id}">Open lead</a>` : ""}`)}
      <div class="grid2"><div>
        <div class="panel"><h2>Request</h2><p style="white-space:pre-wrap">${e.message}</p>
          <dl class="kv">${[["Products / services", e.products], ["Cargo type", e.cargo_type], ["Quantity", e.quantity], ["Origin", e.origin], ["Destination", e.destination], ["Incoterm", e.incoterm]].filter(([, v]) => v).map(([k, v]) => html`<dt>${k}</dt><dd>${v}</dd>`)}</dl>
          ${e.attachments.length ? html`<h4 style="margin-top:var(--s4)">Attachments</h4><ul>${e.attachments.map((a) => html`<li><a href="/api/crm/attachments/${a.id}">${a.name}</a> <span class="small muted">${Math.round(a.size / 1024)} KB</span></li>`)}</ul>` : ""}
        </div>
        ${timelineBlock(e.timeline, { entityType: "enquiry", entityId: e.id, onAdded: reload })}
      </div><div>
        <div class="panel"><h2>Handling</h2>
          <form class="form" data-handle style="gap:var(--s3)">
            <div class="field"><label for="h-st">Status</label><select id="h-st" name="status">${meta.enquiry_statuses.map((s) => html`<option ${raw(s === e.status ? "selected" : "")}>${s}</option>`)}</select></div>
            <div class="field"><label for="h-as">Owner</label><select id="h-as" name="assigned_to_id">${staffOpts().map(([v, l]) => html`<option value="${v}" ${raw(String(v) === String(e.assigned_to_id ?? "") ? "selected" : "")}>${l}</option>`)}</select></div>
            <div class="field"><label for="h-dv">Business area</label><select id="h-dv" name="division">${divOpts().map(([v, l]) => html`<option value="${v}" ${raw(v === e.division ? "selected" : "")}>${l}</option>`)}</select></div>
            <div><button class="btn sm">Save changes</button></div></form></div>
        <div class="panel"><h2>Contact</h2><dl class="kv"><dt>Name</dt><dd>${e.full_name}</dd><dt>Email</dt><dd><a href="mailto:${e.email}">${e.email}</a></dd><dt>Phone</dt><dd>${e.phone || "—"}</dd><dt>Company</dt><dd>${e.company_id ? refLink(`#/companies/${e.company_id}`, e.company_name) : e.company_name || "—"}</dd><dt>Position</dt><dd>${e.position || "—"}</dd><dt>Country</dt><dd>${e.country || "—"}</dd></dl></div>
        <div class="panel"><h2>Follow-up task</h2><button class="btn ghost sm" data-task>Add follow-up task</button></div>
      </div></div>`.s;
    $("[data-handle]", el).addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const d = Object.fromEntries(new FormData(ev.target));
      d.assigned_to_id = d.assigned_to_id ? Number(d.assigned_to_id) : null;
      await api(`/api/crm/enquiries/${id}`, { method: "PATCH", body: d });
      toast("Enquiry updated"); reload();
    });
    on(el, "[data-quote]", () => quoteEditor({ company_id: e.company_id, contact_id: e.contact_id, enquiry_id: e.id, title: `${e.products || "Quotation"} – ${e.company_name || e.full_name}` }));
    on(el, "[data-task]", () => taskModal({ entity_type: "enquiry", entity_id: e.id, title: `Follow up ${e.ref}` }));
  }],

  // ---- leads
  ["/leads", async (el) => {
    const rows = await api("/api/crm/leads");
    el.innerHTML = html`${head("Leads", "Every lead with its source. Convert qualified leads into pipeline opportunities.", html`<button class="btn sm" data-new>Add lead</button>`)}
      ${table(rows, [
        { label: "Lead", render: (r) => html`<strong>${r.title}</strong><br><span class="small muted">${r.contact || ""}</span>` },
        { label: "Source", key: "source" }, { label: "Area", key: "division" }, { label: "Potential", key: "potential" },
        { label: "Status", render: (r) => pill(r.status) }, { label: "Owner", render: (r) => esc(staffName(r.assigned_to_id)) },
        { label: "Follow up", render: (r) => (r.follow_up_on && r.follow_up_on <= new Date().toISOString().slice(0, 10) && ["open", "qualified"].includes(r.status) ? html`<span class="pill overdue">${fmtDate(r.follow_up_on)}</span>` : fmtDate(r.follow_up_on)) }],
        { href: (r) => `/leads/${r.id}`, empty: "No leads yet." })}`.s;
    on(el, "[data-new]", () => leadModal());
  }],
  ["/leads/:id", async (el, { id }) => {
    const l = await api(`/api/crm/leads/${id}`);
    el.innerHTML = html`${head(l.title, `${l.source} lead, created ${fmtDate(l.created_at)}`,
      html`<button class="btn sm" data-edit>Edit lead</button>${l.status !== "converted" ? html`<button class="btn brass sm" data-convert>Convert to opportunity</button>` : ""}`)}
      <div class="grid2"><div>${timelineBlock(l.timeline, { entityType: "lead", entityId: l.id, onAdded: reload })}
        <div class="panel"><h2>Enquiries on this lead</h2>${table(l.enquiries, [{ label: "Reference", render: (r) => html`<span class="ref">${r.ref}</span>` }, { label: "Status", render: (r) => pill(r.status) }, { label: "Message", render: (r) => esc(r.message.slice(0, 120)) }], { href: (r) => `/enquiries/${r.id}`, empty: "None." })}</div></div>
      <div class="panel"><h2>Details</h2><dl class="kv"><dt>Status</dt><dd>${pill(l.status)}</dd><dt>Potential</dt><dd>${l.potential}</dd><dt>Area</dt><dd>${l.division}</dd><dt>Owner</dt><dd>${staffName(l.assigned_to_id)}</dd>
        <dt>Company</dt><dd>${l.company_id ? refLink(`#/companies/${l.company_id}`, l.company) : "—"}</dd><dt>Contact</dt><dd>${l.contact || "—"}</dd><dt>Follow up</dt><dd>${fmtDate(l.follow_up_on)}</dd><dt>Notes</dt><dd>${l.notes || "—"}</dd></dl></div></div>`.s;
    on(el, "[data-edit]", () => leadModal(l));
    on(el, "[data-convert]", () => formModal({ title: "Convert to opportunity", submitLabel: "Create opportunity", fields: [
      { name: "title", label: "Opportunity title", value: l.title, wide: true },
      { name: "value", label: "Expected value", type: "number", hint: "Leave blank if not yet known. Dashboards never estimate it." },
      { name: "currency", label: "Currency", value: "USD" }, { name: "expected_close", label: "Expected close", type: "date" }],
      onSubmit: async (d) => { const r = await api(`/api/crm/leads/${id}/convert`, { method: "POST", body: d }); toast("Opportunity created"); location.hash = `#/opportunities/${r.opportunity_id}`; } }));
  }],

  // ---- pipeline (kanban)
  ["/pipeline", async (el) => {
    const opps = await api("/api/crm/opportunities");
    el.innerHTML = html`${head("Pipeline", "Drag an opportunity to change its stage. Won and lost need a recorded reason.", html`<button class="btn sm" data-new>Add opportunity</button>`)}
      <div class="board">${meta.stages.map((s) => {
        const list = opps.filter((o) => o.stage_id === s.id);
        return html`<section class="col" data-stage="${s.id}" aria-label="${s.name}"><h3>${s.name}<span>${list.length}</span></h3>
          ${list.map((o) => html`<article class="card-opp" draggable="true" data-opp="${o.id}" tabindex="0"><strong>${o.title}</strong><div class="m"><span>${o.company || "No company"}</span><span>${o.value != null ? money(o.value, o.currency) : "Value not set"}</span></div></article>`)}</section>`;
      })}</div>`.s;
    on(el, "[data-new]", () => oppModal());
    $$(".card-opp", el).forEach((c) => {
      c.addEventListener("dragstart", (e) => e.dataTransfer.setData("text/plain", c.dataset.opp));
      c.addEventListener("click", () => (location.hash = `#/opportunities/${c.dataset.opp}`));
      c.addEventListener("keydown", (e) => e.key === "Enter" && (location.hash = `#/opportunities/${c.dataset.opp}`));
    });
    $$(".col", el).forEach((col) => {
      col.addEventListener("dragover", (e) => { e.preventDefault(); col.classList.add("drop"); });
      col.addEventListener("dragleave", () => col.classList.remove("drop"));
      col.addEventListener("drop", async (e) => {
        e.preventDefault(); col.classList.remove("drop");
        const oid = e.dataTransfer.getData("text/plain"), stage = meta.stages.find((s) => s.id === Number(col.dataset.stage));
        const move = async (extra = {}) => { await api(`/api/crm/opportunities/${oid}`, { method: "PATCH", body: { stage_id: stage.id, ...extra } }); toast(`Moved to ${stage.name}`); reload(); };
        if (stage.is_won || stage.is_lost) formModal({ title: `Mark as ${stage.name.toLowerCase()}`, submitLabel: `Mark ${stage.name.toLowerCase()}`, fields: [{ name: "outcome_reason", label: "Reason", type: "textarea", required: true }], onSubmit: move });
        else move().catch((er) => toast(er.message, true));
      });
    });
  }],
  ["/opportunities/:id", async (el, { id }) => {
    const o = await api(`/api/crm/opportunities/${id}`);
    el.innerHTML = html`${head(o.title, `${o.stage} stage`, html`<button class="btn sm" data-edit>Edit opportunity</button><button class="btn brass sm" data-quote>Prepare quotation</button>`)}
      <div class="grid2"><div>${timelineBlock(o.timeline, { entityType: "opportunity", entityId: o.id, onAdded: reload })}</div><div>
      <div class="panel"><h2>Details</h2><dl class="kv"><dt>Stage</dt><dd>${pill(o.stage)}</dd><dt>Value</dt><dd>${money(o.value, o.currency)}</dd><dt>Volume</dt><dd>${o.volume || "—"}</dd><dt>Area</dt><dd>${o.division}</dd>
        <dt>Company</dt><dd>${o.company_id ? refLink(`#/companies/${o.company_id}`, o.company) : "—"}</dd><dt>Owner</dt><dd>${staffName(o.owner_id)}</dd><dt>Expected close</dt><dd>${fmtDate(o.expected_close)}</dd><dt>Follow up</dt><dd>${fmtDate(o.follow_up_on)}</dd>${o.outcome_reason ? html`<dt>Outcome reason</dt><dd>${o.outcome_reason}</dd>` : ""}</dl></div>
      <div class="panel"><h2>Quotations</h2>${table(o.quotations, [{ label: "Reference", render: (r) => html`<span class="ref">${r.ref}</span>` }, { label: "Status", render: (r) => pill(r.status) }, { label: "Amount", num: true, render: (r) => money(r.amount, r.currency) }], { href: (r) => `/quotations/${r.id}`, empty: "No quotations yet." })}</div></div></div>`.s;
    on(el, "[data-edit]", () => oppModal(o));
    on(el, "[data-quote]", () => quoteEditor({ company_id: o.company_id, contact_id: o.contact_id, opportunity_id: o.id, title: o.title }));
  }],

  // ---- quotations
  ["/quotations", async (el) => {
    const rows = await api("/api/crm/quotations");
    el.innerHTML = html`${head("Quotations", "Drafts are reviewed and approved by a manager before they can be sent.", html`<button class="btn sm" data-new>New quotation</button>`)}
      ${table(rows, [
        { label: "Reference", render: (r) => html`<span class="ref">${r.ref}</span>` }, { label: "Title", key: "title" }, { label: "Company", key: "company" },
        { label: "Status", render: (r) => html`${pill(r.status)}${r.status === "Under Review" ? html`<br><span class="small muted">${r.approved_by_id ? "Approved, ready to send" : "Awaiting approval"}</span>` : ""}` },
        { label: "Amount", num: true, render: (r) => money(r.amount, r.currency) }, { label: "Valid until", render: (r) => fmtDate(r.valid_until) }],
        { href: (r) => `/quotations/${r.id}`, empty: "No quotations yet." })}`.s;
    on(el, "[data-new]", () => quoteEditor({}));
  }],
  ["/quotations/:id", async (el, { id }) => {
    const q = await api(`/api/crm/quotations/${id}`);
    const lines = q.lines_json ? JSON.parse(q.lines_json) : [];
    const editable = ["Draft", "Under Review"].includes(q.status);
    const actions = [];
    if (editable) actions.push(html`<button class="btn ghost sm" data-edit>Edit</button>`);
    if (q.status === "Draft") actions.push(html`<button class="btn sm" data-act="submit">Submit for approval</button>`);
    if (q.status === "Under Review" && !q.approved_by_id && can("manager")) actions.push(html`<button class="btn brass sm" data-act="approve">Approve</button>`);
    if (q.status === "Under Review" && q.approved_by_id) actions.push(html`<button class="btn brass sm" data-act="send">Send to customer</button>`);
    el.innerHTML = html`${head(`${q.ref}`, q.title, actions)}
      <div class="grid2"><div>
        <div class="panel"><h2>Lines</h2>${lines.length ? html`<div class="table-wrap"><table class="data"><thead><tr><th>Item</th><th class="num">Qty</th><th>Unit</th><th class="num">Unit price</th><th class="num">Total</th></tr></thead><tbody>
          ${lines.map((l) => html`<tr><td>${l.item}</td><td class="num">${l.qty}</td><td>${l.unit || ""}</td><td class="num">${money(Number(l.unit_price), q.currency)}</td><td class="num">${money(Number(l.qty) * Number(l.unit_price), q.currency)}</td></tr>`)}
          <tr><td colspan="4"><strong>Total</strong></td><td class="num"><strong>${money(q.amount, q.currency)}</strong></td></tr></tbody></table></div>` : html`<p class="muted">No lines yet. Edit the draft to add priced lines.</p>`}
          ${q.terms ? html`<h4 style="margin-top:var(--s4)">Terms</h4><p style="white-space:pre-wrap">${q.terms}</p>` : ""}</div>
        ${timelineBlock(q.timeline, { entityType: "quotation", entityId: q.id, onAdded: reload })}
      </div><div>
        <div class="panel"><h2>Status</h2><dl class="kv"><dt>Status</dt><dd>${pill(q.status)}</dd><dt>Company</dt><dd>${q.company_id ? refLink(`#/companies/${q.company_id}`, q.company) : "—"}</dd>
          <dt>Valid until</dt><dd>${fmtDate(q.valid_until)}</dd><dt>Prepared by</dt><dd>${staffName(q.created_by_id)}</dd><dt>Approved by</dt><dd>${q.approved_by_id ? `${staffName(q.approved_by_id)}, ${fmtDateTime(q.approved_at)}` : "Not yet approved"}</dd><dt>Sent</dt><dd>${fmtDateTime(q.sent_at)}</dd></dl></div>
        <div class="panel"><h2>Documents</h2>${q.attachments.length ? html`<ul>${q.attachments.map((a) => html`<li><a href="/api/crm/attachments/${a.id}">${a.name}</a>${a.customer_visible ? html` <span class="pill Sent">Shared with customer</span>` : ""}</li>`)}</ul>` : html`<p class="muted">No documents.</p>`}
          <form data-up class="toolbar"><input type="file" name="file" required aria-label="File"><label class="check"><input type="checkbox" name="customer_visible" value="true" checked> Visible to customer</label><button class="btn sm">Upload</button></form></div>
      </div></div>`.s;
    on(el, "[data-edit]", () => quoteEditor(q));
    on(el, "[data-act]", async (b) => {
      try { await api(`/api/crm/quotations/${id}/${b.dataset.act}`, { method: "POST" }); toast({ submit: "Submitted for approval", approve: "Quotation approved", send: "Quotation sent" }[b.dataset.act]); reload(); }
      catch (e) { toast(e.message, true); }
    });
    uploader(el, "quotation", q.id);
  }],

  // ---- companies & contacts
  ["/companies", async (el) => {
    const rows = await api("/api/crm/companies");
    el.innerHTML = html`${head("Companies", "Customers, suppliers, partners and prospects.", html`<button class="btn sm" data-new>Add company</button>`)}
      ${table(rows, [{ label: "Company", render: (r) => html`<strong>${r.name}</strong>` }, { label: "Type", key: "kind" }, { label: "Sector", key: "sector" }, { label: "Country", key: "country" }, { label: "Category", key: "category" }, { label: "Added", render: (r) => fmtDate(r.created_at) }],
        { href: (r) => `/companies/${r.id}`, empty: "No companies yet." })}`.s;
    on(el, "[data-new]", () => companyModal());
  }],
  ["/companies/:id", async (el, { id }) => {
    const c = await api(`/api/crm/companies/${id}`);
    el.innerHTML = html`${head(c.name, `${c.kind}${c.country ? ", " + c.country : ""}`, html`<button class="btn sm" data-edit>Edit company</button><button class="btn ghost sm" data-contact>Add contact</button>`)}
      <div class="grid2"><div>
        <div class="panel"><h2>Contacts</h2>${table(c.contacts, [{ label: "Name", key: "full_name" }, { label: "Position", key: "position" }, { label: "Email", key: "email" }, { label: "Phone", key: "phone" }], { empty: "No contacts." })}</div>
        <div class="panel"><h2>Enquiries</h2>${table(c.enquiries, [{ label: "Reference", render: (r) => html`<span class="ref">${r.ref}</span>` }, { label: "Type", key: "kind" }, { label: "Status", render: (r) => pill(r.status) }, { label: "Date", render: (r) => fmtDate(r.created_at) }], { href: (r) => `/enquiries/${r.id}`, empty: "None." })}</div>
        <div class="panel"><h2>Quotations</h2>${table(c.quotations, [{ label: "Reference", render: (r) => html`<span class="ref">${r.ref}</span>` }, { label: "Title", key: "title" }, { label: "Status", render: (r) => pill(r.status) }, { label: "Amount", num: true, render: (r) => money(r.amount, r.currency) }], { href: (r) => `/quotations/${r.id}`, empty: "None." })}</div>
        ${timelineBlock(c.timeline, { entityType: "company", entityId: c.id, onAdded: reload })}
      </div><div>
        <div class="panel"><h2>Details</h2><dl class="kv"><dt>Type</dt><dd>${c.kind}</dd><dt>Sector</dt><dd>${c.sector || "—"}</dd><dt>Category</dt><dd>${c.category || "—"}</dd><dt>City</dt><dd>${c.city || "—"}</dd><dt>Website</dt><dd>${c.website || "—"}</dd><dt>Notes</dt><dd>${c.notes || "—"}</dd></dl></div>
        <div class="panel"><h2>Documents</h2>${c.attachments.length ? html`<ul>${c.attachments.map((a) => html`<li><a href="/api/crm/attachments/${a.id}">${a.name}</a>${a.customer_visible ? " (shared)" : ""}</li>`)}</ul>` : html`<p class="muted">No documents.</p>`}
          <form data-up class="toolbar"><input type="file" name="file" required aria-label="File"><label class="check"><input type="checkbox" name="customer_visible" value="true"> Visible to customer</label><button class="btn sm">Upload</button></form></div>
      </div></div>`.s;
    on(el, "[data-edit]", () => companyModal(c));
    on(el, "[data-contact]", () => contactModal({ company_id: c.id }));
    uploader(el, "company", c.id);
  }],
  ["/contacts", async (el) => {
    const rows = await api("/api/crm/contacts");
    el.innerHTML = html`${head("Contacts", "", html`<button class="btn sm" data-new>Add contact</button>`)}
      ${table(rows, [{ label: "Name", render: (r) => html`<strong>${r.full_name}</strong>` }, { label: "Company", render: (r) => (r.company_id ? refLink(`#/companies/${r.company_id}`, r.company) : "—") }, { label: "Position", key: "position" }, { label: "Email", key: "email" }, { label: "Phone", key: "phone" }], { empty: "No contacts yet." })}`.s;
    on(el, "[data-new]", () => contactModal());
  }],

  // ---- tasks
  ["/tasks", async (el) => {
    const scope = location.hash.includes("all") ? "all" : "mine";
    const rows = await api(`/api/crm/tasks?scope=${scope}`);
    el.innerHTML = html`${head("Tasks", "Follow-ups and deadlines.", html`${can("manager") ? html`<a class="btn ghost sm" href="#/tasks${scope === "mine" ? "?all" : ""}">${scope === "mine" ? "Show everyone's tasks" : "Show my tasks"}</a>` : ""}<button class="btn sm" data-new>Add task</button>`)}
      ${table(rows, [
        { label: "Done", render: (r) => html`<input type="checkbox" data-done="${r.id}" ${raw(r.done ? "checked" : "")} aria-label="Mark ${r.title} done">` },
        { label: "Task", render: (r) => (r.done ? html`<s class="muted">${r.title}</s>` : html`<strong>${r.title}</strong>`) },
        { label: "Due", render: (r) => (r.overdue ? html`<span class="pill overdue">${fmtDate(r.due_on)}</span>` : fmtDate(r.due_on)) },
        { label: "Assignee", key: "assignee" },
        { label: "Related", render: (r) => (r.entity_type ? html`<a href="#/${r.entity_type === "opportunity" ? "opportunities" : r.entity_type + "s"}/${r.entity_id}">${r.entity_type} #${r.entity_id}</a>` : "—") }],
        { empty: "No tasks.", emptyHint: " Add follow-ups from any enquiry, lead or opportunity." })}`.s;
    $$("[data-done]", el).forEach((c) => c.addEventListener("change", async () => { await api(`/api/crm/tasks/${c.dataset.done}`, { method: "PATCH", body: { done: c.checked } }); reload(); }));
    on(el, "[data-new]", () => taskModal({}));
  }],
  ["/tasks\\?all", (el) => routes.find((r) => r[0] === "/tasks")[1](el)],

  // ---- shipments
  ["/shipments", async (el) => {
    const [rows, cos] = await Promise.all([api("/api/admin/shipments"), api("/api/crm/companies")]);
    el.innerHTML = html`${head("Shipments", "Manual updates are labelled as such to customers. Carrier feeds update automatically through the tracking webhook.", html`<button class="btn sm" data-new>Add shipment</button>`)}
      ${table(rows, [
        { label: "Reference", render: (r) => html`<span class="ref">${r.reference}</span>` }, { label: "Customer", key: "company" },
        { label: "Route", render: (r) => esc(`${r.origin || "—"} to ${r.destination || "—"}`) }, { label: "Mode", key: "mode" },
        { label: "Status", render: (r) => pill(r.status) }, { label: "ETA", render: (r) => fmtDate(r.eta) },
        { label: "Source", render: (r) => (r.data_source === "provider" ? `Carrier feed ${fmtDateTime(r.last_synced_at)}` : "Manual") },
        { label: "", render: (r) => html`<button class="btn ghost sm" data-ev="${r.id}">Add status</button> <button class="btn ghost sm" data-ed="${r.id}">Edit</button>` }],
        { empty: "No shipments recorded." })}`.s;
    const coOpts = [["", "Choose customer"], ...cos.map((c) => [c.id, c.name])];
    const shipModal = (s = {}) => formModal({ title: s.id ? `Edit ${s.reference}` : "Add shipment", fields: [
      ...(s.id ? [] : [{ name: "reference", label: "Reference", required: true }]),
      { name: "company_id", label: "Customer", type: "select", options: coOpts, value: s.company_id, int: true },
      { name: "mode", label: "Mode", type: "select", options: [["sea", "Sea"], ["air", "Air"], ["road", "Road"]], value: s.mode },
      { name: "carrier", label: "Carrier", value: s.carrier }, { name: "container_no", label: "Container / AWB number", value: s.container_no },
      { name: "origin", label: "Origin", value: s.origin }, { name: "destination", label: "Destination", value: s.destination },
      { name: "eta", label: "Estimated arrival", type: "date", value: s.eta }],
      onSubmit: async (d) => { await api("/api/admin/shipments", { method: "POST", body: { ...d, id: s.id } }); toast("Shipment saved"); reload(); } });
    on(el, "[data-new]", () => shipModal());
    on(el, "[data-ed]", (b) => shipModal(rows.find((r) => r.id === Number(b.dataset.ed))));
    on(el, "[data-ev]", (b) => formModal({ title: "Add status update", submitLabel: "Add update", fields: [
      { name: "status", label: "Status", type: "select", options: ["Booked", "Cargo received", "Loaded", "Departed", "In transit", "Transhipment", "Arrived", "Customs clearance", "Out for delivery", "Delivered", "On hold"].map((s) => [s, s]) },
      { name: "location", label: "Location" }, { name: "note", label: "Note for customer", type: "textarea", rows: 2 }],
      onSubmit: async (d) => { await api(`/api/admin/shipments/${b.dataset.ev}/events`, { method: "POST", body: d }); toast("Customer notified"); reload(); } }));
  }],

  // ---- website: catalogue
  ["/catalogue", async (el) => {
    const rows = await api("/api/admin/products");
    el.innerHTML = html`${head("Catalogue", "Products appear on the website only when published. Do not publish stock, availability or prices.", can("manager") ? html`<button class="btn sm" data-new>Add product</button>` : "")}
      ${table(rows, [{ label: "Product", render: (r) => html`<strong>${r.name}</strong><br><span class="small muted">/commodities/${r.slug}</span>` }, { label: "Category", key: "category" }, { label: "Origin", key: "origin" },
        { label: "Website", render: (r) => (r.published ? html`<span class="pill Won">Published</span>` : html`<span class="pill Draft">Draft</span>`) },
        { label: "", render: (r) => (can("manager") ? html`<button class="btn ghost sm" data-ed="${r.id}">Edit</button>` : "") }], { empty: "No products yet." })}`.s;
    const pm = (p = {}) => formModal({ title: p.id ? `Edit ${p.name}` : "Add product", fields: [
      { name: "name", label: "Name", value: p.name, required: true }, { name: "category", label: "Category", value: p.category, required: true },
      { name: "origin", label: "Origin", value: p.origin }, { name: "packaging", label: "Packaging / quantity", value: p.packaging },
      { name: "summary", label: "Short summary (search results, listings)", value: p.summary, wide: true },
      { name: "description", label: "Description", type: "textarea", value: p.description },
      { name: "specs_json", label: "Specifications (JSON)", type: "textarea", value: p.specs_json, keepEmpty: true, hint: 'Example: [{"label":"Moisture","value":"max 14%"}]' },
      { name: "image_url", label: "Image URL", value: p.image_url, wide: true }, { name: "position", label: "Sort order", type: "number", value: p.position ?? 0 },
      { name: "published", label: "Published", type: "checkbox", value: p.published, checkLabel: "Publish on the website (approved by TIG Group)" }],
      onSubmit: async (d) => { await api("/api/admin/products", { method: "POST", body: { ...d, id: p.id } }); toast("Product saved"); reload(); } });
    on(el, "[data-new]", () => pm());
    on(el, "[data-ed]", (b) => pm(rows.find((r) => r.id === Number(b.dataset.ed))));
  }],

  // ---- website: content
  ["/content", async (el) => {
    const rows = await api("/api/admin/content");
    el.innerHTML = html`${head("Page content", "Text shown on the public pages. Unapproved text never appears on the live site.")}
      ${table(rows, [{ label: "Block", render: (r) => html`<strong>${r.key}</strong>${r.title ? html`<br><span class="small muted">${r.title}</span>` : ""}` },
        { label: "Text", render: (r) => esc((r.body || "").slice(0, 140) + ((r.body || "").length > 140 ? "…" : "")) },
        { label: "Status", render: (r) => (r.approved ? html`<span class="pill Won">Approved</span>` : html`<span class="pill Draft">Awaiting approval</span>`) },
        { label: "", render: (r) => (can("manager") ? html`<button class="btn ghost sm" data-ed="${r.key}">Edit</button>` : "") }], { empty: "No content blocks." })}`.s;
    on(el, "[data-ed]", (b) => {
      const c = rows.find((r) => r.key === b.dataset.ed);
      formModal({ title: `Edit ${c.key}`, fields: [{ name: "title", label: "Heading", value: c.title, wide: true },
        { name: "body", label: "Text", type: "textarea", rows: 10, value: c.body, keepEmpty: true, hint: "Blank line = new paragraph. Lines starting with “- ” become a list." },
        { name: "approved", label: "Approved", type: "checkbox", value: c.approved, checkLabel: "TIG Group has approved this text for publication" }],
        onSubmit: async (d) => { await api(`/api/admin/content/${c.key}`, { method: "PUT", body: d }); toast("Content saved"); reload(); } });
    });
  }],

  // ---- website: AI knowledge
  ["/knowledge", async (el) => {
    const rows = await api("/api/admin/knowledge");
    el.innerHTML = html`${head("AI knowledge", "The assistant answers only from approved entries here and from published products.", can("manager") ? html`<button class="btn sm" data-new>Add entry</button>` : "")}
      ${table(rows, [{ label: "Entry", render: (r) => html`<strong>${r.title}</strong><br><span class="small muted">${(r.body || "").slice(0, 120)}</span>` }, { label: "Links to", key: "url" },
        { label: "Status", render: (r) => (r.approved ? html`<span class="pill Won">Approved</span>` : html`<span class="pill Draft">Not used</span>`) },
        { label: "", render: (r) => (can("manager") ? html`<button class="btn ghost sm" data-ed="${r.id}">Edit</button> <button class="btn ghost sm" data-del="${r.id}">Delete</button>` : "") }], { empty: "No knowledge entries.", emptyHint: " Until entries are approved, the assistant directs visitors to the enquiry form." })}
      <div class="panel" style="margin-top:var(--s4)"><h2>Test the assistant</h2><form class="toolbar" data-try><input name="q" placeholder="Ask a question a visitor might ask" style="flex:1;min-width:16rem" required><button class="btn sm">Ask</button></form><div data-answer style="margin-top:var(--s3)"></div></div>`.s;
    const km = (k = {}) => formModal({ title: k.id ? "Edit entry" : "Add entry", fields: [
      { name: "title", label: "Title", value: k.title, required: true, wide: true }, { name: "body", label: "Approved text", type: "textarea", rows: 8, value: k.body, required: true },
      { name: "url", label: "Page to link (e.g. /logistics)", value: k.url, wide: true },
      { name: "approved", label: "Approved", type: "checkbox", value: k.approved, checkLabel: "Approved for the assistant to use" }],
      onSubmit: async (d) => { await api("/api/admin/knowledge", { method: "POST", body: { ...d, id: k.id } }); toast("Entry saved"); reload(); } });
    on(el, "[data-new]", () => km());
    on(el, "[data-ed]", (b) => km(rows.find((r) => r.id === Number(b.dataset.ed))));
    on(el, "[data-del]", async (b) => { if (await confirmModal("Delete this entry?", "The assistant will stop using it immediately.", "Delete entry")) { await api(`/api/admin/knowledge/${b.dataset.del}`, { method: "DELETE" }); reload(); } });
    $("[data-try]", el).addEventListener("submit", async (e) => {
      e.preventDefault();
      const r = await api("/api/public/assistant", { method: "POST", body: { message: e.target.q.value } });
      $("[data-answer]", el).innerHTML = html`<div class="msg bot" style="max-width:none">${r.answer}${r.sources?.length ? html`<span class="src">Sources: ${r.sources.map((s) => s.title).join(", ")}</span>` : ""}${r.handoff ? html`<span class="src">Would offer hand-off to the team.</span>` : ""}</div>`.s;
    });
  }],

  // ---- admin: users
  ["/users", async (el) => {
    const [rows, cos] = await Promise.all([api("/api/admin/users"), api("/api/crm/companies")]);
    const coName = (id) => cos.find((c) => c.id === id)?.name || "—";
    el.innerHTML = html`${head("Users", "Staff, managers, administrators and customer accounts. Suspending a user signs them out everywhere.", html`<button class="btn sm" data-new>Add user</button>`)}
      ${table(rows, [{ label: "Name", render: (r) => html`<strong>${r.full_name}</strong><br><span class="small muted">${r.email}</span>` }, { label: "Role", key: "role" },
        { label: "Company", render: (r) => esc(r.role === "customer" ? coName(r.company_id) : "—") },
        { label: "Status", render: (r) => (r.is_active ? html`<span class="pill Won">Active</span>` : html`<span class="pill Lost">Suspended</span>`) },
        { label: "Two-step", render: (r) => (r.mfa_enabled ? "On" : r.role === "customer" ? "—" : html`<span class="muted">Off</span>`) },
        { label: "Last sign-in", render: (r) => fmtDateTime(r.last_login_at) },
        { label: "", render: (r) => html`<button class="btn ghost sm" data-ed="${r.id}">Manage</button>` }])}`.s;
    on(el, "[data-new]", () => formModal({ title: "Add user", fields: [
      { name: "full_name", label: "Full name", required: true }, { name: "email", label: "Email", type: "email", required: true },
      { name: "role", label: "Role", type: "select", options: [["staff", "Staff"], ["manager", "Manager"], ["admin", "Administrator"], ["customer", "Customer"]] },
      { name: "company_id", label: "Company (customers)", type: "select", options: [["", "None"], ...cos.map((c) => [c.id, c.name])], int: true },
      { name: "password", label: "Temporary password", type: "password", required: true, wide: true, hint: "Share it securely; ask the user to change it after first sign-in." }],
      onSubmit: async (d) => { await api("/api/admin/users", { method: "POST", body: d }); toast("User created"); reload(); } }));
    on(el, "[data-ed]", (b) => {
      const u = rows.find((r) => r.id === Number(b.dataset.ed));
      formModal({ title: `Manage ${u.full_name}`, fields: [
        { name: "role", label: "Role", type: "select", value: u.role, options: [["customer", "Customer"], ["staff", "Staff"], ["manager", "Manager"], ["admin", "Administrator"]] },
        { name: "company_id", label: "Company", type: "select", value: u.company_id, options: [["", "None"], ...cos.map((c) => [c.id, c.name])], int: true },
        { name: "is_active", label: "Active", type: "checkbox", value: u.is_active, checkLabel: "Account active (untick to suspend and sign out)" },
        { name: "reset_mfa", label: "Reset", type: "checkbox", value: false, checkLabel: "Reset two-step sign-in (lost phone)" },
        { name: "new_password", label: "Set a new password", type: "password", wide: true, hint: "Leave blank to keep the current password." }],
        onSubmit: async (d) => { if (!d.new_password) delete d.new_password; await api(`/api/admin/users/${u.id}`, { method: "PATCH", body: d }); toast("User updated"); reload(); } });
    });
  }],

  // ---- admin: audit log
  ["/audit", async (el) => {
    const rows = await api("/api/admin/audit");
    el.innerHTML = html`${head("Activity log", "Sign-ins, permission changes, approvals, exports, downloads and content changes. Latest 500 entries.")}
      ${table(rows, [{ label: "When", render: (r) => fmtDateTime(r.created_at) }, { label: "User", key: "user" }, { label: "Action", render: (r) => html`<code>${r.action}</code>` },
        { label: "Record", render: (r) => (r.entity_type ? esc(`${r.entity_type} #${r.entity_id ?? ""}`) : "—") }, { label: "Detail", key: "detail" }, { label: "IP", key: "ip_address" }])}`.s;
  }],

  // ---- admin: system (integrations, email outbox, exports, backups)
  ["/system", async (el) => {
    const [s, backups] = await Promise.all([api("/api/admin/integrations"), api("/api/admin/backups")]);
    const yes = (v) => (v ? html`<span class="pill Won">Connected</span>` : html`<span class="pill Closed">Not configured</span>`);
    el.innerHTML = html`${head("System", "Integrations, email delivery, data export and backups.")}
      <div class="grid2"><div>
        <div class="panel"><h2>Email outbox</h2><p class="small muted">Every email is stored before sending. Failed sends retry up to 5 times.</p>
          ${table(s.email_outbox.slice(0, 25), [{ label: "To", key: "to" }, { label: "Subject", key: "subject" }, { label: "Status", render: (r) => pill(r.status) }, { label: "Tries", key: "attempts", num: true }, { label: "When", render: (r) => fmtDateTime(r.created_at) }], { empty: "No emails yet." })}
          <p style="margin-top:var(--s3)"><button class="btn ghost sm" data-retry>Retry failed emails</button></p></div>
        <div class="panel"><h2>Integration errors</h2>${table(s.errors.slice(0, 25), [{ label: "Integration", key: "integration" }, { label: "Status", key: "status" }, { label: "Detail", key: "detail" }, { label: "When", render: (r) => fmtDateTime(r.created_at) }], { empty: "No integration errors recorded." })}</div>
      </div><div>
        <div class="panel"><h2>Integrations</h2><dl class="kv"><dt>Email (SMTP)</dt><dd>${yes(s.config.smtp)}</dd><dt>AI provider</dt><dd>${s.config.ai_key ? s.config.ai_provider : html`Extractive mode (no AI cost)`}</dd><dt>Spam protection</dt><dd>${s.config.turnstile ? yes(true) : "Honeypot + rate limit"}</dd><dt>Analytics</dt><dd>${yes(s.config.analytics)}</dd><dt>Tracking webhook</dt><dd>${yes(s.config.tracking_webhook)}</dd></dl></div>
        <div class="panel"><h2>Export data</h2><p class="small muted">CSV files of CRM records. Each export is logged.</p><ul>${["companies", "contacts", "enquiries", "leads", "opportunities", "quotations", "subscribers"].map((n) => html`<li><a href="/api/admin/export/${n}.csv">${n[0].toUpperCase() + n.slice(1)}</a></li>`)}</ul></div>
        <div class="panel"><h2>Backups</h2><p class="small muted">Automated backups run on the server schedule. Run one now before major changes.</p>
          <button class="btn sm" data-backup>Back up now</button>
          ${backups.length ? html`<ul class="small" style="margin-top:var(--s3)">${backups.slice(0, 8).map((b) => html`<li>${b.name} (${Math.round(b.size / 1024)} KB)</li>`)}</ul>` : html`<p class="muted">No backups in the local folder yet.</p>`}</div>
      </div></div>`.s;
    on(el, "[data-retry]", async () => { const r = await api("/api/admin/integrations/retry-email", { method: "POST" }); toast(`Processed ${r.processed}, sent ${r.sent}, failed ${r.failed}`); reload(); });
    on(el, "[data-backup]", async (b) => { b.disabled = true; try { const r = await api("/api/admin/backups", { method: "POST" }); toast(`Backup created: ${r.name}`); reload(); } catch (e) { toast(e.message, true); b.disabled = false; } });
  }],

  // ---- admin: pipeline stages
  ["/settings", async (el) => {
    const stages = meta.stages.map((s) => ({ ...s }));
    const draw = () => {
      el.innerHTML = html`${head("Pipeline settings", "Rename, reorder and add stages. Keep one Won and one Lost stage.")}
        <div class="panel"><table class="lines"><thead><tr><th>Order</th><th>Stage name</th><th>Probability %</th><th>Won</th><th>Lost</th><th></th></tr></thead><tbody>
        ${stages.map((s, i) => html`<tr><td><button class="btn ghost sm" data-up="${i}" aria-label="Move up" ${raw(i ? "" : "disabled")}>↑</button></td><td><input data-k="name" data-i="${i}" value="${s.name}" aria-label="Stage name"></td><td><input data-k="probability" data-i="${i}" type="number" min="0" max="100" value="${s.probability}" aria-label="Probability"></td>
          <td><input type="radio" name="won" data-flag="is_won" data-i="${i}" ${raw(s.is_won ? "checked" : "")} aria-label="Won stage"></td><td><input type="radio" name="lost" data-flag="is_lost" data-i="${i}" ${raw(s.is_lost ? "checked" : "")} aria-label="Lost stage"></td>
          <td class="x"><button data-rm="${i}" aria-label="Remove stage">×</button></td></tr>`)}</tbody></table>
        <div class="toolbar" style="margin-top:var(--s4)"><button class="btn ghost sm" data-add>Add stage</button><button class="btn sm" data-save>Save pipeline</button></div></div>`.s;
      $$("[data-k]", el).forEach((i) => i.addEventListener("input", () => (stages[i.dataset.i][i.dataset.k] = i.dataset.k === "probability" ? Number(i.value) : i.value)));
      $$("[data-flag]", el).forEach((r) => r.addEventListener("change", () => stages.forEach((s, idx) => (s[r.dataset.flag] = idx === Number(r.dataset.i)))));
      on(el, "[data-up]", (b) => { const i = Number(b.dataset.up); [stages[i - 1], stages[i]] = [stages[i], stages[i - 1]]; draw(); });
      on(el, "[data-rm]", (b) => { stages.splice(Number(b.dataset.rm), 1); draw(); });
      on(el, "[data-add]", () => { stages.splice(Math.max(stages.length - 2, 0), 0, { name: "New stage", probability: 50, is_won: false, is_lost: false }); draw(); });
      on(el, "[data-save]", async () => { try { await api("/api/admin/stages", { method: "PUT", body: stages }); meta = await api("/api/crm/meta"); toast("Pipeline saved"); } catch (e) { toast(e.message, true); } });
    };
    draw();
  }],

  // ---- account
  ["/account", async (el) => {
    el.innerHTML = html`${head("Account", me.email)}<div class="grid2"><div class="panel"><h2>Two-step sign-in</h2>
      <p>${me.mfa_enabled ? "On. You enter a code from your authenticator app at each sign-in." : "Off. Managers and administrators must turn this on before using administrator tools in production."}</p>
      <button class="btn sm" data-mfa>${me.mfa_enabled ? "Set up again on a new phone" : "Turn on two-step sign-in"}</button></div>
      <div class="panel"><h2>Password</h2><button class="btn ghost sm" data-pw>Change password</button></div></div>`.s;
    on(el, "[data-mfa]", () => mfaSetup(async () => { me = await api("/api/auth/me"); reload(); }));
    on(el, "[data-pw]", () => formModal({ title: "Change password", fields: [{ name: "current_password", label: "Current password", type: "password", required: true, wide: true }, { name: "new_password", label: "New password", type: "password", required: true, wide: true }],
      onSubmit: async (d) => { await api("/api/auth/password", { method: "POST", body: d }); toast("Password changed"); } }));
  }],
];

// ---------------- modals ----------------
function uploader(el, type, id) {
  $("[data-up]", el)?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    fd.set("entity_type", type); fd.set("entity_id", id);
    fd.set("customer_visible", fd.has("customer_visible") ? "true" : "false");
    try { await api("/api/crm/attachments", { method: "POST", form: fd }); toast("Document uploaded"); reload(); }
    catch (er) { toast(er.message, true); }
  });
}

async function companyModal(c = {}) {
  formModal({ title: c.id ? `Edit ${c.name}` : "Add company", fields: [
    { name: "name", label: "Company name", value: c.name, required: true, wide: true },
    { name: "kind", label: "Type", type: "select", value: c.kind || "prospect", options: meta.company_kinds.map((k) => [k, k[0].toUpperCase() + k.slice(1)]) },
    { name: "category", label: "Category", value: c.category }, { name: "sector", label: "Sector", value: c.sector },
    { name: "country", label: "Country", value: c.country }, { name: "city", label: "City", value: c.city }, { name: "website", label: "Website", value: c.website },
    { name: "owner_id", label: "Account owner", type: "select", options: staffOpts(), value: c.owner_id, int: true }, { name: "notes", label: "Notes", type: "textarea", value: c.notes }],
    onSubmit: async (d) => {
      const r = c.id ? await api(`/api/crm/companies/${c.id}`, { method: "PATCH", body: d }) : await api("/api/crm/companies", { method: "POST", body: d });
      toast("Company saved"); location.hash = `#/companies/${r.id}`; reload();
    } });
}

async function contactModal(c = {}) {
  const cos = await api("/api/crm/companies");
  formModal({ title: "Add contact", fields: [
    { name: "full_name", label: "Full name", required: true }, { name: "position", label: "Position" },
    { name: "email", label: "Email", type: "email" }, { name: "phone", label: "Phone" },
    { name: "company_id", label: "Company", type: "select", value: c.company_id, options: [["", "None"], ...cos.map((x) => [x.id, x.name])], int: true }, { name: "country", label: "Country" }],
    onSubmit: async (d) => { await api("/api/crm/contacts", { method: "POST", body: d }); toast("Contact added"); reload(); } });
}

async function leadModal(l = {}) {
  const cos = await api("/api/crm/companies");
  formModal({ title: l.id ? "Edit lead" : "Add lead", fields: [
    { name: "title", label: "Lead title", value: l.title, required: true, wide: true },
    { name: "source", label: "Source", type: "select", value: l.source || "manual", options: ["manual", "website", "ai-assistant", "linkedin", "facebook", "instagram", "referral", "event", "email", "phone"].map((s) => [s, s]) },
    { name: "division", label: "Business area", type: "select", value: l.division, options: divOpts() },
    { name: "potential", label: "Potential", type: "select", value: l.potential || "unrated", options: ["unrated", "low", "medium", "high"].map((s) => [s, s]) },
    ...(l.id ? [{ name: "status", label: "Status", type: "select", value: l.status, options: ["open", "qualified", "disqualified"].map((s) => [s, s]) }] : []),
    { name: "company_id", label: "Company", type: "select", value: l.company_id, options: [["", "None"], ...cos.map((c) => [c.id, c.name])], int: true },
    { name: "assigned_to_id", label: "Owner", type: "select", value: l.assigned_to_id, options: staffOpts(), int: true },
    { name: "follow_up_on", label: "Follow up on", type: "date", value: l.follow_up_on },
    { name: "notes", label: "Notes", type: "textarea", value: l.notes, hint: "Required when disqualifying: record the reason." }],
    onSubmit: async (d) => {
      const r = l.id ? await api(`/api/crm/leads/${l.id}`, { method: "PATCH", body: d }) : await api("/api/crm/leads", { method: "POST", body: d });
      toast("Lead saved"); location.hash = `#/leads/${r.id}`; reload();
    } });
}

async function oppModal(o = {}) {
  const cos = await api("/api/crm/companies");
  formModal({ title: o.id ? "Edit opportunity" : "Add opportunity", fields: [
    { name: "title", label: "Title", value: o.title, required: true, wide: true },
    { name: "company_id", label: "Company", type: "select", value: o.company_id, options: [["", "None"], ...cos.map((c) => [c.id, c.name])], int: true },
    { name: "division", label: "Business area", type: "select", value: o.division, options: divOpts() },
    { name: "value", label: "Expected value", type: "number", value: o.value, hint: "Blank = not known yet" }, { name: "currency", label: "Currency", value: o.currency || "USD" },
    { name: "volume", label: "Business volume", value: o.volume, hint: "e.g. 2,000 MT per quarter" },
    { name: "expected_close", label: "Expected close", type: "date", value: o.expected_close }, { name: "follow_up_on", label: "Follow up on", type: "date", value: o.follow_up_on }],
    onSubmit: async (d) => {
      const r = o.id ? await api(`/api/crm/opportunities/${o.id}`, { method: "PATCH", body: d }) : await api("/api/crm/opportunities", { method: "POST", body: d });
      toast("Opportunity saved"); location.hash = `#/opportunities/${r.id}`; reload();
    } });
}

function taskModal(t = {}) {
  formModal({ title: "Add task", fields: [
    { name: "title", label: "Task", value: t.title, required: true, wide: true }, { name: "due_on", label: "Due", type: "date" },
    { name: "assignee_id", label: "Assignee", type: "select", options: meta.staff.map((s) => [s.id, s.name]), value: me.id, int: true }],
    onSubmit: async (d) => { await api("/api/crm/tasks", { method: "POST", body: { ...d, entity_type: t.entity_type, entity_id: t.entity_id } }); toast("Task added"); } });
}

async function quoteEditor(q = {}) {
  const cos = await api("/api/crm/companies");
  let lines = q.lines_json ? JSON.parse(q.lines_json) : [{ item: "", qty: 1, unit: "MT", unit_price: "" }];
  const linesHtml = () => html`<h4 style="margin-top:var(--s4)">Lines</h4><table class="lines"><thead><tr><th>Item</th><th>Qty</th><th>Unit</th><th>Unit price</th><th></th></tr></thead><tbody data-lines>
    ${lines.map((l, i) => html`<tr><td><input data-l="item" data-i="${i}" value="${l.item}" aria-label="Item"></td><td><input data-l="qty" data-i="${i}" type="number" step="any" value="${l.qty}" aria-label="Quantity"></td><td><input data-l="unit" data-i="${i}" value="${l.unit || ""}" aria-label="Unit"></td><td><input data-l="unit_price" data-i="${i}" type="number" step="any" value="${l.unit_price}" aria-label="Unit price"></td><td class="x"><button type="button" data-rm="${i}" aria-label="Remove line">×</button></td></tr>`)}
    </tbody></table><button type="button" class="btn ghost sm" data-addline style="margin-top:var(--s2)">Add line</button><p class="small muted">Saving a draft resets any earlier approval. Nothing reaches the customer until a manager approves it.</p>`.s;
  const dlg = formModal({ title: q.id ? `Edit ${q.ref}` : "New quotation", submitLabel: "Save draft", extra: `<div data-lines-wrap>${linesHtml()}</div>`, fields: [
    { name: "title", label: "Title", value: q.title, required: true, wide: true },
    { name: "company_id", label: "Customer company", type: "select", required: true, value: q.company_id, options: [["", "Choose…"], ...cos.map((c) => [c.id, c.name])], int: true },
    { name: "currency", label: "Currency", value: q.currency || "USD", required: true },
    { name: "valid_until", label: "Valid until", type: "date", value: q.valid_until || new Date(Date.now() + 14 * 864e5).toISOString().slice(0, 10) },
    { name: "terms", label: "Terms (Incoterm, payment, delivery)", type: "textarea", value: q.terms }],
    onSubmit: async (d) => {
      const body = { ...d, lines: lines.filter((l) => l.item), contact_id: q.contact_id || null, opportunity_id: q.opportunity_id || null, enquiry_id: q.enquiry_id || null };
      const r = q.id ? await api(`/api/crm/quotations/${q.id}`, { method: "PATCH", body }) : await api("/api/crm/quotations", { method: "POST", body });
      toast("Draft saved"); location.hash = `#/quotations/${r.id}`; reload();
    } });
  const wrap = $("[data-lines-wrap]", dlg);
  const bind = () => {
    $$("[data-l]", wrap).forEach((i) => i.addEventListener("input", () => (lines[i.dataset.i][i.dataset.l] = i.value)));
    $$("[data-rm]", wrap).forEach((b) => b.addEventListener("click", () => { lines.splice(Number(b.dataset.rm), 1); wrap.innerHTML = linesHtml(); bind(); }));
    $("[data-addline]", wrap).addEventListener("click", () => { lines.push({ item: "", qty: 1, unit: "MT", unit_price: "" }); wrap.innerHTML = linesHtml(); bind(); });
  };
  bind();
}

boot();
