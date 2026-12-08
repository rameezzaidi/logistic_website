<?php
require __DIR__ . '/../app/layout.php';
$no = strtoupper(preg_replace('/[^A-Za-z0-9]/', '', getp('no')));
$s = $no !== '' ? row('SELECT * FROM shipments WHERE tracking_no=?', [$no]) : null;
$ev = $s ? rows('SELECT * FROM shipment_events WHERE shipment_id=? ORDER BY created_at DESC, id DESC', [$s['id']]) : [];
if ($no !== '') log_activity('public_track', $no . ($s ? '' : ' (not found)'), null);
$flow = ['Booked', 'Picked Up', 'In Transit', 'At Customs', 'Out for Delivery', 'Delivered'];
$idx = -1; if ($s) { $idx = array_search($s['status'], $flow); if ($idx === false) { foreach ($ev as $e0) { $k = array_search($e0['status'], $flow); if ($k !== false) { $idx = $k; break; } } } }
$logged = current_user();
if ($logged) ui_head('Track a Shipment', $logged['role'] === 'admin' && getp('a') === '1' ? 'admin' : 'user', ''); else auth_open('Track a shipment', 'Enter your TIG tracking number (e.g. TIG26000123).');
?>
<form method="get" class="bar"><input class="search" style="max-width:340px" name="no" placeholder="TIG26000000" value="<?= e($no) ?>" required><button class="btn"><?= icon('search', 16) ?> Track</button></form>
<?php if ($no !== '' && !$s): ?><div class="alert err">No shipment found for <b><?= e($no) ?></b>. Please check the number.</div>
<?php elseif ($s): ?><div class="card" style="<?= $logged ? '' : 'border:0;padding:0' ?>"><h3><span class="mono"><?= e($s['tracking_no']) ?></span> <?= badge($s['status']) ?></h3>
<div class="steps"><?php foreach ($flow as $i => $f) echo '<div class="' . ($i <= $idx ? 'done' : '') . '">' . e($f) . '</div>'; ?></div>
<p class="muted"><?= e($s['origin']) ?> &rarr; <?= e($s['destination']) ?> &middot; <?= e($s['mode']) ?> &middot; ETA <?= fdate($s['eta'], false) ?></p>
<ul class="tl" style="margin-top:18px"><?php foreach ($ev as $x): ?><li><b><?= e($x['status']) ?><?= $x['location'] ? ' &middot; ' . e($x['location']) : '' ?></b><small><?= fdate($x['created_at']) ?></small></li><?php endforeach; ?></ul></div><?php endif; ?>
<?php if ($logged) ui_foot(); else { echo '<p class="alt"><a href="login.php">Sign in</a> to see full details and documents.</p>'; auth_close(); }
