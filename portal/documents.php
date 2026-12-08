<?php
require __DIR__ . '/../app/layout.php';
$u = require_login(); track_page_view('Documents');
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    csrf_check();
    if (post('act') === 'delete') {
        $d = row('SELECT * FROM documents WHERE id=? AND user_id=? AND uploaded_by=?', [(int)post('id'), $u['id'], $u['id']]);
        if ($d) { @unlink(cfg('upload_dir') . '/' . $d['stored_name']); q('DELETE FROM documents WHERE id=?', [$d['id']]); log_activity('doc_delete', $d['original_name']); flash('Document deleted.'); }
    } elseif (!empty($_FILES['file']['name'])) {
        $sid = (int)post('shipment_id'); if ($sid && !val('SELECT 1 FROM shipments WHERE id=? AND user_id=?', [$sid, $u['id']])) $sid = 0;
        $err = save_upload($_FILES['file'], (int)$u['id'], $sid ?: null, post('title'), in_array(post('category'), DOC_CATS, true) ? post('category') : 'Other', (int)$u['id']);
        flash($err ?: 'Document uploaded.', $err ? 'err' : 'ok');
    }
    redirect('documents.php');
}
$docs = rows('SELECT d.*, s.tracking_no FROM documents d LEFT JOIN shipments s ON s.id=d.shipment_id WHERE d.user_id=? ORDER BY d.created_at DESC', [$u['id']]);
$ships = rows('SELECT id,tracking_no FROM shipments WHERE user_id=? ORDER BY id DESC', [$u['id']]);
ui_head('Documents', 'user', 'documents');
?>
<div class="grid g21">
<div class="card"><h3>My documents</h3><div class="tw"><table><tr><th>Title</th><th>Category</th><th>Shipment</th><th>Size</th><th>Date</th><th></th></tr>
<?php foreach ($docs as $d): ?><tr><td><?= e($d['title']) ?><br><small class="muted"><?= e($d['original_name']) ?></small></td><td><?= e($d['category']) ?></td><td class="mono"><?= e($d['tracking_no'] ?: '-') ?></td><td><?= human_size((int)$d['size']) ?></td><td><?= fdate($d['created_at'], false) ?></td>
<td style="white-space:nowrap"><a class="btn ghost sm" href="download.php?id=<?= (int)$d['id'] ?>"><?= icon('down', 15) ?></a>
<?php if ((int)$d['uploaded_by'] === (int)$u['id']): ?><form method="post" style="display:inline" data-confirm="Delete this document?"><?= csrf_field() ?><input type="hidden" name="act" value="delete"><input type="hidden" name="id" value="<?= (int)$d['id'] ?>"><button class="btn ghost sm"><?= icon('trash', 15) ?></button></form><?php endif; ?></td></tr><?php endforeach; if (!$docs) echo '<tr><td colspan="6" class="empty">No documents yet.</td></tr>'; ?></table></div></div>
<div class="card"><h3>Upload a document</h3><form method="post" enctype="multipart/form-data"><?= csrf_field() ?>
<label>File (PDF, images, Office, max 10 MB)</label><input type="file" name="file" required><label>Title</label><input name="title" placeholder="e.g. Commercial invoice 1042">
<label>Category</label><select name="category"><?php foreach (DOC_CATS as $c) echo '<option>' . e($c) . '</option>'; ?></select>
<label>Attach to shipment (optional)</label><select name="shipment_id"><option value="0">None</option><?php foreach ($ships as $s) echo '<option value="' . (int)$s['id'] . '">' . e($s['tracking_no']) . '</option>'; ?></select>
<button class="btn" style="margin-top:16px">Upload</button></form></div></div>
<?php ui_foot();
