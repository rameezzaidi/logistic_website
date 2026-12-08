<?php
declare(strict_types=1);
require_once __DIR__ . '/bootstrap.php';

function icon(string $n, int $s = 18): string {
    $p = [
        'home' => '<path d="M3 11l9-8 9 8v9a1 1 0 01-1 1h-5v-6H9v6H4a1 1 0 01-1-1z"/>',
        'box' => '<path d="M21 8l-9-5-9 5v8l9 5 9-5zM3 8l9 5 9-5M12 13v8"/>',
        'quote' => '<path d="M5 4h14v12H9l-4 4zM8 8h8M8 12h5"/>',
        'doc' => '<path d="M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6"/>',
        'user' => '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0116 0"/>',
        'users' => '<circle cx="9" cy="8" r="3.5"/><path d="M2 20a7 7 0 0114 0M17 5a3.5 3.5 0 010 7M22 20a6 6 0 00-4-5.6"/>',
        'pulse' => '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
        'logout' => '<path d="M9 4H5a1 1 0 00-1 1v14a1 1 0 001 1h4M16 8l4 4-4 4M20 12H9"/>',
        'search' => '<circle cx="11" cy="11" r="7"/><path d="M21 21l-5-5"/>',
        'plus' => '<path d="M12 5v14M5 12h14"/>',
        'down' => '<path d="M12 4v12M6 12l6 6 6-6M4 21h16"/>',
        'globe' => '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>',
        'moon' => '<path d="M20 14A8 8 0 0110 4a8 8 0 1010 10z"/>',
        'edit' => '<path d="M4 20h4L19 9l-4-4L4 16zM14 6l4 4"/>',
        'trash' => '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
        'check' => '<path d="M5 12l5 5 9-10"/>',
    ][$n] ?? '';
    return '<svg width="' . $s . '" height="' . $s . '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' . $p . '</svg>';
}

function ui_head(string $title, string $area, string $active = ''): void {
    $u = current_user();
    $nav = $area === 'admin' ? [
        ['index', 'admin/index.php', 'Dashboard', 'home'], ['shipments', 'admin/shipments.php', 'Shipments', 'box'],
        ['quotes', 'admin/quotes.php', 'Quote Requests', 'quote'], ['users', 'admin/users.php', 'Users', 'users'],
        ['documents', 'admin/documents.php', 'Documents', 'doc'], ['activity', 'admin/activity.php', 'User Activity', 'pulse'],
    ] : [
        ['index', 'portal/index.php', 'Dashboard', 'home'], ['shipments', 'portal/shipments.php', 'My Shipments', 'box'],
        ['quotes', 'portal/quotes.php', 'Quotes', 'quote'], ['documents', 'portal/documents.php', 'Documents', 'doc'],
        ['profile', 'portal/profile.php', 'My Profile', 'user'],
    ];
    $authpage = !$u;
    ?><!doctype html>
<html lang="en" data-t="aurum" data-m="dark">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title><?= e($title) ?> | TIG <?= $area === 'admin' ? 'Admin' : 'Portal' ?></title>
<meta name="robots" content="noindex">
<link rel="icon" type="image/svg+xml" href="<?= e(url('assets/logo-mark.svg')) ?>">
<script>try{var d=document.documentElement,t=localStorage.getItem('tig_t'),m=localStorage.getItem('tig_m');if(t)d.dataset.t=t;if(m)d.dataset.m=m;}catch(e){}</script>
<link rel="stylesheet" href="<?= e(url('assets/portal.css')) ?>">
</head>
<body class="<?= $authpage ? 'auth' : 'app' ?> area-<?= e($area) ?>">
<?php if ($authpage) { return; } ?>
<aside class="side" id="side">
  <a class="brand" href="<?= e(url('index.html')) ?>"><img src="<?= e(url('assets/logo-mark.svg')) ?>" alt=""><span>TIG <small><?= $area === 'admin' ? 'ADMIN' : 'PORTAL' ?></small></span></a>
  <nav>
    <?php foreach ($nav as $n): ?>
      <a href="<?= e(url($n[1])) ?>" class="<?= $active === $n[0] ? 'on' : '' ?>"><?= icon($n[3]) ?><span><?= e($n[2]) ?></span></a>
    <?php endforeach; ?>
    <hr>
    <a href="<?= e(url('portal/track.php')) ?>"><?= icon('search') ?><span>Track a Shipment</span></a>
    <a href="<?= e(url('index.html')) ?>"><?= icon('globe') ?><span>Back to Website</span></a>
    <?php if ($u['role'] === 'admin'): ?>
      <a href="<?= e(url($area === 'admin' ? 'portal/index.php' : 'admin/index.php')) ?>"><?= icon('user') ?><span><?= $area === 'admin' ? 'Open User Portal' : 'Open Admin Panel' ?></span></a>
    <?php endif; ?>
  </nav>
</aside>
<div class="main">
  <header class="top">
    <button class="burger" id="sideBtn" aria-label="Menu"><span></span><span></span><span></span></button>
    <h1><?= e($title) ?></h1>
    <div class="top-r">
      <select id="thSel" aria-label="Theme"><option value="aurum">Aurum</option><option value="meridian">Meridian</option><option value="terra">Terra</option><option value="nova">Nova</option><option value="atlas">Atlas</option></select>
      <button id="modeBtn" class="icon-btn" aria-label="Dark / light"><?= icon('moon') ?></button>
      <div class="me"><div class="av"><?= e(strtoupper(substr($u['name'], 0, 1))) ?></div><div><b><?= e($u['name']) ?></b><small><?= e($u['role'] === 'admin' ? 'Administrator' : ($u['company'] ?: 'Customer')) ?></small></div></div>
      <form method="post" action="<?= e(url($area === 'admin' ? 'admin/logout.php' : 'portal/logout.php')) ?>"><?= csrf_field() ?><button class="icon-btn" title="Sign out" aria-label="Sign out"><?= icon('logout') ?></button></form>
    </div>
  </header>
  <main class="content">
  <?php foreach (flashes() as [$t, $m]): ?><div class="alert <?= e($t) ?>"><?= e($m) ?></div><?php endforeach; ?>
<?php
}

function ui_foot(): void {
    ?>
  </main>
  <footer class="pfoot">&copy; <?= date('Y') ?> TIG Group Limited &middot; Secure customer portal</footer>
</div>
<script src="<?= e(url('assets/portal.js')) ?>"></script>
</body></html>
<?php
}

/* auth pages (login/register) share one wrapper */
function auth_open(string $title, string $sub, string $area = 'user'): void {
    ui_head($title, $area);
    ?>
<div class="auth-wrap">
  <div class="auth-art">
    <img src="<?= e(url('assets/logo-mark.svg')) ?>" alt="TIG Group">
    <h2><?= $area === 'admin' ? 'TIG Admin Console' : 'TIG Customer Portal' ?></h2>
    <p>We are the source. Track shipments, request quotes and manage your documents in one secure place.</p>
    <ul><li>Live shipment tracking</li><li>Quotes and customs documents</li><li>One account for all five divisions</li></ul>
    <a class="lnk" href="<?= e(url('index.html')) ?>">&larr; Back to website</a>
  </div>
  <div class="auth-card">
    <h3><?= e($title) ?></h3><p class="muted"><?= e($sub) ?></p>
    <?php foreach (flashes() as [$t, $m]): ?><div class="alert <?= e($t) ?>"><?= e($m) ?></div><?php endforeach; ?>
<?php
}
function auth_close(): void {
    ?>
  </div>
</div>
<script src="<?= e(url('assets/portal.js')) ?>"></script>
</body></html>
<?php
}
