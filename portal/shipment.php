<?php
require __DIR__ . '/../app/layout.php';
$u = require_login();
$s = row('SELECT * FROM shipments WHERE id=? AND user_id=?', [(int)getp('id'), $u['id']]);
if (!$s) { http_response_code(404); exit('Shipment not found.'); }
track_page_view('Shipment ' . $s['tracking_no']);
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    csrf_check();
    if (!empty($_FILES['file']['name'])) {
        $err = save_upload($_FILES['file'], (int)$u['id'], (int)$s['id'], post('title'), in_array(post('category'), DOC_CATS, true) ? post('category') : 'Other', (int)$u['id']);
        flash($err ?: 'Document uploaded.', $err ? 'err' : 'ok');
    }
    redirect('shipment.php?id=' . (int)$s['id']);
}
$ev = rows('SELECT * FROM shipment_events WHERE shipment_id=? ORDER BY created_at DESC, id DESC', [$s['id']]);
$docs = rows('SELECT * FROM documents WHERE shipment_id=? ORDER BY created_at DESC', [$s['id']]);
$flow = ['Booked', 'Picked Up', 'In Transit', 'At Customs', 'Out for Delivery', 'Delivered'];
$idx = array_search($s['status'], $flow); if ($idx === false) { $idx = -1; foreach ($ev as $e0) { $k = array_search($e0['status'], $flow); if ($k !== false) { $idx = $k; break; } } }
ui_head('Shipment ' . $s['tracking_no'], 'user', 'shipments');
?>
<div class="card"><div class="steps"><?php foreach ($flow as $i => $f) echo '<div class="' . ($i <= $idx ? 'done' : '') . '">' . e($f) . '</div>'; ?></div>
  <div class="grid g2"><dl class="dl"><dt>Status</dt><dd><?= badge($s['status']) ?></dd><dt>Division</dt><dd><?= e($s['division']) ?></dd><dt>Mode</dt><dd><?= e($s['mode']) ?></dd><dt>ETA</dt><dd><?= fdate($s['eta'], false) ?></dd></dl>
  <dl class="dl"><dt>From</dt><dd><?= e($s['origin']) ?></dd><dt>To</dt><dd><?= e($s['destination']) ?></dd><dt>Cargo</dt><dd><?= e($s['cargo']) ?></dd><dt>Weight</dt><dd><?= $s['weight_kg'] !== null ? number_format((float)$s['weight_kg']) . ' kg' : '-' ?></dd></dl></div></div>
<div class="grid g2" style="margin-top:18px">
  <div class="card"><h3>Tracking history</h3><ul class="tl"><?php foreach ($ev as $x): ?><li><b><?= e($x['status']) ?><?= $x['location'] ? ' &middot; ' . e($x['location']) : '' ?></b><small><?= fdate($x['created_at']) ?></small><?php if ($x['note']) echo '<div class="muted">' . e($x['note']) . '</div>'; ?></li><?php endforeach; if (!$ev) echo '<li class="muted">No updates yet.</li>'; ?></ul></div>
  <div class="card"><h3>Documents</h3>
    <?php foreach ($docs as $d): ?><div style="display:flex;justify-content:space-between;gap:10px;padding:8px 0;border-bottom:1px solid var(--line)"><span><?= e($d['title']) ?> <small class="muted">(<?= e($d['category']) ?>, <?= human_size((int)$d['size']) ?>)</small></span><a class="btn ghost sm" href="download.php?id=<?= (int)$d['id'] ?>"><?= icon('down', 15) ?></a></div><?php endforeach; if (!$docs) echo '<p class="muted">No documents attached.</p>'; ?>
    <form method="post" enctype="multipart/form-data" style="margin-top:14px"><?= csrf_field() ?>
      <label>Attach a document</label><input type="file" name="file" required><div class="frm"><div><label>Title</label><input name="title"></div><div><label>Category</label><select name="category"><?php foreach (DOC_CATS as $c) echo '<option>' . e($c) . '</option>'; ?></select></div></div>
      <button class="btn sm" style="margin-top:14px">Upload</button></form></div>
</div>
<?php ui_foot();
