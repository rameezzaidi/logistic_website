<?php
require __DIR__ . '/../app/layout.php';
if (current_user()) redirect(url(current_user()['role'] === 'admin' && getp('as') === 'admin' ? 'admin/index.php' : 'portal/index.php'));
$err = '';
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    csrf_check();
    $email = post('email');
    if (too_many_attempts($email)) $err = 'Too many attempts. Please wait 15 minutes and try again.';
    elseif ($u = attempt_login($email, (string)($_POST['password'] ?? ''))) {
        login_user($u);
        $next = getp('next');
        redirect(($next && $next[0] === '/' && strpos($next, '//') !== 0) ? $next : url('portal/index.php'));
    } else $err = 'Invalid email or password, or the account is suspended.';
}
auth_open('Sign in', 'Welcome back. Access your TIG shipments and quotes.');
if ($err) echo '<div class="alert err">' . e($err) . '</div>';
?>
<form method="post" autocomplete="on"><?= csrf_field() ?>
  <label>Email</label><input type="email" name="email" required autofocus value="<?= e(post('email')) ?>">
  <label>Password</label><input type="password" name="password" required>
  <button class="btn">Sign in</button>
</form>
<p class="alt">New customer? <a href="register.php">Create an account</a></p>
<p class="alt"><a href="track.php">Track a shipment without signing in</a></p>
<?php auth_close();
