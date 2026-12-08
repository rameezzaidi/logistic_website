<?php
require __DIR__ . '/../app/layout.php';
$a = require_admin(); track_page_view('Admin Shipments');
$st = getp('status'); $qs = getp('q'); $w = '1=1'; $p = [];
if ($st !== '' && in_array($st, SHIP_STATUSES, true)) { $w .= ' AND s.status=?'; $p[] = $st; }
if ($qs !== '') { $w .= ' AND (s.tracking_no LIKE ? OR s.origin LIKE ? OR s.destination LIKE ? OR u.name LIKE ? OR u.company LIKE ?)'; $l = '%' . $qs . '%'; array_push($p, $l, $l, $l, $l, $l); }
$pg = paginate((int)val("SELECT COUNT(*) FROM shipments s JOIN users u ON u.id=s.user_id WHERE $w", $p), 20, (int)getp('page', '1'));
$list = rows("SELECT s.*, u.name uname, u.company FROM shipments s JOIN users u ON u.id=s.user_id WHERE $w ORDER BY s.updated_at DESC LIMIT {$pg['per']} OFFSET {$pg['offset']}", $p);
ui_head('Shipments', 'admin', 'shipments');
?>
<form class="bar" method="get"><input class="search" name="q" placeholder="Search tracking, customer, route" value="<?= e($qs) ?>"><select name="status" style="width:auto" onchange="this.form.submit()"><option value="">All statuses</option><?php foreach (SHIP_STATUSES as $s) echo '<option' . ($s === $st ? ' selected' : '') . '>' . e($s) . '</option>'; ?></select><button class="btn ghost sm">Search</button><span class="sp"></span><a class="btn sm" href="shipment.php"><?= icon('plus', 15) ?> New shipment</a></form>
<div class="card"><div class="tw"><table><tr><th>Tracking</th><th>Customer</th><th>Division</th><th>Route</th><th>Status</th><th>ETA</th><th></th></tr>
<?php foreach ($list as $s): ?><tr><td class="mono"><?= e($s['tracking_no']) ?></td><td><?= e($s['uname']) ?><br><small class="muted"><?= e($s['company']) ?></small></td><td><?= e($s['division']) ?> / <?= e($s['mode']) ?></td><td><?= e($s['origin']) ?> &rarr; <?= e($s['destination']) ?></td><td><?= badge($s['status']) ?></td><td><?= fdate($s['eta'], false) ?></td><td><a class="btn ghost sm" href="shipment.php?id=<?= (int)$s['id'] ?>"><?= icon('edit', 15) ?> Manage</a></td></tr><?php endforeach; if (!$list) echo '<tr><td colspan="7" class="empty">No shipments.</td></tr>'; ?></table></div>
<div class="pager"><?php for ($i = 1; $i <= $pg['pages']; $i++) echo $i === $pg['page'] ? "<span class='cur'>$i</span>" : '<a href="?' . e(http_build_query(['q' => $qs, 'status' => $st, 'page' => $i])) . "\">$i</a>"; ?></div></div>
<?php ui_foot();
