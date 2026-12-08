<?php
require __DIR__ . '/../app/layout.php';
$a = require_admin(); track_page_view('Admin Activity');
$uid = (int)getp('user'); $act = getp('action'); $w = '1=1'; $p = [];
if ($uid) { $w .= ' AND l.user_id=?'; $p[] = $uid; }
if ($act !== '') { $w .= ' AND l.action=?'; $p[] = $act; }
$pg = paginate((int)val("SELECT COUNT(*) FROM activity_log l WHERE $w", $p), 40, (int)getp('page', '1'));
$log = rows("SELECT l.*, u.name, u.email FROM activity_log l LEFT JOIN users u ON u.id=l.user_id WHERE $w ORDER BY l.id DESC LIMIT {$pg['per']} OFFSET {$pg['offset']}", $p);
$online = rows("SELECT id,name,email,last_seen FROM users WHERE last_seen > (NOW() - INTERVAL 5 MINUTE) ORDER BY last_seen DESC");
$actions = array_column(rows('SELECT DISTINCT action FROM activity_log ORDER BY action'), 'action');
$users = rows('SELECT id,name FROM users ORDER BY name');
ui_head('User Activity', 'admin', 'activity');
?>
<div class="card" style="margin-bottom:18px"><h3><span class="online"></span>Online now (active in the last 5 minutes)</h3><?php foreach ($online as $o): ?><a class="bdg good" style="margin:0 8px 8px 0;display:inline-block" href="user.php?id=<?= (int)$o['id'] ?>"><?= e($o['name']) ?> &middot; <?= fdate($o['last_seen']) ?></a><?php endforeach; if (!$online) echo '<span class="muted">Nobody online right now.</span>'; ?></div>
<form class="bar" method="get"><select name="user" style="width:auto" onchange="this.form.submit()"><option value="0">All users</option><?php foreach ($users as $u) echo '<option value="' . (int)$u['id'] . '"' . ((int)$u['id'] === $uid ? ' selected' : '') . '>' . e($u['name']) . '</option>'; ?></select>
<select name="action" style="width:auto" onchange="this.form.submit()"><option value="">All actions</option><?php foreach ($actions as $x) echo '<option' . ($x === $act ? ' selected' : '') . '>' . e($x) . '</option>'; ?></select><span class="sp"></span><span class="muted"><?= (int)$pg['total'] ?> events</span></form>
<div class="card"><div class="tw"><table><tr><th>When</th><th>User</th><th>Action</th><th>Detail</th><th>IP</th><th>Device</th></tr>
<?php foreach ($log as $r): ?><tr><td><?= fdate($r['created_at']) ?></td><td><?php if ($r['user_id']) echo '<a style="color:var(--acc)" href="user.php?id=' . (int)$r['user_id'] . '">' . e($r['name']) . '</a>'; else echo 'Guest'; ?></td><td><span class="bdg <?= in_array($r['action'], ['login_failed'], true) ? 'bad' : ($r['action'] === 'login' ? 'good' : 'neutral') ?>"><?= e($r['action']) ?></span></td><td><?= e($r['detail']) ?></td><td class="mono"><?= e($r['ip']) ?></td><td><small><?= e(ua_label($r['user_agent'])) ?></small></td></tr><?php endforeach; if (!$log) echo '<tr><td colspan="6" class="empty">No activity.</td></tr>'; ?></table></div>
<div class="pager"><?php for ($i = 1; $i <= min($pg['pages'], 25); $i++) echo $i === $pg['page'] ? "<span class='cur'>$i</span>" : '<a href="?' . e(http_build_query(['user' => $uid, 'action' => $act, 'page' => $i])) . "\">$i</a>"; ?></div></div>
<?php ui_foot();
