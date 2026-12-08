<?php
require __DIR__ . '/../app/layout.php';
$a = require_admin(); track_page_view('Admin Users');
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    csrf_check(); $act = post('act'); $id = (int)post('id');
    if ($act === 'create') {
        $email = strtolower(post('email')); $pw = (string)($_POST['password'] ?? '');
        if (post('name') === '' || !filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($pw) < 8) flash('Name, valid email and 8+ char password required.', 'err');
        elseif (val('SELECT 1 FROM users WHERE email=?', [$email])) flash('Email already exists.', 'err');
        else { q('INSERT INTO users(name,email,phone,company,password_hash,role) VALUES(?,?,?,?,?,?)', [mb_substr(post('name'), 0, 120), $email, mb_substr(post('phone'), 0, 40), mb_substr(post('company'), 0, 160), password_hash($pw, PASSWORD_DEFAULT), post('role') === 'admin' ? 'admin' : 'user']); log_activity('admin_user_create', $email); flash('User created.'); }
    } elseif ($id && $id !== (int)$a['id']) {
        $t = row('SELECT * FROM users WHERE id=?', [$id]);
        if ($t && $act === 'toggle') { $ns = $t['status'] === 'active' ? 'suspended' : 'active'; q('UPDATE users SET status=? WHERE id=?', [$ns, $id]); log_activity('admin_user_' . $ns, $t['email']); flash("{$t['name']} is now $ns."); }
        if ($t && $act === 'role') { q('UPDATE users SET role=? WHERE id=?', [$t['role'] === 'admin' ? 'user' : 'admin', $id]); log_activity('admin_role_change', $t['email']); flash('Role changed.'); }
        if ($t && $act === 'delete') { q('DELETE FROM users WHERE id=?', [$id]); log_activity('admin_user_delete', $t['email']); flash('User deleted with all their data.'); }
    } elseif ($id === (int)$a['id']) flash('You cannot change or delete your own account here.', 'err');
    if ($act === 'reset') { $t = row('SELECT * FROM users WHERE id=?', [$id]); $np = (string)($_POST['newpass'] ?? ''); if ($t && strlen($np) >= 8) { q('UPDATE users SET password_hash=? WHERE id=?', [password_hash($np, PASSWORD_DEFAULT), $id]); log_activity('admin_pw_reset', $t['email']); flash('Password reset for ' . $t['name'] . '.'); } else flash('Password must be 8+ characters.', 'err'); }
    redirect('users.php');
}
$qs = getp('q'); $w = '1=1'; $p = [];
if ($qs !== '') { $w = '(u.name LIKE ? OR u.email LIKE ? OR u.company LIKE ?)'; $l = "%$qs%"; $p = [$l, $l, $l]; }
$list = rows("SELECT u.*, (SELECT COUNT(*) FROM shipments s WHERE s.user_id=u.id) ships, (u.last_seen > (NOW() - INTERVAL 5 MINUTE)) online FROM users u WHERE $w ORDER BY u.created_at DESC LIMIT 300", $p);
ui_head('Users', 'admin', 'users');
?>
<form class="bar" method="get"><input class="search" name="q" placeholder="Search name, email, company" value="<?= e($qs) ?>"><button class="btn ghost sm">Search</button></form>
<div class="grid g21"><div class="card"><div class="tw"><table><tr><th>User</th><th>Role</th><th>Status</th><th>Shipments</th><th>Last seen</th><th></th></tr>
<?php foreach ($list as $u): ?><tr><td><span class="<?= $u['online'] ? 'online' : 'offline' ?>"></span><a href="user.php?id=<?= (int)$u['id'] ?>" style="color:var(--acc)"><b><?= e($u['name']) ?></b></a><br><small class="muted"><?= e($u['email']) ?><?= $u['company'] ? ' &middot; ' . e($u['company']) : '' ?></small></td><td><?= e(ucfirst($u['role'])) ?></td><td><?= badge($u['status']) ?></td><td><?= (int)$u['ships'] ?></td><td><?= fdate($u['last_seen']) ?></td>
<td style="white-space:nowrap"><a class="btn ghost sm" href="user.php?id=<?= (int)$u['id'] ?>">Activity</a>
<?php if ((int)$u['id'] !== (int)$a['id']): ?><form method="post" style="display:inline"><?= csrf_field() ?><input type="hidden" name="id" value="<?= (int)$u['id'] ?>"><button class="btn ghost sm" name="act" value="toggle"><?= $u['status'] === 'active' ? 'Suspend' : 'Activate' ?></button><button class="btn ghost sm" name="act" value="role"><?= $u['role'] === 'admin' ? 'Make user' : 'Make admin' ?></button></form>
<form method="post" style="display:inline" data-confirm="Delete this user and ALL their shipments, quotes and documents?"><?= csrf_field() ?><input type="hidden" name="id" value="<?= (int)$u['id'] ?>"><button class="btn ghost sm" name="act" value="delete"><?= icon('trash', 15) ?></button></form><?php endif; ?></td></tr><?php endforeach; ?></table></div></div>
<div class="card"><h3>Add user</h3><form method="post"><?= csrf_field() ?><input type="hidden" name="act" value="create"><label>Name</label><input name="name" required><label>Email</label><input type="email" name="email" required><label>Phone</label><input name="phone"><label>Company</label><input name="company"><label>Password (8+)</label><input type="password" name="password" minlength="8" required><label>Role</label><select name="role"><option value="user">Customer</option><option value="admin">Administrator</option></select><button class="btn" style="margin-top:14px">Create user</button></form></div></div>
<?php ui_foot();
