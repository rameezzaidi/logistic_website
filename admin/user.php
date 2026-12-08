<?php
require __DIR__ . '/../app/layout.php';
$a = require_admin();
$t = row('SELECT * FROM users WHERE id=?', [(int)getp('id')]); if (!$t) { http_response_code(404); exit('Not found'); }
track_page_view('Admin viewing user ' . $t['email']);
if ($_SERVER['REQUEST_METHOD'] === 'POST') { csrf_check(); $np = (string)($_POST['newpass'] ?? ''); if (strlen($np) >= 8) { q('UPDATE users SET password_hash=? WHERE id=?', [password_hash($np, PASSWORD_DEFAULT), $t['id']]); log_activity('admin_pw_reset', $t['email']); flash('Password reset.'); } else flash('Password must be 8+ characters.', 'err'); redirect('user.php?id=' . $t['id']); }
$ships = rows('SELECT * FROM shipments WHERE user_id=? ORDER BY updated_at DESC', [$t['id']]);
$quotes = rows('SELECT * FROM quotes WHERE user_id=? ORDER BY created_at DESC', [$t['id']]);
$act = rows('SELECT * FROM activity_log WHERE user_id=? ORDER BY id DESC LIMIT 60', [$t['id']]);
$stats = row("SELECT SUM(action='login') logins, SUM(action='page_view') views, SUM(action='download') dl, SUM(action='upload') up FROM activity_log WHERE user_id=?", [$t['id']]);
$online = $t['last_seen'] && strtotime($t['last_seen']) > time() - 300;
ui_head($t['name'], 'admin', 'users');
?>
<div class="grid g4"><div class="card kpi"><small>Status</small><b style="font-size:24px;padding-top:8px"><span class="<?= $online ? 'online' : 'offline' ?>"></span><?= $online ? 'Online' : 'Offline' ?></b><span>Last seen <?= fdate($t['last_seen']) ?></span></div>
<div class="card kpi"><small>Logins</small><b><?= (int)$stats['logins'] ?></b><span>last: <?= fdate($t['last_login']) ?></span></div><div class="card kpi"><small>Page views</small><b><?= (int)$stats['views'] ?></b><span>in the portal</span></div><div class="card kpi"><small>Uploads / downloads</small><b><?= (int)$stats['up'] ?> / <?= (int)$stats['dl'] ?></b><span>documents</span></div></div>
<div class="grid g2" style="margin-top:18px"><div class="card"><h3>Profile <?= badge($t['status']) ?></h3><dl class="dl"><dt>Name</dt><dd><?= e($t['name']) ?></dd><dt>Email</dt><dd><?= e($t['email']) ?></dd><dt>Phone</dt><dd><?= e($t['phone'] ?: '-') ?></dd><dt>Company</dt><dd><?= e($t['company'] ?: '-') ?></dd><dt>Role</dt><dd><?= e(ucfirst($t['role'])) ?></dd><dt>Joined</dt><dd><?= fdate($t['created_at']) ?></dd></dl>
<form method="post" class="bar" style="margin:18px 0 0"><?= csrf_field() ?><input class="search" type="password" name="newpass" placeholder="New password (8+)" minlength="8" required><button class="btn ghost sm">Reset password</button></form></div>
<div class="card"><h3>Shipments (<?= count($ships) ?>) / Quotes (<?= count($quotes) ?>)</h3><?php foreach ($ships as $s): ?><a href="shipment.php?id=<?= (int)$s['id'] ?>" style="display:flex;justify-content:space-between;padding:7px 0;border-bottom:1px solid var(--line)"><span class="mono"><?= e($s['tracking_no']) ?></span><?= badge($s['status']) ?></a><?php endforeach; foreach ($quotes as $x): ?><a href="quotes.php?id=<?= (int)$x['id'] ?>" style="display:flex;justify-content:space-between;padding:7px 0;border-bottom:1px solid var(--line)"><span class="mono"><?= e($x['ref']) ?></span><?= badge($x['status']) ?></a><?php endforeach; if (!$ships && !$quotes) echo '<p class="muted">Nothing yet.</p>'; ?></div></div>
<div class="card" style="margin-top:18px"><h3>Activity timeline</h3><ul class="tl"><?php foreach ($act as $r): ?><li><b><?= e(str_replace('_', ' ', $r['action'])) ?><?= $r['detail'] ? ' &middot; ' . e($r['detail']) : '' ?></b><small><?= fdate($r['created_at']) ?> &middot; <?= e($r['ip']) ?> &middot; <?= e(ua_label($r['user_agent'])) ?></small></li><?php endforeach; if (!$act) echo '<li class="muted">No activity recorded.</li>'; ?></ul></div>
<?php ui_foot();
