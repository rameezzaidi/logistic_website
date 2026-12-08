<?php
require __DIR__ . '/../app/layout.php';
$a = require_admin();
$id = (int)getp('id'); $s = $id ? row('SELECT * FROM shipments WHERE id=?', [$id]) : null;
if ($id && !$s) { http_response_code(404); exit('Not found'); }
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    csrf_check(); $act = post('act');
    if ($act === 'save') {
        $uid = (int)post('user_id'); if (!val('SELECT 1 FROM users WHERE id=?', [$uid])) { flash('Choose a customer.', 'err'); redirect($_SERVER['REQUEST_URI']); }
        $f = [$uid, in_array(post('division'), DIVISIONS, true) ? post('division') : 'Logistics', in_array(post('mode'), MODES, true) ? post('mode') : 'Ocean', mb_substr(post('origin'), 0, 120), mb_substr(post('destination'), 0, 120), mb_substr(post('cargo'), 0, 255), post('weight') === '' ? null : (float)post('weight'), post('eta') ?: null];
        if ($f[3] === '' || $f[4] === '') { flash('Origin and destination are required.', 'err'); redirect($_SERVER['REQUEST_URI']); }
        if ($s) { q('UPDATE shipments SET user_id=?,division=?,mode=?,origin=?,destination=?,cargo=?,weight_kg=?,eta=? WHERE id=?', [...$f, $s['id']]); log_activity('admin_shipment_edit', $s['tracking_no']); flash('Shipment updated.'); redirect('shipment.php?id=' . $s['id']); }
        $tn = new_tracking_no();
        q('INSERT INTO shipments(tracking_no,user_id,division,mode,origin,destination,cargo,weight_kg,eta) VALUES(?,?,?,?,?,?,?,?,?)', [$tn, ...$f]);
        $nid = (int)db()->lastInsertId(); add_event($nid, 'Booked', $f[3], 'Shipment booked', (int)$a['id']); log_activity('admin_shipment_create', $tn); flash("Shipment $tn created."); redirect('shipment.php?id=' . $nid);
    }
    if ($s && $act === 'event') {
        $stt = in_array(post('status'), SHIP_STATUSES, true) ? post('status') : null;
        if (!$stt) flash('Invalid status.', 'err'); else { add_event((int)$s['id'], $stt, post('location'), post('note'), (int)$a['id']); log_activity('admin_status_update', $s['tracking_no'] . ' -> ' . $stt); flash('Status updated; customer can see it now.'); }
        redirect('shipment.php?id=' . $s['id']);
    }
    if ($s && $act === 'doc' && !empty($_FILES['file']['name'])) { $err = save_upload($_FILES['file'], (int)$s['user_id'], (int)$s['id'], post('title'), in_array(post('category'), DOC_CATS, true) ? post('category') : 'Other', (int)$a['id']); flash($err ?: 'Document added for the customer.', $err ? 'err' : 'ok'); redirect('shipment.php?id=' . $s['id']); }
    if ($s && $act === 'delete') { q('DELETE FROM shipments WHERE id=?', [$s['id']]); log_activity('admin_shipment_delete', $s['tracking_no']); flash('Shipment deleted.'); redirect('shipments.php'); }
}
$users = rows("SELECT id,name,company FROM users WHERE role='user' AND status='active' ORDER BY name");
$ev = $s ? rows('SELECT e.*, u.name by_name FROM shipment_events e LEFT JOIN users u ON u.id=e.created_by WHERE shipment_id=? ORDER BY created_at DESC, e.id DESC', [$s['id']]) : [];
$docs = $s ? rows('SELECT * FROM documents WHERE shipment_id=? ORDER BY created_at DESC', [$s['id']]) : [];
$v = fn($k, $d = '') => e($s[$k] ?? $d);
ui_head($s ? 'Shipment ' . $s['tracking_no'] : 'New shipment', 'admin', 'shipments');
?>
<div class="grid <?= $s ? 'g2' : '' ?>">
<div class="card"><h3><?= $s ? 'Details ' . badge($s['status']) : 'Create shipment' ?></h3>
<form method="post"><?= csrf_field() ?><input type="hidden" name="act" value="save">
<div class="frm"><div class="full"><label>Customer</label><select name="user_id" required><option value="">Select...</option><?php foreach ($users as $u) echo '<option value="' . (int)$u['id'] . '"' . ($s && (int)$s['user_id'] === (int)$u['id'] ? ' selected' : '') . '>' . e($u['name'] . ($u['company'] ? ' - ' . $u['company'] : '')) . '</option>'; ?></select></div>
<div><label>Division</label><select name="division"><?php foreach (DIVISIONS as $d) echo '<option' . (($s['division'] ?? '') === $d ? ' selected' : '') . '>' . e($d) . '</option>'; ?></select></div>
<div><label>Mode</label><select name="mode"><?php foreach (MODES as $d) echo '<option' . (($s['mode'] ?? '') === $d ? ' selected' : '') . '>' . e($d) . '</option>'; ?></select></div>
<div><label>Origin</label><input name="origin" value="<?= $v('origin') ?>" required></div><div><label>Destination</label><input name="destination" value="<?= $v('destination') ?>" required></div>
<div class="full"><label>Cargo</label><input name="cargo" value="<?= $v('cargo') ?>"></div><div><label>Weight (kg)</label><input type="number" step="0.01" name="weight" value="<?= $v('weight_kg') ?>"></div><div><label>ETA</label><input type="date" name="eta" value="<?= $v('eta') ?>"></div></div>
<div style="display:flex;gap:10px;margin-top:16px"><button class="btn"><?= $s ? 'Save changes' : 'Create shipment' ?></button><a class="btn ghost" href="shipments.php">Back</a></div></form>
<?php if ($s): ?><form method="post" data-confirm="Delete this shipment and its history?" style="margin-top:14px"><?= csrf_field() ?><input type="hidden" name="act" value="delete"><button class="btn danger sm">Delete shipment</button></form><?php endif; ?></div>
<?php if ($s): ?><div class="card"><h3>Update status</h3><form method="post"><?= csrf_field() ?><input type="hidden" name="act" value="event">
<div class="frm"><div><label>New status</label><select name="status"><?php foreach (SHIP_STATUSES as $x) echo '<option' . ($x === $s['status'] ? ' selected' : '') . '>' . e($x) . '</option>'; ?></select></div><div><label>Location</label><input name="location" placeholder="e.g. Port of Karachi"></div><div class="full"><label>Note for customer</label><input name="note"></div></div><button class="btn" style="margin-top:14px">Post update</button></form>
<h3 style="margin-top:26px">History</h3><ul class="tl"><?php foreach ($ev as $x): ?><li><b><?= e($x['status']) ?><?= $x['location'] ? ' &middot; ' . e($x['location']) : '' ?></b><small><?= fdate($x['created_at']) ?><?= $x['by_name'] ? ' by ' . e($x['by_name']) : '' ?></small><?= $x['note'] ? '<div class="muted">' . e($x['note']) . '</div>' : '' ?></li><?php endforeach; ?></ul></div><?php endif; ?>
</div>
<?php if ($s): ?><div class="card" style="margin-top:18px"><h3>Documents for this shipment</h3>
<?php foreach ($docs as $d): ?><div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--line)"><span><?= e($d['title']) ?> <small class="muted">(<?= e($d['category']) ?>, <?= human_size((int)$d['size']) ?>)</small></span><a class="btn ghost sm" href="<?= e(url('portal/download.php?id=' . (int)$d['id'])) ?>"><?= icon('down', 15) ?></a></div><?php endforeach; if (!$docs) echo '<p class="muted">None yet.</p>'; ?>
<form method="post" enctype="multipart/form-data" class="frm" style="margin-top:12px"><?= csrf_field() ?><input type="hidden" name="act" value="doc"><div><label>File</label><input type="file" name="file" required></div><div><label>Title</label><input name="title"></div><div><label>Category</label><select name="category"><?php foreach (DOC_CATS as $c) echo '<option>' . e($c) . '</option>'; ?></select></div><div style="align-self:end"><button class="btn">Upload for customer</button></div></form></div><?php endif; ?>
<?php ui_foot();
