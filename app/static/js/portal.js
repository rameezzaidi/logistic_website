// Customer portal.
import { $, $$, api, appShell, authScreen, esc, fmtDate, fmtDateTime, formModal, html, icon, money, pill, raw, router, signOut, table, toast } from "./app-core.js";

const root = $("#root");
let me = null;

async function boot() {
  try { me = await api("/api/auth/me"); } catch { me = null; }
  if (!me) return authScreen({ mount: root, onDone: () => boot() });
  if (me.role !== "customer") { location.href = "/staff"; return; }
  shell();
}

let ui = null;
const NAV = [["", [["#/", "Overview", "home"], ["#/enquiries", "Enquiries", "inbox"], ["#/quotations", "Quotations", "file", "quotes"],
  ["#/shipments", "Shipments", "ship"], ["#/documents", "Documents", "doc"], ["#/notifications", "Notifications", "bell", "unread"], ["#/account", "Account", "user"]]]];

function shell() {
  ui = appShell(root, {
    title: "pages", subtitle: "CUSTOMER PORTAL", groups: NAV,
    me: { full_name: me.full_name, sub: me.company || "Customer account" },
    onSignOut: signOut,
  });
  router(routes, ui.view, (path) => { ui.setActive(path); refreshBadges(); });
}

async function refreshBadges() {
  const s = await api("/api/portal/summary").catch(() => null);
  if (s) ui.setBadges({ quotes: s.quotations_awaiting, unread: s.unread });
}

const head = (title, sub, actions = "") => html`<div class="view-head"><div><h1>${title}</h1>${sub ? html`<p class="sub">${sub}</p>` : ""}</div><div class="toolbar">${raw(String(actions))}</div></div>`;

function requestModal(kind = "quotation") {
  api("/api/public/products").then((products) => {
    formModal({
      title: kind === "quotation" ? "Request a quotation" : "Send an enquiry",
      submitLabel: kind === "quotation" ? "Send quotation request" : "Send enquiry",
      fields: [
        { name: "division", label: "Business area", type: "select", options: [["commodities", "Commodities"], ["logistics", "Logistics"], ["general", "General"]] },
        ...(kind === "quotation" ? [
          { name: "products", label: "Products or services", type: "select", required: true, options: [["", "Choose…"], ...products.map((p) => [p.name, p.name]), ["Logistics service", "Logistics service"]] },
          { name: "quantity", label: "Quantity" }, { name: "destination", label: "Delivery destination" },
        ] : []),
        { name: "message", label: "Details", type: "textarea", required: true, rows: 5 },
      ],
      onSubmit: async (d) => {
        const fd = new FormData();
        Object.entries({ ...d, kind, full_name: me.full_name, email: me.email, phone: me.phone || "", company_name: me.company || "", consent: "on" })
          .forEach(([k, v]) => v !== null && v !== undefined && fd.append(k, v));
        const r = await api("/api/public/enquiries", { method: "POST", form: fd });
        toast(`Registered as ${r.ref}`);
        location.hash = "#/enquiries";
        dispatchEvent(new HashChangeEvent("hashchange"));
      },
    });
  });
}

const routes = [
  ["/", async (el) => {
    const s = await api("/api/portal/summary");
    const daysLeft = (d) => (d ? Math.ceil((new Date(d + "T23:59:59") - new Date()) / 864e5) : null);
    const modeIcon = { sea: "ship", air: "bolt", road: "box" };
    el.innerHTML = html`<div class="dash">
      <section class="hero-band"><img class="wm" src="/assets/logo-512.png" alt="">
        <div class="eyebrow">TIG // CUSTOMER PORTAL</div>
        <h1>Welcome back, ${me.full_name.split(" ")[0]}</h1>
        <p>${me.company ? `${me.company}. ` : ""}Follow your requests, review quotations and track shipments with TIG Group.</p>
        <div class="actions"><button class="btn" data-req="quotation">${icon("plus")} Request a quotation</button><button class="btn ghost" data-req="enquiry">Send an enquiry</button></div></section>
      <div class="grid4">
        <a class="kpi" href="#/enquiries"><div class="k-top"><span>Open enquiries</span><span class="k-ic">${icon("inbox")}</span></div><div class="k-val">${s.open_enquiries}</div><div class="k-foot">${s.total_enquiries} sent in total</div></a>
        <a class="kpi ${s.quotations_awaiting ? "warn" : ""}" href="#/quotations"><div class="k-top"><span>Quotations awaiting reply</span><span class="k-ic">${icon("file")}</span></div><div class="k-val">${s.quotations_awaiting}</div><div class="k-foot">${s.quotations_total} received in total</div></a>
        <a class="kpi" href="#/shipments"><div class="k-top"><span>Shipments</span><span class="k-ic">${icon("ship")}</span></div><div class="k-val">${s.shipments}</div><div class="k-foot">${s.active_shipments.length} in progress</div></a>
        <a class="kpi" href="#/notifications"><div class="k-top"><span>Unread notifications</span><span class="k-ic">${icon("bell")}</span></div><div class="k-val">${s.unread}</div><div class="k-foot">Updates from the TIG team</div></a>
      </div>
      <div class="grid2">
        <div class="panel"><div class="ph"><h2>Shipments in progress</h2><a href="#/shipments">All shipments</a></div>
          ${s.active_shipments.length ? s.active_shipments.map((sh) => html`<div class="ship">
            <div class="s-top"><span class="k-ic" style="width:34px;height:34px;border-radius:9px;display:grid;place-items:center;background:var(--mark-soft);color:var(--gold)">${icon(modeIcon[sh.mode] || "ship")}</span>
              <div><span class="ref">${sh.reference}</span><div class="route">${sh.origin || "—"}<span>→</span>${sh.destination || "—"}</div></div>
              <div class="s-meta">${pill(sh.status)}<br>${sh.eta ? `ETA ${fmtDate(sh.eta)}` : "ETA not set"}</div></div>
            <div class="stepper" aria-label="Progress: ${sh.status}, step ${sh.step + 1} of ${s.steps.length}">${s.steps.map((st, i) => html`<div class="${i < sh.step ? "done" : i === sh.step ? "now" : ""}">${st}</div>`)}</div>
            <p class="small muted" style="margin:10px 0 0">${sh.data_source === "provider" ? "Live carrier feed" : "Updated by the TIG Group team"}</p></div>`)
          : html`<p class="nodata">No shipments in progress. Booked shipments appear here with their progress.</p>`}</div>
        <div class="col-stack">
          <div class="panel"><div class="ph"><h2>Awaiting your reply</h2><a href="#/quotations">All quotations</a></div>
            ${s.awaiting_quotes.length ? s.awaiting_quotes.map((q) => { const dl = daysLeft(q.valid_until); return html`<div class="quote-card"><span class="ref">${q.ref}</span><b>${q.title}</b>
              <span class="amt">${money(q.amount, q.currency)}</span>
              <span class="exp ${dl !== null && dl <= 3 ? "soon" : ""}">${dl === null ? "No validity date" : dl < 0 ? "Expired" : dl === 0 ? "Valid until today" : `Valid for ${dl} more day${dl === 1 ? "" : "s"} (${fmtDate(q.valid_until)})`}</span>
              <a class="btn sm" href="#/quotations" style="align-self:flex-start;margin-top:6px">Review quotation ${icon("arrow")}</a></div>`; })
            : html`<p class="nodata">No quotations waiting. New quotations appear here and by email.</p>`}</div>
          <div class="panel"><div class="ph"><h2>Recent requests</h2><a href="#/enquiries">All requests</a></div>
            ${s.recent.length ? html`<div class="attn">${s.recent.map((e) => html`<a href="#/enquiries"><span class="a-ic">${icon(e.kind === "quotation" ? "file" : "inbox")}</span><span class="a-t"><span class="ref">${e.ref}</span><small>${e.products || e.kind}, ${fmtDate(e.created_at)}</small></span><span style="margin-left:auto">${pill(e.status)}</span></a>`)}</div>`
            : html`<p class="nodata">No requests yet.</p>`}</div>
        </div>
      </div></div>`.s;
    $$("[data-req]", el).forEach((b) => b.addEventListener("click", () => requestModal(b.dataset.req)));
  }],
  ["/enquiries", async (el) => {
    const rows = await api("/api/portal/enquiries");
    el.innerHTML = html`${head("Enquiries", "Every request you sent to TIG Group and where it stands.", html`<button class="btn brass sm" data-req="quotation">Request a quotation</button><button class="btn ghost sm" data-req="enquiry">Send an enquiry</button>`)}
    ${table(rows, [
      { label: "Reference", render: (r) => html`<span class="ref">${r.ref}</span>` }, { label: "Type", key: "kind" },
      { label: "Area", key: "division" }, { label: "Products", key: "products" },
      { label: "Status", render: (r) => pill(r.status) }, { label: "Sent", render: (r) => fmtDate(r.created_at) }],
      { empty: "No enquiries yet.", emptyHint: html` Use “Request a quotation” to send your first request.` })}`.s;
    $$("[data-req]", el).forEach((b) => b.addEventListener("click", () => requestModal(b.dataset.req)));
  }],
  ["/quotations", async (el) => {
    const rows = await api("/api/portal/quotations");
    el.innerHTML = html`${head("Quotations", "Quotations issued to your company. Accept or decline a quotation before its validity date.")}
      ${rows.length ? rows.map((q) => {
        const lines = q.lines_json ? JSON.parse(q.lines_json) : [];
        return html`<div class="panel"><div class="view-head" style="margin-bottom:var(--s3)"><div><span class="ref">${q.ref}</span><h2 style="margin:.2rem 0 0">${q.title}</h2></div>${pill(q.status)}</div>
          <dl class="kv"><dt>Total</dt><dd><strong>${money(q.amount, q.currency)}</strong></dd><dt>Valid until</dt><dd>${fmtDate(q.valid_until)}</dd>${q.terms ? html`<dt>Terms</dt><dd>${q.terms}</dd>` : ""}</dl>
          ${lines.length ? html`<div class="table-wrap" style="margin-top:var(--s4)"><table class="data"><thead><tr><th>Item</th><th class="num">Quantity</th><th>Unit</th><th class="num">Unit price</th><th class="num">Line total</th></tr></thead><tbody>
            ${lines.map((l) => html`<tr><td>${l.item}</td><td class="num">${l.qty}</td><td>${l.unit || ""}</td><td class="num">${money(Number(l.unit_price), q.currency)}</td><td class="num">${money(Number(l.qty) * Number(l.unit_price), q.currency)}</td></tr>`)}</tbody></table></div>` : ""}
          ${q.documents.length ? html`<p style="margin-top:var(--s4)">Documents: ${q.documents.map((d) => html`<a href="/api/portal/documents/${d.id}">${d.name}</a> `)}</p>` : ""}
          ${q.status === "Sent" ? html`<div class="toolbar" style="margin-top:var(--s4)"><button class="btn sm" data-dec="accept" data-id="${q.id}">Accept quotation</button><button class="btn ghost sm" data-dec="reject" data-id="${q.id}">Decline</button></div>` : ""}
        </div>`;
      }) : html`<div class="table-wrap"><div class="empty-state"><strong>No quotations yet.</strong>When TIG Group sends a quotation it appears here and you receive an email.</div></div>`}`.s;
    $$("[data-dec]", el).forEach((b) => b.addEventListener("click", async () => {
      const verb = b.dataset.dec === "accept" ? "Accept" : "Decline";
      formModal({ title: `${verb} this quotation?`, fields: [], submitLabel: `${verb} quotation`,
        extra: html`<p>${b.dataset.dec === "accept" ? "TIG Group will contact you to confirm the order and next steps. Acceptance here is recorded against your account." : "The quotation will be marked declined. You can still send a new request."}</p>`.s,
        onSubmit: async () => {
          const r = await api(`/api/portal/quotations/${b.dataset.id}/${b.dataset.dec}`, { method: "POST" });
          toast(`Quotation ${r.status.toLowerCase()}`);
          dispatchEvent(new HashChangeEvent("hashchange"));
        } });
    }));
  }],
  ["/shipments", async (el) => {
    const rows = await api("/api/portal/shipments");
    el.innerHTML = html`${head("Shipments", "Status of shipments booked for your company.")}
      ${rows.length ? rows.map((s) => html`<div class="panel"><div class="view-head" style="margin-bottom:var(--s3)"><div><span class="ref">${s.reference}</span><h2 style="margin:.2rem 0 0">${s.origin || "—"} to ${s.destination || "—"}</h2></div>${pill(s.status)}</div>
        <dl class="kv"><dt>Mode</dt><dd>${s.mode}</dd><dt>Carrier</dt><dd>${s.carrier || "—"}</dd><dt>Estimated arrival</dt><dd>${fmtDate(s.eta)}</dd>
        <dt>Data source</dt><dd>${s.data_source === "provider" ? html`Carrier tracking feed, last updated ${fmtDateTime(s.last_synced_at)}` : "Updated by the TIG Group team (not a live carrier feed)"}</dd></dl>
        ${s.events.length ? html`<ul class="timeline" style="margin-top:var(--s4)">${s.events.map((e) => html`<li class="status"><span class="meta">${fmtDateTime(e.at)}${e.location ? `, ${e.location}` : ""}</span><p>${e.status}${e.note ? ` – ${e.note}` : ""}</p></li>`)}</ul>` : ""}
      </div>`) : html`<div class="table-wrap"><div class="empty-state"><strong>No shipments yet.</strong>Shipments booked for your company appear here with their status history.</div></div>`}`.s;
  }],
  ["/documents", async (el) => {
    const rows = await api("/api/portal/documents");
    el.innerHTML = html`${head("Documents", "Documents TIG Group has shared with your company.")}${table(rows, [
      { label: "Document", render: (r) => html`<a href="/api/portal/documents/${r.id}">${r.name}</a>` },
      { label: "Size", render: (r) => `${Math.max(1, Math.round(r.size / 1024))} KB`, num: true }, { label: "Shared", render: (r) => fmtDate(r.created_at) }],
      { empty: "No documents shared yet." })}`.s;
  }],
  ["/notifications", async (el) => {
    const rows = await api("/api/portal/notifications");
    el.innerHTML = html`${head("Notifications", "", rows.some((n) => !n.read) ? html`<button class="btn ghost sm" data-read>Mark all as read</button>` : "")}
      ${table(rows, [{ label: "", render: (r) => (r.read ? "" : html`<span class="pill New">New</span>`) }, { label: "Notification", render: (r) => html`<strong>${r.title}</strong>${r.body ? html`<br><span class="muted">${r.body}</span>` : ""}` }, { label: "When", render: (r) => fmtDateTime(r.created_at) }], { empty: "No notifications." })}`.s;
    $("[data-read]", el)?.addEventListener("click", async () => { await api("/api/portal/notifications/read", { method: "POST" }); dispatchEvent(new HashChangeEvent("hashchange")); });
  }],
  ["/account", async (el) => {
    el.innerHTML = html`${head("Account", "Your details and password.")}
    <div class="grid2"><div class="panel"><h2>Your details</h2><dl class="kv"><dt>Name</dt><dd>${me.full_name}</dd><dt>Email</dt><dd>${me.email}</dd><dt>Phone</dt><dd>${me.phone || "—"}</dd><dt>Company</dt><dd>${me.company || "—"}</dd></dl>
      <div class="toolbar" style="margin-top:var(--s4)"><button class="btn sm" data-edit>Edit details</button><button class="btn ghost sm" data-pw>Change password</button></div></div>
      <div class="panel"><h2>Company details</h2><p class="muted">To change the company your account is linked to, or your email address, contact TIG Group. This keeps your company's records protected.</p></div></div>`.s;
    $("[data-edit]", el).addEventListener("click", () => formModal({ title: "Edit details", fields: [
      { name: "full_name", label: "Full name", value: me.full_name, required: true }, { name: "phone", label: "Phone", value: me.phone }],
      onSubmit: async (d) => { me = { ...me, ...(await api("/api/auth/me", { method: "PUT", body: d })) }; toast("Details saved"); dispatchEvent(new HashChangeEvent("hashchange")); } }));
    $("[data-pw]", el).addEventListener("click", () => formModal({ title: "Change password", submitLabel: "Change password", fields: [
      { name: "current_password", label: "Current password", type: "password", required: true, wide: true },
      { name: "new_password", label: "New password", type: "password", required: true, wide: true, hint: "At least 10 characters with upper and lower case letters and a number. Other devices will be signed out." }],
      onSubmit: async (d) => { await api("/api/auth/password", { method: "POST", body: d }); toast("Password changed"); } }));
  }],
];

boot();
