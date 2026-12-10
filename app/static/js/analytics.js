// Google Analytics 4 bootstrap (kept external so the Content-Security-Policy can forbid inline scripts).
(() => {
  const id = document.currentScript?.dataset.ga;
  if (!id) return;
  window.dataLayer = window.dataLayer || [];
  window.gtag = function () { window.dataLayer.push(arguments); };
  window.gtag("js", new Date());
  window.gtag("config", id, { anonymize_ip: true });
})();
