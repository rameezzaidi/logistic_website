<?php
require __DIR__ . '/../app/layout.php';
$u = require_login(); track_page_view('Dashboard');
$id = (int)$u['id'];
$tot = (int)val('SELECT COUNT(*) FROM shipments WHERE user_id=?', [$id]);
$active = (int)val("SELECT COUNT(*) FROM shipments WHERE user_id=? AND status NOT IN ('Delivered')", [$id]);
$deliv = (int)val("SELECT COUNT(*) FROM shipments WHERE user_id=? AND status='Delivered'", [$id]);
$openq = (int)val("SELECT COUNT(*) FROM quotes WHERE user_id=? AND status IN ('New','In Review','Quoted')", [$id]);
$ships = rows('SELECT * FROM shipments WHERE user_id=? ORDER BY updated_at DESC LIMIT 6', [$id]);
$quotes = rows('SELECT * FROM quotes WHERE user_id=? ORDER BY created_at DESC LIMIT 4', [$id]);
ui_head('Dashboard', 'user', 'index');
?>
<p class="muted" style="margin:-8px 0 20px">Hello <b style="color:var(--text)"><?= e($u['name']) ?></b>, here is what is happening with your cargo.</p>
<div class="grid g4">
  <div class="card kpi"><small>Active shipments</small><b><?= $active ?></b><span>in progress now</span></div>
  <div class="card kpi"><small>Delivered</small><b><?= $deliv ?></b><span>completed</span></div>
  <div class="card kpi"><small>Open quotes</small><b><?= $openq ?></b><span>awaiting action</span></div>
  <div class="card kpi"><small>Total shipments</small><b><?= $tot ?></b><span>all time</span></div>
</div>
<div class="grid g21" style="margin-top:18px">
  <div class="card"><h3>Recent shipments <a class="btn ghost sm" href="shipments.php">View all</a></h3>
    <?php if (!$ships): ?><div class="empty">No shipments yet. Request a quote to get started.</div><?php else: ?>
    <div class="tw"><table><tr><th>Tracking</th><th>Route</th><th>Status</th><th>ETA</th></tr>
    <?php foreach ($ships as $s): ?><tr><td><a class="mono" style="color:var(--acc)" href="shipment.php?id=<?= (int)$s['id'] ?>"><?= e($s['tracking_no']) ?></a></td><td><?= e($s['origin']) ?> &rarr; <?= e($s['destination']) ?></td><td><?= badge($s['status']) ?></td><td><?= fdate($s['eta'], false) ?></td></tr><?php endforeach; ?></table></div><?php endif; ?>
  </div>
  <div class="card"><h3>Quick actions</h3>
    <div class="grid" style="gap:10px"><a class="btn" href="quotes.php#new"><?= icon('plus') ?> Request a quote</a><a class="btn ghost" href="documents.php"><?= icon('doc') ?> Upload documents</a><a class="btn ghost" href="track.php"><?= icon('search') ?> Track by number</a></div>
    <h3 style="margin-top:24px">Latest quotes</h3>
    <?php foreach ($quotes as $x): ?><div style="display:flex;justify-content:space-between;gap:8px;padding:8px 0;border-bottom:1px solid var(--line)"><span class="mono"><?= e($x['ref']) ?></span><?= badge($x['status']) ?></div><?php endforeach; if (!$quotes) echo '<p class="muted">No quotes yet.</p>'; ?>
  </div>
</div>
<?php ui_foot();
