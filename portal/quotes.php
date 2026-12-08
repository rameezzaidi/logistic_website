<?php
require __DIR__ . '/../app/layout.php';
$u = require_login(); track_page_view('Quotes');
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    csrf_check();
    $act = post('act');
    if ($act === 'new') {
        if (post('origin') === '' || post('destination') === '' || post('cargo') === '') flash('Please fill origin, destination and cargo.', 'err');
        else {
            $ref = new_quote_ref();
            q('INSERT INTO quotes(ref,user_id,source,name,email,phone,division,mode,origin,destination,cargo,message) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',
              [$ref, $u['id'], 'portal', $u['name'], $u['email'], $u['phone'], in_array(post('division'), DIVISIONS, true) ? post('division') : null, in_array(post('mode'), MODES, true) ? post('mode') : null, mb_substr(post('origin'), 0, 120), mb_substr(post('destination'), 0, 120), mb_substr(post('cargo'), 0, 255), mb_substr(post('message'), 0, 3000)]);
            log_activity('quote_request', $ref); flash("Quote request $ref sent. Our team will reply shortly.");
        }
    } elseif (in_array($act, ['accept', 'reject'], true)) {
        $x = row('SELECT * FROM quotes WHERE id=? AND user_id=? AND status=?', [(int)post('id'), $u['id'], 'Quoted']);
        if ($x) { q('UPDATE quotes SET status=? WHERE id=?', [$act === 'accept' ? 'Accepted' : 'Rejected', $x['id']]); log_activity('quote_' . $act, $x['ref']); flash('Quote ' . $x['ref'] . ($act === 'accept' ? ' accepted. We will confirm your booking.' : ' declined.')); }
    }
    redirect('quotes.php');
}
$list = rows('SELECT * FROM quotes WHERE user_id=? ORDER BY created_at DESC', [$u['id']]);
ui_head('Quotes', 'user', 'quotes');
?>
<div class="grid g21">
<div class="card"><h3>My quote requests</h3><div class="tw"><table><tr><th>Ref</th><th>Route</th><th>Cargo</th><th>Status</th><th>Quote</th><th></th></tr>
<?php foreach ($list as $x): ?><tr><td class="mono"><?= e($x['ref']) ?><br><small class="muted"><?= fdate($x['created_at'], false) ?></small></td><td><?= e($x['origin']) ?> &rarr; <?= e($x['destination']) ?></td><td><?= e($x['cargo']) ?></td><td><?= badge($x['status']) ?></td>
<td><?= $x['quote_amount'] !== null ? '<b>' . e($x['currency']) . ' ' . number_format((float)$x['quote_amount'], 2) . '</b>' : '-' ?><?= $x['admin_reply'] ? '<br><small class="muted">' . e($x['admin_reply']) . '</small>' : '' ?></td>
<td><?php if ($x['status'] === 'Quoted'): ?><form method="post" style="display:flex;gap:6px"><?= csrf_field() ?><input type="hidden" name="id" value="<?= (int)$x['id'] ?>"><button class="btn sm" name="act" value="accept">Accept</button><button class="btn ghost sm" name="act" value="reject">Decline</button></form><?php endif; ?></td></tr><?php endforeach; if (!$list) echo '<tr><td colspan="6" class="empty">No quote requests yet.</td></tr>'; ?></table></div></div>
<div class="card" id="new"><h3>Request a new quote</h3>
<form method="post"><?= csrf_field() ?><input type="hidden" name="act" value="new">
<div class="frm"><div><label>Division</label><select name="division"><option value="">Any</option><?php foreach (DIVISIONS as $d) echo '<option>' . e($d) . '</option>'; ?></select></div><div><label>Mode</label><select name="mode"><option value="">Any</option><?php foreach (MODES as $d) echo '<option>' . e($d) . '</option>'; ?></select></div>
<div><label>Origin</label><input name="origin" required></div><div><label>Destination</label><input name="destination" required></div>
<div class="full"><label>Cargo (type, quantity)</label><input name="cargo" required></div><div class="full"><label>Notes</label><textarea name="message"></textarea></div></div>
<button class="btn" style="margin-top:16px">Send request</button></form></div>
</div>
<?php ui_foot();
