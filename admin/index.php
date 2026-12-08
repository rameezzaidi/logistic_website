<?php
require __DIR__ . '/../app/layout.php';
$a = require_admin(); track_page_view('Admin Dashboard');
$c = fn($sql, $p = []) => (int)val($sql, $p);
$k = ['users' => $c("SELECT COUNT(*) FROM users WHERE role='user'"), 'online' => $c("SELECT COUNT(*) FROM users WHERE last_seen > (NOW() - INTERVAL 5 MINUTE)"),
      'ships' => $c('SELECT COUNT(*) FROM shipments'), 'active' => $c("SELECT COUNT(*) FROM shipments WHERE status NOT IN ('Delivered')"),
      'newq' => $c("SELECT COUNT(*) FROM quotes WHERE status='New'"), 'q' => $c('SELECT COUNT(*) FROM quotes'), 'docs' => $c('SELECT COUNT(*) FROM documents'),
      'delay' => $c("SELECT COUNT(*) FROM shipments WHERE status IN ('Delayed','On Hold')")];
$byStatus = rows('SELECT status, COUNT(*) n FROM shipments GROUP BY status ORDER BY n DESC');
$byDiv = rows('SELECT division, COUNT(*) n FROM shipments GROUP BY division ORDER BY n DESC');
$bySrc = rows('SELECT source, COUNT(*) n FROM quotes GROUP BY source');
$months = []; for ($i = 5; $i >= 0; $i--) { $m = date('Y-m', strtotime("-$i months")); $months[$m] = ['l' => date('M', strtotime("-$i months")), 'n' => 0]; }
foreach (rows("SELECT DATE_FORMAT(created_at,'%Y-%m') m, COUNT(*) n FROM shipments WHERE created_at >= (NOW() - INTERVAL 6 MONTH) GROUP BY m") as $r) if (isset($months[$r['m']])) $months[$r['m']]['n'] = (int)$r['n'];
$maxm = max(1, max(array_column($months, 'n')));
$recent = rows('SELECT l.*, u.name FROM activity_log l LEFT JOIN users u ON u.id=l.user_id ORDER BY l.id DESC LIMIT 8');
$newQ = rows("SELECT * FROM quotes WHERE status='New' ORDER BY created_at DESC LIMIT 5");
$maxS = max(1, ...array_column($byStatus ?: [['n' => 1]], 'n'));
ui_head('Admin Dashboard', 'admin', 'index');
?>
<div class="grid g4">
<div class="card kpi"><small>Customers</small><b><?= $k['users'] ?></b><span><span class="online"></span><?= $k['online'] ?> online now</span></div>
<div class="card kpi"><small>Shipments</small><b><?= $k['ships'] ?></b><span><?= $k['active'] ?> active &middot; <?= $k['delay'] ?> need attention</span></div>
<div class="card kpi"><small>Quote requests</small><b><?= $k['q'] ?></b><span><?= $k['newq'] ?> new, unanswered</span></div>
<div class="card kpi"><small>Documents</small><b><?= $k['docs'] ?></b><span>stored securely</span></div>
</div>
<div class="grid g21" style="margin-top:18px">
  <div class="card"><h3>Shipments created (last 6 months)</h3><div class="chart"><?php foreach ($months as $m): ?><div class="col"><b><?= $m['n'] ?></b><div class="b" style="height:<?= max(2, round($m['n'] / $maxm * 100)) ?>%"></div><?= e($m['l']) ?></div><?php endforeach; ?></div></div>
  <div class="card"><h3>By status</h3><?php foreach ($byStatus as $r): ?><div class="hbar"><div><span><?= e($r['status']) ?></span><b><?= (int)$r['n'] ?></b></div><i style="--w:<?= round($r['n'] / $maxS * 100) ?>%"></i></div><?php endforeach; if (!$byStatus) echo '<p class="muted">No data.</p>'; ?></div>
</div>
<div class="grid g3" style="margin-top:18px">
  <div class="card"><h3>By division</h3><?php $mx = max(1, ...array_column($byDiv ?: [['n' => 1]], 'n')); foreach ($byDiv as $r): ?><div class="hbar"><div><span><?= e($r['division']) ?></span><b><?= (int)$r['n'] ?></b></div><i style="--w:<?= round($r['n'] / $mx * 100) ?>%"></i></div><?php endforeach; ?></div>
  <div class="card"><h3>Quote sources</h3><?php $mx = max(1, ...array_column($bySrc ?: [['n' => 1]], 'n')); foreach ($bySrc as $r): ?><div class="hbar"><div><span><?= e(ucfirst($r['source'])) ?></span><b><?= (int)$r['n'] ?></b></div><i style="--w:<?= round($r['n'] / $mx * 100) ?>%"></i></div><?php endforeach; ?></div>
  <div class="card"><h3>New quote requests <a class="btn ghost sm" href="quotes.php">All</a></h3><?php foreach ($newQ as $x): ?><a href="quotes.php?id=<?= (int)$x['id'] ?>" style="display:block;padding:8px 0;border-bottom:1px solid var(--line)"><span class="mono"><?= e($x['ref']) ?></span> <?= badge($x['status']) ?><br><small class="muted"><?= e($x['name']) ?> &middot; <?= e($x['origin']) ?> &rarr; <?= e($x['destination']) ?></small></a><?php endforeach; if (!$newQ) echo '<p class="muted">Nothing waiting.</p>'; ?></div>
</div>
<div class="card" style="margin-top:18px"><h3>Latest user activity <a class="btn ghost sm" href="activity.php">Open tracking</a></h3><div class="tw"><table><tr><th>When</th><th>User</th><th>Action</th><th>Detail</th><th>IP</th></tr>
<?php foreach ($recent as $r): ?><tr><td><?= fdate($r['created_at']) ?></td><td><?= e($r['name'] ?: 'Guest') ?></td><td><?= e($r['action']) ?></td><td><?= e($r['detail']) ?></td><td class="mono"><?= e($r['ip']) ?></td></tr><?php endforeach; ?></table></div></div>
<?php ui_foot();
