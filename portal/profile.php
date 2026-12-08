<?php
require __DIR__ . '/../app/layout.php';
$u = require_login(); track_page_view('My Profile');
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    csrf_check();
    if (post('act') === 'profile') {
        if (post('name') === '') flash('Name is required.', 'err');
        else { q('UPDATE users SET name=?, phone=?, company=? WHERE id=?', [mb_substr(post('name'), 0, 120), mb_substr(post('phone'), 0, 40), mb_substr(post('company'), 0, 160), $u['id']]); log_activity('profile_update', 'Profile updated'); flash('Profile updated.'); }
    } else {
        $full = row('SELECT password_hash FROM users WHERE id=?', [$u['id']]);
        if (!password_verify((string)($_POST['old'] ?? ''), $full['password_hash'])) flash('Current password is incorrect.', 'err');
        elseif (strlen((string)$_POST['new']) < 8) flash('New password must be at least 8 characters.', 'err');
        elseif ($_POST['new'] !== ($_POST['new2'] ?? '')) flash('New passwords do not match.', 'err');
        else { q('UPDATE users SET password_hash=? WHERE id=?', [password_hash((string)$_POST['new'], PASSWORD_DEFAULT), $u['id']]); log_activity('password_change', 'Password changed'); flash('Password changed.'); }
    }
    redirect('profile.php');
}
ui_head('My Profile', 'user', 'profile');
?>
<div class="grid g2">
<div class="card"><h3>Account details</h3><form method="post"><?= csrf_field() ?><input type="hidden" name="act" value="profile">
<label>Name</label><input name="name" value="<?= e($u['name']) ?>" required><label>Email (cannot be changed)</label><input value="<?= e($u['email']) ?>" disabled>
<label>Phone</label><input name="phone" value="<?= e($u['phone']) ?>"><label>Company</label><input name="company" value="<?= e($u['company']) ?>"><button class="btn" style="margin-top:16px">Save changes</button></form></div>
<div class="card"><h3>Change password</h3><form method="post"><?= csrf_field() ?><input type="hidden" name="act" value="pw">
<label>Current password</label><input type="password" name="old" required><label>New password</label><input type="password" name="new" minlength="8" required><label>Confirm new password</label><input type="password" name="new2" minlength="8" required><button class="btn" style="margin-top:16px">Update password</button></form>
<p class="muted" style="margin-top:14px">Last sign-in: <?= fdate($u['last_login']) ?></p></div></div>
<?php ui_foot();
