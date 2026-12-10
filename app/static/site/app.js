/* TIG site - shared script
   fixed nav, preloader, split headlines, tilt/magnetic/cursor effects,
   parallax, reveal, count-up, switcher, forms, checklist, chatbot */
(function () {
  var root = document.documentElement;
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var fine = window.matchMedia && window.matchMedia('(hover:hover) and (pointer:fine)').matches;
  var P = {
    chat: '<path d="M4 5h16v11H9l-5 4z"/>',
    send: '<path d="M3 11l18-8-8 18-2-8z"/>',
    up: '<path d="M12 19V5M5 12l7-7 7 7"/>'
  };
  function ico(n, s) {
    return '<svg width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + P[n] + '</svg>';
  }

  /* ---------- preloader (first page of a visit only) ---------- */
  var pre = document.getElementById('pre');
  function hidePre() {
    if (!pre || pre.classList.contains('hide')) return;
    pre.classList.add('hide');
    try { sessionStorage.setItem('tig_pre', '1'); } catch (e) {}
    setTimeout(function () { root.classList.add('nopre'); }, 900);
  }
  if (root.classList.contains('nopre')) {
    if (pre) pre.style.display = 'none';
  } else {
    window.addEventListener('load', function () { setTimeout(hidePre, 900); });
    setTimeout(hidePre, 3000);
  }

  /* ---------- demo switcher (template + mode, remembered across pages) ---------- */
  var sw = document.getElementById('demo-switcher');
  if (sw) {
    sw.className = 'switcher';
    sw.innerHTML =
      '<div class="grp"><b>Template</b>' +
      '<button data-k="t" data-v="aurum">Aurum</button>' +
      '<button data-k="t" data-v="meridian">Meridian</button>' +
      '<button data-k="t" data-v="terra">Terra</button>' +
      '<button data-k="t" data-v="nova">Nova</button>' +
      '<button data-k="t" data-v="atlas">Atlas</button></div>' +
      '<div class="grp"><b>Mode</b>' +
      '<button data-k="m" data-v="dark">Dark</button>' +
      '<button data-k="m" data-v="light">Light</button></div>';
    var mark = function () {
      sw.querySelectorAll('button').forEach(function (b) {
        b.classList.toggle('on', root.dataset[b.dataset.k] === b.dataset.v);
      });
    };
    sw.querySelectorAll('button').forEach(function (b) {
      b.addEventListener('click', function () {
        root.dataset[b.dataset.k] = b.dataset.v;
        try { localStorage.setItem('tig_' + b.dataset.k, b.dataset.v); } catch (e) {}
        mark();
      });
    });
    mark();
  }

  /* ---------- split headlines into rising words ---------- */
  function unit(node, i) {
    var w = document.createElement('span'); w.className = 'w';
    var s = document.createElement('span'); s.className = 'wi'; s.style.setProperty('--i', i);
    s.appendChild(node); w.appendChild(s); return w;
  }
  function splitH1(h) {
    var out = [], i = 0;
    Array.prototype.slice.call(h.childNodes).forEach(function (n) {
      if (n.nodeType === 3) {
        n.textContent.split(/(\s+)/).forEach(function (w) {
          if (!w) return;
          if (/^\s+$/.test(w)) out.push(document.createTextNode(' '));
          else out.push(unit(document.createTextNode(w), i++));
        });
      } else if (n.nodeType === 1) {
        out.push(unit(n.cloneNode(true), i++));
      }
    });
    h.textContent = '';
    out.forEach(function (x) { h.appendChild(x); });
  }
  if (!reduce) document.querySelectorAll('.hero h1, .phead h1').forEach(splitH1);

  /* ---------- fixed header: body offset, scrolled state, progress line ---------- */
  var hdr = document.querySelector('header.site');
  var pl = document.getElementById('pline');
  function setOffset() {
    /* measure the whole fixed bar (switcher + draft notice + header) */
    var tf = document.getElementById('topfix');
    var navH = window.innerWidth <= 980 ? 76 : 88;
    var h = tf ? tf.offsetHeight : 0;
    document.body.style.paddingTop = Math.max(h, (sw ? sw.offsetHeight : 0) + navH) + 'px';
  }
  setOffset();
  window.addEventListener('resize', setOffset);
  window.addEventListener('load', setOffset);

  var btt = document.createElement('button');
  btt.className = 'btt'; btt.setAttribute('aria-label', 'Back to top'); btt.innerHTML = ico('up', 20);
  btt.addEventListener('click', function () { window.scrollTo({ top: 0, behavior: 'smooth' }); });
  document.body.appendChild(btt);

  var arts = document.querySelectorAll('.hero .art'), heroIn = document.querySelectorAll('.hero .in');
  var ticking = false;
  function onScroll() {
    var y = window.scrollY || document.documentElement.scrollTop;
    if (hdr) hdr.classList.toggle('scrolled', y > 24);
    if (pl) {
      var h = document.documentElement.scrollHeight - window.innerHeight;
      pl.style.width = (h > 0 ? (y / h) * 100 : 0) + '%';
    }
    btt.classList.toggle('show', y > 700);
    if (!reduce && y < 1400) {   /* hero parallax + fade */
      arts.forEach(function (a) { a.style.transform = 'translate3d(0,' + (y * 0.18) + 'px,0)'; });
      heroIn.forEach(function (el) {
        var p = Math.min(y / 650, 1);
        el.style.opacity = String(1 - p * 0.9);
        el.style.transform = 'translate3d(0,' + (y * 0.1) + 'px,0)';
      });
    }
    ticking = false;
  }
  window.addEventListener('scroll', function () {
    if (!ticking) { ticking = true; requestAnimationFrame(onScroll); }
  }, { passive: true });
  onScroll();

  /* ---------- mobile menu ---------- */
  var bg = document.getElementById('burger'), mn = document.getElementById('menu');
  if (bg && mn) bg.addEventListener('click', function () { var o = mn.classList.toggle('show'); bg.setAttribute('aria-expanded', String(o)); });

  /* ---------- reveal on scroll ---------- */
  var rv = document.querySelectorAll('.reveal');
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (e.isIntersecting) {
          var t = e.target;
          t.classList.add('in');
          setTimeout(function () { t.classList.add('done'); }, 1500);
          io.unobserve(t);
        }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
    rv.forEach(function (el) { io.observe(el); });
  } else {
    rv.forEach(function (el) { el.classList.add('in', 'done'); });
  }

  /* ---------- count-up numbers ---------- */
  function countUp(el) {
    var n = parseFloat(el.getAttribute('data-count')), suf = el.getAttribute('data-suffix') || '';
    var t0 = null, dur = 1500;
    function step(t) {
      if (!t0) t0 = t;
      var p = Math.min((t - t0) / dur, 1), e = 1 - Math.pow(1 - p, 3);
      el.innerHTML = Math.round(n * e) + (suf ? '<em>' + suf + '</em>' : '');
      if (p < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }
  var cn = document.querySelectorAll('[data-count]');
  if ('IntersectionObserver' in window) {
    var io2 = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { countUp(e.target); io2.unobserve(e.target); } });
    }, { threshold: 0.6 });
    cn.forEach(function (el) { io2.observe(el); });
  } else {
    cn.forEach(function (el) { el.innerHTML = el.getAttribute('data-count') + (el.getAttribute('data-suffix') || ''); });
  }

  /* ---------- card spotlight + 3D tilt ---------- */
  document.addEventListener('mousemove', function (e) {
    var c = e.target.closest ? e.target.closest('.card') : null;
    if (!c) return;
    var r = c.getBoundingClientRect();
    c.style.setProperty('--mx', (e.clientX - r.left) + 'px');
    c.style.setProperty('--my', (e.clientY - r.top) + 'px');
  });
  if (fine && !reduce) {
    document.querySelectorAll('.card, .visual').forEach(function (c) {
      c.addEventListener('mousemove', function (e) {
        var r = c.getBoundingClientRect();
        var px = (e.clientX - r.left) / r.width - 0.5, py = (e.clientY - r.top) / r.height - 0.5;
        c.style.setProperty('--ry', (px * 7).toFixed(2) + 'deg');
        c.style.setProperty('--rx', (-py * 7).toFixed(2) + 'deg');
      });
      c.addEventListener('mouseleave', function () {
        c.style.setProperty('--ry', '0deg'); c.style.setProperty('--rx', '0deg');
      });
    });
    /* magnetic buttons */
    document.querySelectorAll('.btn').forEach(function (b) {
      b.addEventListener('mousemove', function (e) {
        var r = b.getBoundingClientRect();
        b.style.transform = 'translate(' + ((e.clientX - r.left - r.width / 2) * 0.22) + 'px,' + ((e.clientY - r.top - r.height / 2) * 0.3) + 'px)';
      });
      b.addEventListener('mouseleave', function () { b.style.transform = ''; });
    });
  }

  /* ---------- cursor glow + ring ---------- */
  if (fine && !reduce) {
    var glow = document.createElement('div'); glow.className = 'cglow';
    var ring = document.createElement('div'); ring.className = 'cring';
    document.body.appendChild(glow); document.body.appendChild(ring);
    var mx = window.innerWidth / 2, my = window.innerHeight / 2, gx = mx, gy = my, rx = mx, ry = my;
    document.addEventListener('mousemove', function (e) {
      mx = e.clientX; my = e.clientY;
      glow.style.opacity = 1; ring.style.opacity = 1;
      var t = e.target.closest ? e.target.closest('a,button,.card,input,select,textarea,summary,label') : null;
      ring.classList.toggle('big', !!t);
    });
    document.addEventListener('mouseleave', function () { glow.style.opacity = 0; ring.style.opacity = 0; });
    (function loop() {
      gx += (mx - gx) * 0.08; gy += (my - gy) * 0.08;
      rx += (mx - rx) * 0.22; ry += (my - ry) * 0.22;
      glow.style.transform = 'translate(' + gx + 'px,' + gy + 'px)';
      ring.style.transform = 'translate(' + rx + 'px,' + ry + 'px)';
      requestAnimationFrame(loop);
    })();
  }

  /* ---------- smooth page transitions ---------- */
  document.addEventListener('click', function (e) {
    var a = e.target.closest ? e.target.closest('a[href]') : null;
    if (!a || a.hasAttribute('data-chat')) return;
    var h = a.getAttribute('href');
    if (!h || h.charAt(0) === '#' || a.target === '_blank' || /^(https?:|mailto:|tel:)/.test(h) || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    document.body.classList.add('leaving');
    setTimeout(function () { location.href = a.href; }, 270);
  });
  window.addEventListener('pageshow', function () { document.body.classList.remove('leaving'); });

  /* ---------- live forms (TIG platform API) ---------- */
  function csrf() { var m = document.cookie.match(/(?:^|; )tig_csrf=([^;]+)/); return m ? m[1] : ''; }
  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function post(url, body, isForm) {
    var opt = { method: 'POST', credentials: 'same-origin', headers: { 'x-csrf-token': csrf() } };
    if (isForm) opt.body = body; else { opt.body = JSON.stringify(body); opt.headers['content-type'] = 'application/json'; }
    return fetch(url, opt).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (!r.ok) { var det = d.detail || {}, e = new Error(typeof det === 'string' ? det : det.message || 'The request could not be sent. Try again.'); e.fields = det.fields; throw e; }
        return d;
      });
    });
  }
  function busy(btn, on, label) {
    if (!btn) return;
    if (on) { btn._html = btn.innerHTML; btn.disabled = true; btn.textContent = label || 'Sending...'; }
    else { btn.disabled = false; if (btn._html) btn.innerHTML = btn._html; }
  }
  function clearErr(f) {
    f.querySelectorAll('.err').forEach(function (e) { e.remove(); });
    f.querySelectorAll('.invalid').forEach(function (e) { e.classList.remove('invalid'); });
  }
  function fieldErr(f, name, msg) {
    var el = f.querySelector('[name="' + name + '"]') || f.querySelector('[data-field="' + name + '"]');
    var holder = el ? (el.closest('label') || el.closest('[data-field]') || el.parentNode) : f;
    if (el) el.classList.add('invalid');
    var p = document.createElement('span'); p.className = 'err'; p.textContent = msg; holder.appendChild(p);
  }

  /* Home "instant quote": carry the lane to the full form on the contact page */
  document.querySelectorAll('form.js-quick').forEach(function (f) {
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      if (!f.origin.value.trim() || !f.destination.value.trim()) { clearErr(f); if (!f.origin.value.trim()) fieldErr(f, 'origin', 'Enter the origin.'); if (!f.destination.value.trim()) fieldErr(f, 'destination', 'Enter the destination.'); return; }
      var q = new URLSearchParams({ type: 'quotation', division: 'logistics', origin: f.origin.value.trim(), destination: f.destination.value.trim(), cargo: f.cargo.value });
      location.href = '/contact?' + q.toString();
    });
  });

  /* Contact page: enquiry / quotation */
  var ef = document.querySelector('form.js-enquiry');
  if (ef) {
    var qo = ef.querySelector('.quote-only'), sb = ef.querySelector('[data-submit]');
    var sync = function () {
      var q = ef.kind.value === 'quotation';
      qo.hidden = !q;
      sb.firstChild.nodeValue = q ? 'Send quotation request ' : 'Send enquiry ';
    };
    ef.querySelectorAll('input[name=kind]').forEach(function (r) { r.addEventListener('change', sync); });
    sync();
    ef.addEventListener('submit', function (e) {
      e.preventDefault(); clearErr(ef);
      var fd = new FormData(ef), quote = fd.get('kind') === 'quotation', bad = false;
      if (!quote) ['origin', 'destination', 'cargo_type', 'quantity', 'products', 'incoterm'].forEach(function (k) { fd.delete(k); });
      var files = ef.files ? ef.files.files : [];
      if (!files.length) fd.delete('files');
      if (!(fd.get('full_name') || '').trim()) { fieldErr(ef, 'full_name', 'Enter your name.'); bad = true; }
      if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(fd.get('email') || '')) { fieldErr(ef, 'email', 'Enter a valid email, for example name@company.com.'); bad = true; }
      if ((fd.get('message') || '').trim().length < 10) { fieldErr(ef, 'message', 'Describe your request in at least 10 characters.'); bad = true; }
      if (quote && !(fd.get('products') || '').trim() && !(fd.get('cargo_type') || '')) { fieldErr(ef, 'products', 'Name the product or service, or choose a cargo type.'); bad = true; }
      if (files.length > 3) { fieldErr(ef, 'files', 'Attach up to 3 files.'); bad = true; }
      if (!fd.get('consent')) { fieldErr(ef, 'consent', 'Tick this box so we can store your details and reply.'); bad = true; }
      if (bad) { var first = ef.querySelector('.invalid'); if (first && first.focus) first.focus(); return; }
      busy(sb, true);
      post('/api/public/enquiries', fd, true).then(function (d) {
        var box = document.querySelector('[data-result]');
        box.className = 'notice'; box.hidden = false; box.setAttribute('role', 'status');
        box.innerHTML = '<span class="ref">' + esc(d.ref) + '</span><p>' + esc(d.message) + '</p><p style="margin-top:8px">Keep this reference for follow-up. <a href="/portal">Create a customer account</a> with the same email to follow it online.</p>';
        ef.hidden = true; box.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' });
      }).catch(function (err) {
        if (err.fields) Object.keys(err.fields).forEach(function (k) { fieldErr(ef, k, err.fields[k]); });
        var box = document.querySelector('[data-result]');
        box.className = 'notice error'; box.hidden = false; box.setAttribute('role', 'alert'); box.textContent = err.message;
      }).then(function () { busy(sb, false); });
    });
  }

  /* Shipment tracking (reference + email on the booking) */
  document.querySelectorAll('form.js-track').forEach(function (f) {
    f.addEventListener('submit', function (e) {
      e.preventDefault(); clearErr(f);
      var out = f.querySelector('[data-track-result]'), btn = f.querySelector('button[type=submit]');
      var ref = f.reference.value.trim(), em = f.email.value.trim();
      if (!ref) return fieldErr(f, 'reference', 'Enter the shipment reference.');
      if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(em)) return fieldErr(f, 'email', 'Enter the email used for the booking.');
      busy(btn, true, 'Checking...');
      post('/api/public/track', { reference: ref, email: em }).then(function (s) {
        var ev = (s.events || []).map(function (x) { return '<li><b>' + esc(x.status) + '</b>' + (x.location ? ', ' + esc(x.location) : '') + '<br><small>' + esc(new Date(x.at + 'Z').toLocaleString()) + '</small></li>'; }).join('');
        out.innerHTML = '<h4>' + esc(s.reference) + ': ' + esc(s.status) + '</h4>' +
          '<div>' + esc(s.origin || '-') + ' to ' + esc(s.destination || '-') + (s.eta ? '<br>Estimated arrival: ' + esc(new Date(s.eta + 'T00:00:00').toLocaleDateString()) : '') + '</div>' +
          (ev ? '<ol>' + ev + '</ol>' : '') +
          '<span class="src">' + (s.data_source === 'provider' ? 'Carrier tracking feed, last updated ' + esc(new Date(s.last_synced_at + 'Z').toLocaleString()) : 'Updated by the TIG Group team (not a live carrier feed).') + '</span>';
      }).catch(function (err) { out.innerHTML = '<p style="color:#e0533d">' + esc(err.message) + '</p>'; })
        .then(function () { busy(btn, false); });
    });
  });

  /* Newsletter */
  document.querySelectorAll('form.js-subscribe').forEach(function (f) {
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var ok = f.querySelector('.ok'), btn = f.querySelector('button[type=submit]'), em = f.email.value.trim();
      ok.style.display = 'block';
      if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(em)) { ok.textContent = 'Enter a valid email address.'; return; }
      busy(btn, true, 'Subscribing...');
      post('/api/public/subscribe', { email: em, website: f.website ? f.website.value : '' }).then(function (d) { ok.textContent = d.message; f.reset(); })
        .catch(function (err) { ok.textContent = err.message; }).then(function () { busy(btn, false); });
    });
  });

  /* ---------- customs checklist progress ---------- */
  var cl = document.querySelector('.checklist');
  if (cl) {
    var boxes = cl.querySelectorAll('input[type=checkbox]');
    var bar = cl.querySelector('.progress i'), pc = cl.querySelector('.pcount');
    var upd = function () {
      var n = 0; boxes.forEach(function (b) { if (b.checked) n++; });
      bar.style.width = (n / boxes.length * 100) + '%';
      pc.textContent = n + ' of ' + boxes.length + ' documents ready';
    };
    boxes.forEach(function (b) { b.addEventListener('change', upd); });
    upd();
  }

  /* ---------- chatbot ---------- */
  var wrap = document.createElement('div');
  wrap.innerHTML =
    '<div class="ltip" id="ltip">Ask TIG Assistant</div>' +
    '<button class="launcher" id="launcher" aria-label="Open chat">' + ico('chat', 30) + '</button>' +
    '<div class="chat" id="chat"><div class="hd"><div class="av">' + ico('chat', 20) + '</div>' +
    '<div><b>TIG Assistant</b><small>Online now</small></div><button class="x" id="chatx" aria-label="Close">&times;</button></div>' +
    '<div class="bd" id="bd"></div>' +
    '<form id="cf"><input id="ci" placeholder="Type your message..." autocomplete="off"><button type="submit">' + ico('send', 18) + '</button></form></div>';
  document.body.appendChild(wrap);

  var bd = document.getElementById('bd'), chat = document.getElementById('chat'), ci = document.getElementById('ci');
  var state = { step: null, lead: {} }, started = false;
  var MAIN = ['Get a freight quote', 'Customs documents', 'Track shipment', 'Our divisions', 'Talk to sales'];

  function scrollBd() { bd.scrollTop = bd.scrollHeight; }
  function add(txt, cls) { var d = document.createElement('div'); d.className = 'msg ' + cls; d.textContent = txt; bd.appendChild(d); scrollBd(); }
  function chips(list) {
    var d = document.createElement('div'); d.className = 'chips';
    list.forEach(function (t) {
      if (Array.isArray(t)) {
        var a = document.createElement('a'); a.href = t[1]; a.textContent = t[0]; d.appendChild(a);
      } else {
        var b = document.createElement('button'); b.type = 'button'; b.textContent = t;
        b.onclick = function () { d.remove(); userSay(t); }; d.appendChild(b);
      }
    });
    bd.appendChild(d); scrollBd();
  }
  function botSay(txt, opts) {
    var t = document.createElement('div'); t.className = 'msg bot typing'; t.textContent = 'typing...'; bd.appendChild(t); scrollBd();
    setTimeout(function () { t.remove(); add(txt, 'bot'); if (opts) chips(opts); }, 550);
  }
  function greet() { botSay("Hello! I'm TIG Assistant. How can I help you today?", MAIN); }

  /* Quick actions stay local; every free-text question goes to the TIG AI Assistant API,
     which answers only from approved TIG content and never quotes prices. */
  var LOCAL = [
    { k: ['get a freight quote', 'quote', 'quotation'], a: "I'll pass your request to our team. What is your name?", go: 'q_name' },
    { k: ['talk to sales', 'sales', 'human', 'agent', 'call me', 'whatsapp'], a: "Sure, I'll connect you with our team. What is your name?", go: 'q_name' },
    { k: ['track shipment', 'track'], a: "Enter your shipment reference and booking email in the tracking box on the contact page, or sign in to the customer portal to see all your shipments.", o: [['Open tracking', '/contact#track'], ['Customer portal', '/portal'], 'Back to menu'] },
    { k: ['back to menu', 'menu', 'hi', 'hello', 'salam', 'assalam'], a: "How can I help you?", o: MAIN }
  ];
  function ask(q) {
    var t = document.createElement('div'); t.className = 'msg bot typing'; t.textContent = 'typing...'; bd.appendChild(t); scrollBd();
    post('/api/public/assistant', { message: q }).then(function (r) {
      t.remove();
      var d = document.createElement('div'); d.className = 'msg bot'; d.textContent = r.answer;
      if (r.sources && r.sources.length) {
        var s = document.createElement('span'); s.className = 'src'; s.appendChild(document.createTextNode('Source: '));
        r.sources.slice(0, 2).forEach(function (x, i) { var a = document.createElement('a'); a.href = x.url; a.textContent = x.title; if (i) s.appendChild(document.createTextNode(', ')); s.appendChild(a); });
        d.appendChild(s);
      }
      bd.appendChild(d); scrollBd();
      var opts = [];
      if (r.cta) opts.push([r.cta.label, r.cta.href]);
      if (r.handoff) opts.push('Talk to sales');
      opts.push('Back to menu');
      chips(opts);
    }).catch(function (e) { t.remove(); add(e.message || 'The assistant is unavailable. Please use the contact page.', 'bot'); chips([['Contact page', '/contact']]); });
  }
  var lastQ = '';
  function userSay(t) {
    add(t, 'me');
    if (state.step) return flow(t);
    var s = t.toLowerCase().trim(), hit = null;
    LOCAL.forEach(function (e) { if (!hit && e.k.some(function (w) { return s === w || (w.length > 4 && s.indexOf(w) > -1); })) hit = e; });
    if (hit) { if (hit.go) state.step = hit.go; botSay(hit.a, hit.o); return; }
    lastQ = t; ask(t);
  }
  function flow(t) {
    if (state.step === 'q_name') { state.lead.full_name = t; state.step = 'q_email'; botSay('Thanks ' + t + '! What is your email address?'); }
    else if (state.step === 'q_email') {
      if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(t.trim())) { botSay('That email does not look right. Please type it again, for example name@company.com.'); return; }
      state.lead.email = t.trim(); state.step = 'q_phone'; botSay('And your phone or WhatsApp number? (type "skip" to leave it out)');
    }
    else if (state.step === 'q_phone') { if (!/^skip$/i.test(t.trim())) state.lead.phone = t.trim(); state.step = 'q_need'; botSay('Briefly, what do you need? (route, cargo, commodity, quantity)'); }
    else if (state.step === 'q_need') {
      state.step = null;
      var lead = state.lead; state.lead = {};
      lead.question = (lastQ ? 'Earlier question: ' + lastQ + '\n' : '') + t;
      post('/api/public/assistant/handoff', lead).then(function (r) {
        botSay('Thank you ' + lead.full_name + '! Your request is registered as ' + r.ref + '. Our team will contact you at ' + lead.email + '.', ['Back to menu']);
      }).catch(function (e) { botSay(e.message + ' You can also use the contact page.', [['Contact page', '/contact'], 'Back to menu']); });
    }
  }
  var tip = document.getElementById('ltip');
  function open() { chat.classList.add('open'); tip.style.display = 'none'; if (!started) { started = true; greet(); } }
  document.getElementById('launcher').addEventListener('click', function () {
    chat.classList.contains('open') ? chat.classList.remove('open') : open();
  });
  document.getElementById('chatx').addEventListener('click', function () { chat.classList.remove('open'); });
  document.getElementById('cf').addEventListener('submit', function (e) {
    e.preventDefault(); var v = ci.value.trim(); if (!v) return; ci.value = ''; userSay(v);
  });
  /* any element with data-chat opens the bot (value = first message to send) */
  document.querySelectorAll('[data-chat]').forEach(function (el) {
    el.addEventListener('click', function (e) {
      e.preventDefault(); open();
      var i = el.getAttribute('data-chat');
      if (i) setTimeout(function () { userSay(i); }, 300);
    });
  });
})();

/* ---------- v4: manifesto storytelling ---------- */
(function(){
  var st=document.getElementById('mstage'); if(!st) return;
  var reduce=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var tenets=[].slice.call(document.querySelectorAll('.tenet'));
  var cur=document.getElementById('mcur'),bar=document.getElementById('mbar');
  var HOT={'source.':1,'sustainable':1,'wealth':1,'wisdom.':1,'one':1};
  tenets.forEach(function(t){
    var h=t.querySelector('.scrub'); var words=h.textContent.trim().split(/\s+/); h.textContent='';
    words.forEach(function(w){var s=document.createElement('span');s.className='sw'+(HOT[w.toLowerCase()]?' hot':'');s.textContent=w;h.appendChild(s);});
    t._w=h.querySelectorAll('.sw');
  });
  var tk=false;
  function upd(){
    var vh=window.innerHeight,best=0,bd=1e9;
    tenets.forEach(function(t,i){
      var r=t.getBoundingClientRect(),mid=r.top+r.height/2,d=Math.abs(mid-vh*0.5);
      if(d<bd){bd=d;best=i;}
      var p=(vh*0.82-r.top)/(vh*0.5); p=Math.max(0,Math.min(1,p));
      var n=t._w.length;
      for(var k=0;k<n;k++){t._w[k].classList.toggle('on',reduce||p*(n+0.5)>k+0.4);}
    });
    tenets.forEach(function(t,i){t.classList.toggle('on',i<=best&&tenets[i].getBoundingClientRect().top<vh*0.7);});
    st.dataset.s=best; cur.textContent='0'+(best+1); bar.style.width=((best+1)/tenets.length*100)+'%';
    document.querySelectorAll('[data-slide]').forEach(function(el){
      var r=el.parentNode.getBoundingClientRect(),pr=(vh-r.top)/(vh+r.height);
      var dir=parseFloat(el.getAttribute('data-slide'));
      el.style.transform='translate3d('+(dir*(pr*55-25))+'%,0,0)';
    });
    tk=false;
  }
  window.addEventListener('scroll',function(){if(!tk){tk=true;requestAnimationFrame(upd);}},{passive:true});
  window.addEventListener('resize',upd); upd();
})();

/* ---------- v5: digital hero slider ---------- */
(function(){
  var root=document.getElementById('dslider'); if(!root) return;
  var reduce=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var slides=[].slice.call(root.querySelectorAll('.ds-slide')),segs=[].slice.call(root.querySelectorAll('#dssegs i'));
  var n=slides.length,cur=-1,timer=null,DUR=6500,paused=false;
  var segBox=document.getElementById('dssegs'),num=document.getElementById('dsn');
  var coords=[[0.3476,32.5825],[24.8607,67.0011],[51.5074,-0.1278],[25.2048,55.2708],[1.3521,103.8198]];
  var G='01!<>-_\\/[]{}=+*^?#ABCDEF';
  slides.forEach(function(s){[].forEach.call(s.querySelectorAll('.s'),function(sp){sp._t=sp.innerHTML;});});
  function scramble(sp,delay,done){
    var txt=sp._t.replace(/&ldquo;/g,'\u201c').replace(/&rdquo;/g,'\u201d');
    if(reduce){sp.textContent=txt;if(done)done();return;}
    var f=0,tot=Math.max(14,Math.min(34,txt.length));
    setTimeout(function(){
      var iv=setInterval(function(){
        f++;var out='',rev=Math.floor(txt.length*f/tot);
        for(var i=0;i<txt.length;i++){var c=txt.charAt(i);out+=(i<rev||c===' ')?c:G.charAt(Math.floor(Math.random()*G.length));}
        sp.textContent=out;
        if(f>=tot){clearInterval(iv);sp.textContent=txt;if(done)done();}
      },28);
    },delay);
  }
  function show(i){
    i=(i+n)%n; if(i===cur) return;
    slides.forEach(function(s,k){s.classList.toggle('on',k===i);});
    var sl=slides[i],parts=sl.querySelectorAll('.s'),d=0;
    [].forEach.call(parts,function(sp,k){
      sp.classList.remove('cur'); sp.textContent='';
      scramble(sp,d,function(){sp.classList.remove('cur');if(k===parts.length-1)parts[k].classList.add('cur');});
      d+=Math.min(380,sp._t.length*14);
    });
    cur=i; root.dataset.s=i; root.dataset.k=i%3; num.textContent='0'+(i+1);
    segs.forEach(function(sg,k){sg.className=k<i?'done':(k===i?'cur':'');});
    var c=coords[i],co=document.getElementById('dsco');
    co.textContent='LAT '+c[0].toFixed(4)+' \u00b7 LON '+c[1].toFixed(4);
    var logo=root.querySelector('.ds-logo .lg'); // quick glitch on change
    [].forEach.call(root.querySelectorAll('.ds-logo .gh'),function(g){g.style.animation='none';void g.offsetWidth;g.style.animation='';});
    restart();
  }
  function restart(){clearTimeout(timer);if(reduce||paused)return;timer=setTimeout(function(){show(cur+1);},DUR);}
  function setPause(p){paused=p;segBox.classList.toggle('paused',p);if(p)clearTimeout(timer);else{ /* restart bar */ var sg=segs[cur];sg.className='';void sg.offsetWidth;sg.className='cur';restart();}}
  root.style.setProperty('--dur',(DUR/1000)+'s');
  document.getElementById('dsprev').onclick=function(){show(cur-1);};
  document.getElementById('dsnext').onclick=function(){show(cur+1);};
  segs.forEach(function(sg,k){sg.onclick=function(){show(k);};});
  root.addEventListener('mouseenter',function(){if(!reduce)setPause(true);});
  root.addEventListener('mouseleave',function(){if(!reduce)setPause(false);});
  document.addEventListener('keydown',function(e){if(e.key==='ArrowRight')show(cur+1);if(e.key==='ArrowLeft')show(cur-1);});
  var x0=null;root.addEventListener('touchstart',function(e){x0=e.touches[0].clientX;},{passive:true});
  root.addEventListener('touchend',function(e){if(x0===null)return;var dx=e.changedTouches[0].clientX-x0;if(Math.abs(dx)>50)show(cur+(dx<0?1:-1));x0=null;});
  /* live clock */
  var ck=document.getElementById('dsclock');
  setInterval(function(){var d=new Date();ck.textContent=d.toISOString().substr(11,8)+' UTC';},1000);
  /* particle network canvas */
  var cv=document.getElementById('dsnet'),cx=cv.getContext('2d'),W,H,pts=[],mx=-999,my=-999,vis=true;
  function size(){W=cv.width=cv.offsetWidth;H=cv.height=cv.offsetHeight;var c=Math.round(Math.min(70,W/20));pts=[];for(var i=0;i<c;i++)pts.push({x:Math.random()*W,y:Math.random()*H,vx:(Math.random()-.5)*.35,vy:(Math.random()-.5)*.35});}
  size();window.addEventListener('resize',size);
  root.addEventListener('mousemove',function(e){var r=cv.getBoundingClientRect();mx=e.clientX-r.left;my=e.clientY-r.top;});
  new IntersectionObserver(function(es){vis=es[0].isIntersecting;}).observe(root);
  function col(){return getComputedStyle(document.documentElement).getPropertyValue('--acc').trim()||'#c9a24b';}
  var cc=col(),ct=0;
  function frame(){
    requestAnimationFrame(frame); if(!vis||reduce) return;
    if(++ct%60===0)cc=col();
    cx.clearRect(0,0,W,H);
    for(var i=0;i<pts.length;i++){
      var p=pts[i];p.x+=p.vx;p.y+=p.vy;if(p.x<0||p.x>W)p.vx*=-1;if(p.y<0||p.y>H)p.vy*=-1;
      var dx=mx-p.x,dy=my-p.y,dm=dx*dx+dy*dy; if(dm<22000){p.x+=dx*.004;p.y+=dy*.004;}
      cx.globalAlpha=.7;cx.fillStyle=cc;cx.fillRect(p.x-1,p.y-1,2.4,2.4);
      for(var j=i+1;j<pts.length;j++){var q=pts[j],ax=p.x-q.x,ay=p.y-q.y,d=ax*ax+ay*ay;
        if(d<16000){cx.globalAlpha=(1-d/16000)*.28;cx.strokeStyle=cc;cx.lineWidth=1;cx.beginPath();cx.moveTo(p.x,p.y);cx.lineTo(q.x,q.y);cx.stroke();}}
    }
  }
  frame();
  show(0);
})();

/* ---------- v6: hex ticker ---------- */
(function(){var e=document.getElementById('btk');if(!e)return;setInterval(function(){var s='0x';for(var i=0;i<8;i++)s+='0123456789ABCDEF'.charAt(Math.floor(Math.random()*16));e.textContent=s;},900);})();
