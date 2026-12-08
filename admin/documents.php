<?php
require __DIR__ . '/../app/layout.php';
$a = require_admin(); track_page_view('Admin Documents');
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    csrf_check();
    if (post('act') === 'delete') { $d = row('SELECT * FROM documents WHERE id=?', [(int)post('id')]); if ($d) { @unlink(cfg('upload_dir') . '/' . $d['stored_name']); q('DELETE FROM documents WHERE id=?', [$d['id']]); log_activity('admin_doc_delete', $d['original_name']); flash('Document deleted.'); } }
    elseif (!empty($_FILES['file']['name'])) { $uid = (int)post('user_id'); if (!val('SELECT 1 FROM users WHERE id=?', [$uid])) flash('Select a customer.', 'err'); else { $err = save_upload($_FILES['file'], $uid, null, post('title'), in_array(post('category'), DOC_CATS, true) ? post('category') : 'Other', (int)$a['id']); flash($err ?: 'Uploaded for customer.', $err ? 'err' : 'ok'); } }
    redirect('documents.php');
}
$pg = paginate((int)val('SELECT COUNT(*) FROM documents'), 25, (int)getp('page', '1'));
$docs = rows("SELECT d.*, u.name uname, s.tracking_no FROM documents d JOIN users u ON u.id=d.user_id LEFT JOIN shipments s ON s.id=d.shipment_id ORDER BY d.created_at DESC LIMIT {$pg['per']} OFFSET {$pg['offset']}");
$users = rows("SELECT id,name,company FROM users WHERE role='user' ORDER BY name");
ui_head('Documents', 'admin', 'documents');
?>
<div class="grid g21"><div class="card"><div class="tw"><table><tr><th>Document</th><th>Customer</th><th>Shipment</th><th>Size</th><th>Date</th><th></th></tr>
<?php foreach ($docs as $d): ?><tr><td><?= e($d['title']) ?><br><small class="muted"><?= e($d['category']) ?> &middot; <?= e($d['original_name']) ?></small></td><td><?= e($d['uname']) ?></td><td class="mono"><?= e($d['tracking_no'] ?: '-') ?></td><td><?= human_size((int)$d['size']) ?></td><td><?= fdate($d['created_at'], false) ?></td><td style="white-space:nowrap"><a class="btn ghost sm" href="<?= e(url('portal/download.php?id=' . (int)$d['id'])) ?>"><?= icon('down', 15) ?></a><form method="post" style="display:inline" data-confirm="Delete document?"><?= csrf_field() ?><input type="hidden" name="act" value="delete"><input type="hidden" name="id" value="<?= (int)$d['id'] ?>"><button class="btn ghost sm"><?= icon('trash', 15) ?></button></form></td></tr><?php endforeach; if (!$docs) echo '<tr><td colspan="6" class="empty">No documents.</td></tr>'; ?></table></div>
<div class="pager"><?php for ($i = 1; $i <= $pg['pages']; $i++) echo $i === $pg['page'] ? "<span class='cur'>$i</span>" : "<a href='?page=$i'>$i</a>"; ?></div></div>
<div class="card"><h3>Upload for a customer</h3><form method="post" enctype="multipart/form-data"><?= csrf_field() ?><label>Customer</label><select name="user_id" required><option value="">Select...</option><?php foreach ($users as $u) echo '<option value="' . (int)$u['id'] . '">' . e($u['name'] . ($u['company'] ? ' - ' . $u['company'] : '')) . '</option>'; ?></select><label>File</label><input type="file" name="file" required><label>Title</label><input name="title"><label>Category</label><select name="category"><?php foreach (DOC_CATS as $c) echo '<option>' . e($c) . '</option>'; ?></select><button class="btn" style="margin-top:14px">Upload</button></form></div></div>
<?php ui_foot();
