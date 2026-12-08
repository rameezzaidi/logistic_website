<?php
require __DIR__ . '/../app/layout.php';
$a = require_admin(); track_page_view('Admin Quotes');
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    csrf_check(); $x = row('SELECT * FROM quotes WHERE id=?', [(int)post('id')]);
    if ($x) {
        if (post('act') === 'delete') { q('DELETE FROM quotes WHERE id=?', [$x['id']]); flash('Quote deleted.'); redirect('quotes.php'); }
        $stt = in_array(post('status'), QUOTE_STATUSES, true) ? post('status') : $x['status'];
        $amt = post('amount') === '' ? null : (float)post('amount');
        q('UPDATE quotes SET status=?, quote_amount=?, currency=?, admin_reply=? WHERE id=?', [$stt, $amt, strtoupper(mb_substr(post('currency', 'USD'), 0, 5)) ?: 'USD', mb_substr(post('reply'), 0, 3000), $x['id']]);
        log_activity('admin_quote_update', $x['ref'] . ' -> ' . $stt); flash('Quote ' . $x['ref'] . ' updated.');
        redirect('quotes.php?id=' . $x['id']);
    }
}
$st = getp('status'); $w = '1=1'; $p = [];
if ($st !== '' && in_array($st, QUOTE_STATUSES, true)) { $w = 'status=?'; $p[] = $st; }
$list = rows("SELECT * FROM quotes WHERE $w ORDER BY FIELD(status,'New','In Review','Quoted','Accepted','Rejected'), created_at DESC LIMIT 300", $p);
$sel = getp('id') ? row('SELECT * FROM quotes WHERE id=?', [(int)getp('id')]) : null;
ui_head('Quote Requests', 'admin', 'quotes');
?>
<form class="bar" method="get"><select name="status" style="width:auto" onchange="this.form.submit()"><option value="">All statuses</option><?php foreach (QUOTE_STATUSES as $s) echo '<option' . ($s === $st ? ' selected' : '') . '>' . e($s) . '</option>'; ?></select></form>
<div class="grid <?= $sel ? 'g21' : '' ?>">
<div class="card"><div class="tw"><table><tr><th>Ref</th><th>From</th><th>Source</th><th>Route</th><th>Cargo</th><th>Status</th><th>Date</th></tr>
<?php foreach ($list as $x): ?><tr onclick="location='?id=<?= (int)$x['id'] ?>'" style="cursor:pointer"><td class="mono"><?= e($x['ref']) ?></td><td><?= e($x['name']) ?><br><small class="muted"><?= e($x['email'] ?: $x['phone']) ?></small></td><td><?= e(ucfirst($x['source'])) ?></td><td><?= e($x['origin']) ?> &rarr; <?= e($x['destination']) ?></td><td><?= e($x['cargo']) ?></td><td><?= badge($x['status']) ?></td><td><?= fdate($x['created_at'], false) ?></td></tr><?php endforeach; if (!$list) echo '<tr><td colspan="7" class="empty">No quote requests.</td></tr>'; ?></table></div></div>
<?php if ($sel): ?><div class="card"><h3><span class="mono"><?= e($sel['ref']) ?></span> <?= badge($sel['status']) ?></h3>
<dl class="dl"><dt>Name</dt><dd><?= e($sel['name']) ?></dd><dt>Email</dt><dd><?= e($sel['email'] ?: '-') ?></dd><dt>Phone</dt><dd><?= e($sel['phone'] ?: '-') ?></dd><dt>Source</dt><dd><?= e(ucfirst($sel['source'])) ?></dd><dt>Division</dt><dd><?= e($sel['division'] ?: '-') ?> / <?= e($sel['mode'] ?: '-') ?></dd><dt>Route</dt><dd><?= e($sel['origin']) ?> &rarr; <?= e($sel['destination']) ?></dd><dt>Cargo</dt><dd><?= e($sel['cargo']) ?></dd><dt>Message</dt><dd><?= nl2br(e($sel['message'] ?: '-')) ?></dd><dt>Received</dt><dd><?= fdate($sel['created_at']) ?></dd></dl>
<form method="post" style="margin-top:14px"><?= csrf_field() ?><input type="hidden" name="id" value="<?= (int)$sel['id'] ?>">
<div class="frm"><div><label>Status</label><select name="status"><?php foreach (QUOTE_STATUSES as $s) echo '<option' . ($s === $sel['status'] ? ' selected' : '') . '>' . e($s) . '</option>'; ?></select></div><div><label>Currency</label><input name="currency" value="<?= e($sel['currency']) ?>"></div><div class="full"><label>Quoted amount</label><input type="number" step="0.01" name="amount" value="<?= e($sel['quote_amount']) ?>"></div><div class="full"><label>Reply / terms (visible to customer)</label><textarea name="reply"><?= e($sel['admin_reply']) ?></textarea></div></div>
<div style="display:flex;gap:10px;margin-top:14px"><button class="btn">Save</button><button class="btn danger" name="act" value="delete" formnovalidate onclick="return confirm('Delete this quote?')">Delete</button></div></form></div><?php endif; ?>
</div>
<?php ui_foot();
