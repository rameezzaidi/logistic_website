<?php
require __DIR__ . '/../app/layout.php';
if (current_user()) redirect(url('portal/index.php'));
$err = '';
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    csrf_check();
    $name = post('name'); $email = strtolower(post('email')); $pass = (string)($_POST['password'] ?? '');
    if ($name === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) $err = 'Please enter your name and a valid email.';
    elseif (strlen($pass) < 8) $err = 'Password must be at least 8 characters.';
    elseif ($pass !== ($_POST['password2'] ?? '')) $err = 'Passwords do not match.';
    elseif (val('SELECT 1 FROM users WHERE email=?', [$email])) $err = 'An account with this email already exists.';
    else {
        q('INSERT INTO users(name,email,phone,company,password_hash) VALUES(?,?,?,?,?)', [mb_substr($name, 0, 120), $email, mb_substr(post('phone'), 0, 40), mb_substr(post('company'), 0, 160), password_hash($pass, PASSWORD_DEFAULT)]);
        $u = row('SELECT * FROM users WHERE email=?', [$email]);
        login_user($u); log_activity('register', 'New account', (int)$u['id']);
        flash('Welcome to TIG! Your account is ready.');
        redirect(url('portal/index.php'));
    }
}
auth_open('Create account', 'Register to track shipments and request quotes.');
if ($err) echo '<div class="alert err">' . e($err) . '</div>';
?>
<form method="post"><?= csrf_field() ?>
  <label>Full name</label><input name="name" required value="<?= e(post('name')) ?>">
  <label>Email</label><input type="email" name="email" required value="<?= e(post('email')) ?>">
  <div class="frm"><div><label>Phone</label><input name="phone" value="<?= e(post('phone')) ?>"></div><div><label>Company</label><input name="company" value="<?= e(post('company')) ?>"></div>
  <div><label>Password</label><input type="password" name="password" minlength="8" required></div><div><label>Confirm</label><input type="password" name="password2" minlength="8" required></div></div>
  <button class="btn">Create account</button>
</form>
<p class="alt">Already registered? <a href="login.php">Sign in</a></p>
<?php auth_close();
