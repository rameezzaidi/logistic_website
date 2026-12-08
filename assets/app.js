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
    var s = sw ? sw.offsetHeight : 0;
    var navH = window.innerWidth <= 980 ? 76 : 88;
    document.body.style.paddingTop = (s + navH) + 'px';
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
  if (bg && mn) bg.addEventListener('click', function () { mn.classList.toggle('show'); });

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

  /* ---------- forms: save to the portal backend (PHP) when available ---------- */
  function sendLead(payload, cb) {
    fetch('api/quote.php', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
      .then(function (r) { return r.json(); })
      .then(function (d) { cb(d && d.ok ? d : null, d); })
      .catch(function () { cb(null, null); });
  }
  window.TIG_sendLead = sendLead;
  document.querySelectorAll('form.demo-form').forEach(function (f) {
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var ok = f.querySelector('.ok'), data = Object.fromEntries(new FormData(f));
      if (f.dataset.api === 'track') {
        location.href = 'portal/track.php?no=' + encodeURIComponent(data.track || '');
        return;
      }
      if (f.dataset.api === 'quote') {
        var msg = [data.message || '', data.company ? 'Company: ' + data.company : ''].filter(Boolean).join('\n');
        var body = { name: data.name, email: data.email || '', phone: data.phone || '', division: data.division || '', origin: data.origin || '', destination: data.destination || '', cargo: data.cargo || '', message: msg, source: 'website' };
        sendLead(body, function (d, raw) {
          if (ok) {
            if (d) ok.textContent = 'Thank you! Your request ' + d.ref + ' was received. We will contact you shortly.';
            else if (raw && raw.error) ok.textContent = 'Please check your details: ' + raw.error;
            else ok.textContent = 'Thank you! (Demo mode: start the PHP server to save requests.)';
            ok.style.display = 'block';
          }
          if (d) f.reset(); else console.log('FORM (not saved):', body);
        });
        return;
      }
      if (ok) ok.style.display = 'block';
      console.log('FORM SUBMITTED (demo):', data);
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
      console.log('LEAD CAPTURED:', state.lead);
      sendLead({ name: state.lead.name, phone: state.lead.phone, need: state.lead.need, source: 'chatbot' }, function () {});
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
