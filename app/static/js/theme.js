/* Applies the saved portal theme before first paint (dark by default). */
try { var t = localStorage.getItem("tig_portal_theme"); if (t === "light" || t === "dark") document.documentElement.dataset.theme = t; } catch (e) {}
