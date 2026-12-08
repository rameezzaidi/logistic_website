<?php
require __DIR__ . '/../app/layout.php';
$u = require_login(); track_page_view('My Shipments');
$st = getp('status'); $qs = getp('q');
$w = 'user_id=?'; $p = [$u['id']];
if ($st !== '' && in_array($st, SHIP_STATUSES, true)) { $w .= ' AND status=?'; $p[] = $st; }
if ($qs !== '') { $w .= ' AND (tracking_no LIKE ? OR origin LIKE ? OR destination LIKE ? OR cargo LIKE ?)'; $l = '%' . $qs . '%'; array_push($p, $l, $l, $l, $l); }
$list = rows("SELECT * FROM shipments WHERE $w ORDER BY updated_at DESC LIMIT 300", $p);
ui_head('My Shipments', 'user', 'shipments');
?>
<form class="bar" method="get"><input class="search" name="q" placeholder="Search tracking, route, cargo" value="<?= e($qs) ?>">
  <select name="status" style="width:auto" onchange="this.form.submit()"><option value="">All statuses</option><?php foreach (SHIP_STATUSES as $s) echo '<option' . ($s === $st ? ' selected' : '') . '>' . e($s) . '</option>'; ?></select>
  <button class="btn ghost sm"><?= icon('search', 15) ?> Search</button><span class="sp"></span><a class="btn sm" href="quotes.php#new"><?= icon('plus', 15) ?> New quote</a></form>
<div class="card"><div class="tw"><table><tr><th>Tracking no.</th><th>Division</th><th>Mode</th><th>Route</th><th>Cargo</th><th>Status</th><th>ETA</th></tr>
<?php foreach ($list as $s): ?><tr><td><a class="mono" style="color:var(--acc)" href="shipment.php?id=<?= (int)$s['id'] ?>"><?= e($s['tracking_no']) ?></a></td><td><?= e($s['division']) ?></td><td><?= e($s['mode']) ?></td><td><?= e($s['origin']) ?> &rarr; <?= e($s['destination']) ?></td><td><?= e($s['cargo']) ?></td><td><?= badge($s['status']) ?></td><td><?= fdate($s['eta'], false) ?></td></tr><?php endforeach; ?>
<?php if (!$list) echo '<tr><td colspan="7" class="empty">No shipments found.</td></tr>'; ?></table></div></div>
<?php ui_foot();
