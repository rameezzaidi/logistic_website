<?php
require __DIR__ . '/../app/layout.php';
$cu = current_user(); if ($cu && $cu['role'] === 'admin') redirect(url('admin/index.php'));
$err = '';
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    csrf_check();
    if (too_many_attempts(post('email'))) $err = 'Too many attempts. Wait 15 minutes.';
    elseif ($u = attempt_login(post('email'), (string)($_POST['password'] ?? ''), 'admin')) { login_user($u); redirect(url('admin/index.php')); }
    else $err = 'Invalid admin credentials.';
}
auth_open('Admin sign in', 'Authorised TIG staff only. Activity is logged.', 'admin');
if ($err) echo '<div class="alert err">' . e($err) . '</div>';
?>
<form method="post"><?= csrf_field() ?><label>Admin email</label><input type="email" name="email" required autofocus><label>Password</label><input type="password" name="password" required><button class="btn">Sign in to admin</button></form>
<p class="alt"><a href="<?= e(url('portal/login.php')) ?>">Customer sign in</a></p>
<?php auth_close();
