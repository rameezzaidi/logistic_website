/* TIG site - shared script
   fixed nav, scroll effects, switcher, forms, checklist, chatbot */
(function () {
  var root = document.documentElement;
  var P = {
    chat: '<path d="M4 5h16v11H9l-5 4z"/>',
    send: '<path d="M3 11l18-8-8 18-2-8z"/>',
    up: '<path d="M12 19V5M5 12l7-7 7 7"/>'
  };
  function ico(n, s) {
    return '<svg width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + P[n] + '</svg>';
  }

  /* ---------- demo switcher (template + mode, remembered across pages) ---------- */
  var sw = document.getElementById('demo-switcher');
  if (sw) {
    sw.className = 'switcher';
    sw.innerHTML =
      '<div class="grp"><b>Template</b>' +
      '<button data-k="t" data-v="aurum">Aurum</button>' +
      '<button data-k="t" data-v="meridian">Meridian</button>' +
      '<button data-k="t" data-v="terra">Terra</button></div>' +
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

  /* ---------- fixed header: body offset, scrolled state, progress line ---------- */
  var top = document.getElementById('topfix');
  var hdr = document.querySelector('header.site');
  var pl = document.getElementById('pline');
  function setOffset() {
    var s = sw ? sw.offsetHeight : 0;
    var navH = window.innerWidth <= 980 ? 76 : 88;
    document.body.style.paddingTop = (s + navH) + 'px';
    document.querySelectorAll('[id]').forEach(function () {});
  }
  setOffset();
  window.addEventListener('resize', setOffset);
  window.addEventListener('load', setOffset);

  /* back to top */
  var btt = document.createElement('button');
  btt.className = 'btt'; btt.setAttribute('aria-label', 'Back to top'); btt.innerHTML = ico('up', 20);
  btt.addEventListener('click', function () { window.scrollTo({ top: 0, behavior: 'smooth' }); });
  document.body.appendChild(btt);

  function onScroll() {
    var y = window.scrollY || document.documentElement.scrollTop;
    if (hdr) hdr.classList.toggle('scrolled', y > 24);
    if (pl) {
      var h = document.documentElement.scrollHeight - window.innerHeight;
      pl.style.width = (h > 0 ? (y / h) * 100 : 0) + '%';
    }
    btt.classList.toggle('show', y > 700);
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  /* ---------- mobile menu ---------- */
  var bg = document.getElementById('burger'), mn = document.getElementById('menu');
  if (bg && mn) bg.addEventListener('click', function () { mn.classList.toggle('show'); });

  /* ---------- reveal on scroll ---------- */
  var rv = document.querySelectorAll('.reveal');
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
    }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
    rv.forEach(function (el) { io.observe(el); });
  } else {
    rv.forEach(function (el) { el.classList.add('in'); });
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

  /* ---------- card spotlight ---------- */
  document.addEventListener('mousemove', function (e) {
    var c = e.target.closest ? e.target.closest('.card') : null;
    if (!c) return;
    var r = c.getBoundingClientRect();
    c.style.setProperty('--mx', (e.clientX - r.left) + 'px');
    c.style.setProperty('--my', (e.clientY - r.top) + 'px');
  });

  /* ---------- demo forms ---------- */
  document.querySelectorAll('form.demo-form').forEach(function (f) {
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var ok = f.querySelector('.ok');
      if (ok) ok.style.display = 'block';
      console.log('FORM SUBMITTED (demo):', Object.fromEntries(new FormData(f)));
      f.reset();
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

  var KB = [
    { k: ['quote', 'price', 'rate', 'cost', 'freight'], a: "Happy to help with a quote. I just need a few details and our team will reply with pricing.\nWhat is your name?", go: 'q_name' },
    { k: ['custom', 'document', 'clearance', 'export', 'import', 'paperwork'], a: "For most shipments you need: commercial invoice, packing list, customs declaration, and any import/export licences or certificates required by the country. Exact rules vary by destination.", o: [['Open customs page', 'customs.html'], 'Talk to sales', 'Back to menu'] },
    { k: ['track', 'where is', 'status', 'container'], a: "Live tracking will connect to our tracking system. In this demo, you can use the tracking box on the contact page or share your booking number with our team.", o: [['Open contact page', 'contact.html'], 'Back to menu'] },
    { k: ['division', 'group'], a: "TIG has five divisions: Metals, Coffee, Commodities (timber), Diamonds and Logistics.", o: [['See all divisions', 'divisions.html'], 'TIG Metals', 'TIG Coffee', 'TIG Logistics'] },
    { k: ['tig metals', 'metal', 'copper', 'coltan', 'gold'], a: "TIG Metals handles metals and minerals sourcing with documented provenance and compliance checks. Our metals desk will contact you for pricing or availability.", o: [['Metals details', 'divisions.html#metals'], 'Talk to sales'] },
    { k: ['tig coffee', 'coffee', 'cashew', 'bean'], a: "TIG Coffee trades green coffee and cashew from East African growers to roasters worldwide.", o: [['Coffee details', 'divisions.html#coffee'], 'Talk to sales'] },
    { k: ['timber', 'wood', 'lumber', 'commodit'], a: "TIG Commodities covers timber, lumber and milled wood products, including furniture manufacturing.", o: [['Commodities details', 'divisions.html#commodities'], 'Talk to sales'] },
    { k: ['diamond', 'gem', 'stone'], a: "TIG Diamonds deals in rough and polished stones with certification. Please contact our team for details.", o: [['Diamonds details', 'divisions.html#diamonds'], 'Talk to sales'] },
    { k: ['tig logistics', 'logistic', 'warehouse', 'cold', 'air', 'ocean', 'depot', 'inland'], a: "TIG Logistics covers contract logistics, depot, cold chain, customs, air freight, inland transport and e-commerce parcel delivery.", o: [['Logistics page', 'logistics.html'], 'Get a freight quote'] },
    { k: ['sales', 'contact', 'human', 'agent', 'call', 'whatsapp', 'yes'], a: "Sure, I'll connect you with our sales team. What is your name?", go: 'q_name' },
    { k: ['menu', 'back', 'hi', 'hello', 'salam', 'assalam'], a: "How can I help you?", o: MAIN }
  ];

  function userSay(t) {
    add(t, 'me');
    if (state.step) return flow(t);
    var s = t.toLowerCase().trim(), hit = null;
    KB.forEach(function (e) { if (!hit && e.k.some(function (w) { return s.indexOf(w) > -1; })) hit = e; });
    if (hit) { if (hit.go) state.step = hit.go; botSay(hit.a, hit.o); }
    else botSay("I'm not sure I understood. I can help with quotes, customs documents, tracking, or connect you with our team.", MAIN);
  }
  function flow(t) {
    if (state.step === 'q_name') { state.lead.name = t; state.step = 'q_phone'; botSay('Thanks ' + t + '! What is your phone or WhatsApp number?'); }
    else if (state.step === 'q_phone') { state.lead.phone = t; state.step = 'q_need'; botSay('Great. Briefly, what do you need? (route, cargo, commodity)'); }
    else if (state.step === 'q_need') {
      state.lead.need = t; state.step = null;
      console.log('LEAD CAPTURED (demo):', state.lead);
      botSay('Thank you ' + state.lead.name + '! Your enquiry is recorded and our team will contact you on ' + state.lead.phone + ' shortly.', ['Back to menu']);
      state.lead = {};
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
