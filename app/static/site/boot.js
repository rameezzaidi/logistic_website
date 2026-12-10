/* Runs in <head> before paint: restores template/mode choice and skips the preloader after the first page. */
try{var d=document.documentElement;d.classList.add('js');try{if(sessionStorage.getItem('tig_pre'))d.classList.add('nopre');}catch(e){}
if(d.hasAttribute('data-switcher')){var t=localStorage.getItem('tig_t'),m=localStorage.getItem('tig_m');if(t)d.dataset.t=t;if(m)d.dataset.m=m;}}catch(e){}
