/* TIG portal: theme, mobile menu, small UX helpers */
(function(){
  var d=document.documentElement;
  var sel=document.getElementById('thSel');
  if(sel){sel.value=d.dataset.t;sel.addEventListener('change',function(){d.dataset.t=sel.value;try{localStorage.setItem('tig_t',sel.value);}catch(e){}});}
  var mb=document.getElementById('modeBtn');
  if(mb)mb.addEventListener('click',function(){var m=d.dataset.m==='dark'?'light':'dark';d.dataset.m=m;try{localStorage.setItem('tig_m',m);}catch(e){}});
  var sb=document.getElementById('sideBtn'),sd=document.getElementById('side');
  if(sb&&sd)sb.addEventListener('click',function(){sd.classList.toggle('open');});
  document.addEventListener('click',function(e){if(sd&&sd.classList.contains('open')&&!sd.contains(e.target)&&e.target!==sb&&!sb.contains(e.target))sd.classList.remove('open');});
  document.querySelectorAll('[data-confirm]').forEach(function(f){f.addEventListener('submit',function(e){if(!confirm(f.getAttribute('data-confirm')))e.preventDefault();});});
  // auto-hide success alerts
  setTimeout(function(){document.querySelectorAll('.alert.ok').forEach(function(a){a.style.transition='opacity .6s';a.style.opacity=0;setTimeout(function(){a.remove();},700);});},5000);
})();
