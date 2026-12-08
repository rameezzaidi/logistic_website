<?php
declare(strict_types=1);
if (defined('TIG_BOOT')) return;
define('TIG_BOOT', 1);
define('APP_DIR', __DIR__);
define('ROOT_DIR', dirname(__DIR__));

$GLOBALS['cfg'] = require APP_DIR . '/config.php';
if (is_file(APP_DIR . '/config.local.php')) {
    $GLOBALS['cfg'] = array_merge($GLOBALS['cfg'], require APP_DIR . '/config.local.php');
}
function cfg(string $k, $d = null) { return $GLOBALS['cfg'][$k] ?? $d; }
date_default_timezone_set(cfg('timezone', 'UTC'));
ini_set('display_errors', cfg('debug') ? '1' : '0');
error_reporting(E_ALL);

if (PHP_SAPI !== 'cli') {
    session_name('tigsess');
    session_set_cookie_params([
        'lifetime' => 0, 'path' => '/', 'httponly' => true, 'samesite' => 'Lax',
        'secure' => !empty($_SERVER['HTTPS']),
    ]);
    session_start();
    header('X-Frame-Options: SAMEORIGIN');
    header('X-Content-Type-Options: nosniff');
    header('Referrer-Policy: strict-origin-when-cross-origin');
}

/* ---------- helpers ---------- */
function e($s): string { return htmlspecialchars((string)$s, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); }

function db(): PDO {
    static $pdo = null;
    if ($pdo) return $pdo;
    $dsn = sprintf('mysql:host=%s;port=%s;dbname=%s;charset=utf8mb4', cfg('db_host'), cfg('db_port'), cfg('db_name'));
    try {
        $pdo = new PDO($dsn, cfg('db_user'), cfg('db_pass'), [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
        ]);
        $pdo->exec("SET time_zone = '" . date('P') . "'");
    } catch (PDOException $ex) {
        http_response_code(500);
        if (PHP_SAPI === 'cli') { fwrite(STDERR, "DB error: " . $ex->getMessage() . "\n"); exit(1); }
        exit('<h2 style="font-family:sans-serif">Database connection failed.</h2><p style="font-family:sans-serif">Check <code>app/config.local.php</code> and run <code>php app/install.php</code>.</p>');
    }
    return $pdo;
}
function q(string $sql, array $p = []): PDOStatement { $s = db()->prepare($sql); $s->execute($p); return $s; }
function row(string $sql, array $p = []) { return q($sql, $p)->fetch() ?: null; }
function rows(string $sql, array $p = []): array { return q($sql, $p)->fetchAll(); }
function val(string $sql, array $p = []) { $r = q($sql, $p)->fetch(PDO::FETCH_NUM); return $r ? $r[0] : null; }

function base_url(): string {
    $dir = rtrim(str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'] ?? '/')), '/');
    return preg_replace('#/(portal|admin|api)$#', '', $dir);
}
function url(string $path = ''): string { return base_url() . '/' . ltrim($path, '/'); }
function redirect(string $to): never { header('Location: ' . $to); exit; }
function client_ip(): string { return substr($_SERVER['REMOTE_ADDR'] ?? '', 0, 45); }
function post(string $k, string $d = ''): string { return trim((string)($_POST[$k] ?? $d)); }
function getp(string $k, string $d = ''): string { return trim((string)($_GET[$k] ?? $d)); }
function now(): string { return date('Y-m-d H:i:s'); }
function fdate($d, bool $time = true): string { if (!$d) return '-'; $t = strtotime((string)$d); return $t ? date($time ? 'd M Y, H:i' : 'd M Y', $t) : '-'; }

/* ---------- CSRF + flash ---------- */
function csrf(): string {
    if (empty($_SESSION['csrf'])) $_SESSION['csrf'] = bin2hex(random_bytes(24));
    return $_SESSION['csrf'];
}
function csrf_field(): string { return '<input type="hidden" name="_csrf" value="' . e(csrf()) . '">'; }
function csrf_check(): void {
    $t = $_POST['_csrf'] ?? ($_SERVER['HTTP_X_CSRF_TOKEN'] ?? '');
    if (!is_string($t) || !hash_equals($_SESSION['csrf'] ?? '', $t)) {
        http_response_code(419); exit('Session expired. Please go back, refresh the page and try again.');
    }
}
function flash(string $msg, string $type = 'ok'): void { $_SESSION['flash'][] = [$type, $msg]; }
function flashes(): array { $f = $_SESSION['flash'] ?? []; unset($_SESSION['flash']); return $f; }

/* ---------- auth ---------- */
function current_user(): ?array {
    static $u = false;
    if ($u !== false) return $u;
    $u = null;
    if (!empty($_SESSION['uid'])) {
        $r = row('SELECT id,name,email,phone,company,role,status,last_login FROM users WHERE id=?', [$_SESSION['uid']]);
        if ($r && $r['status'] === 'active') {
            $u = $r;
            if (empty($_SESSION['seen']) || $_SESSION['seen'] < time() - 60) {
                q('UPDATE users SET last_seen=? WHERE id=?', [now(), $r['id']]);
                $_SESSION['seen'] = time();
            }
        } else { unset($_SESSION['uid']); }
    }
    return $u;
}
function require_login(): array {
    $u = current_user();
    if (!$u) redirect(url('portal/login.php?next=' . urlencode($_SERVER['REQUEST_URI'] ?? '')));
    if ($u['role'] === 'admin' && strpos($_SERVER['SCRIPT_NAME'], '/portal/') !== false) {
        // admins may view the user portal pages as themselves; no redirect needed
    }
    return $u;
}
function require_admin(): array {
    $u = current_user();
    if (!$u) redirect(url('admin/login.php'));
    if ($u['role'] !== 'admin') { http_response_code(403); exit('Access denied: admin only.'); }
    return $u;
}
function login_user(array $u): void {
    session_regenerate_id(true);
    $_SESSION['uid'] = (int)$u['id'];
    unset($_SESSION['csrf']);
    q('UPDATE users SET last_login=?, last_seen=? WHERE id=?', [now(), now(), $u['id']]);
    log_activity('login', 'Signed in', (int)$u['id']);
}
function logout_user(): void {
    if (!empty($_SESSION['uid'])) log_activity('logout', 'Signed out', (int)$_SESSION['uid']);
    $_SESSION = [];
    if (ini_get('session.use_cookies')) {
        $p = session_get_cookie_params();
        setcookie(session_name(), '', time() - 42000, $p['path'], $p['domain'] ?? '', $p['secure'], $p['httponly']);
    }
    session_destroy();
}
function too_many_attempts(string $email): bool {
    return (int)val('SELECT COUNT(*) FROM login_attempts WHERE ip=? AND created_at > (NOW() - INTERVAL 15 MINUTE)', [client_ip()]) >= 8
        || (int)val('SELECT COUNT(*) FROM login_attempts WHERE email=? AND created_at > (NOW() - INTERVAL 15 MINUTE)', [strtolower($email)]) >= 6;
}
function attempt_login(string $email, string $pass, ?string $needRole = null): ?array {
    $email = strtolower(trim($email));
    if (too_many_attempts($email)) return null;
    $u = row('SELECT * FROM users WHERE email=?', [$email]);
    $ok = $u && password_verify($pass, $u['password_hash']) && $u['status'] === 'active' && (!$needRole || $u['role'] === $needRole);
    if (!$ok) {
        q('INSERT INTO login_attempts(ip,email) VALUES(?,?)', [client_ip(), $email]);
        log_activity('login_failed', substr($email, 0, 160), $u ? (int)$u['id'] : null);
        return null;
    }
    q('DELETE FROM login_attempts WHERE email=?', [$email]);
    return $u;
}

/* ---------- activity tracking ---------- */
function log_activity(string $action, string $detail = '', ?int $uid = null, ?string $url = null): void {
    try {
        if ($uid === null) $uid = $_SESSION['uid'] ?? null;
        q('INSERT INTO activity_log(user_id,action,detail,url,ip,user_agent,created_at) VALUES(?,?,?,?,?,?,?)', [
            $uid, substr($action, 0, 40), substr($detail, 0, 500),
            substr($url ?? ($_SERVER['REQUEST_URI'] ?? ''), 0, 255), client_ip(),
            substr($_SERVER['HTTP_USER_AGENT'] ?? '', 0, 255), now(),
        ]);
    } catch (Throwable $e) { /* never break a page because of logging */ }
}
function track_page_view(string $label): void {
    // one entry per page per 30s to avoid noise on refresh
    $k = 'pv_' . md5($label);
    if (!empty($_SESSION[$k]) && $_SESSION[$k] > time() - 30) return;
    $_SESSION[$k] = time();
    log_activity('page_view', $label);
}
function ua_label(?string $ua): string {
    $ua = (string)$ua; if ($ua === '') return '-';
    $b = 'Browser'; foreach (['Edg' => 'Edge', 'OPR' => 'Opera', 'Chrome' => 'Chrome', 'Firefox' => 'Firefox', 'Safari' => 'Safari'] as $k => $v) if (stripos($ua, $k) !== false) { $b = $v; break; }
    $o = 'Other'; foreach (['Windows' => 'Windows', 'Android' => 'Android', 'iPhone' => 'iOS', 'iPad' => 'iOS', 'Mac OS' => 'macOS', 'Linux' => 'Linux'] as $k => $v) if (stripos($ua, $k) !== false) { $o = $v; break; }
    $d = (stripos($ua, 'Mobile') !== false || stripos($ua, 'Android') !== false) ? 'Mobile' : 'Desktop';
    return "$b / $o / $d";
}

/* ---------- domain constants ---------- */
const SHIP_STATUSES = ['Booked', 'Picked Up', 'In Transit', 'At Customs', 'Out for Delivery', 'Delivered', 'Delayed', 'On Hold'];
const QUOTE_STATUSES = ['New', 'In Review', 'Quoted', 'Accepted', 'Rejected'];
const DIVISIONS = ['Metals', 'Coffee', 'Commodities', 'Diamonds', 'Logistics'];
const MODES = ['Ocean', 'Air', 'Road', 'Rail'];
const DOC_CATS = ['Invoice', 'Packing List', 'Bill of Lading', 'Customs Declaration', 'Certificate', 'Licence', 'Other'];
function badge(string $s): string {
    $m = ['Delivered' => 'good', 'Accepted' => 'good', 'active' => 'good', 'Quoted' => 'info', 'In Transit' => 'info', 'Out for Delivery' => 'info', 'Picked Up' => 'info',
          'At Customs' => 'warn', 'In Review' => 'warn', 'Booked' => 'neutral', 'New' => 'warn', 'Delayed' => 'bad', 'On Hold' => 'bad', 'Rejected' => 'bad', 'suspended' => 'bad'];
    return '<span class="bdg ' . ($m[$s] ?? 'neutral') . '">' . e($s) . '</span>';
}
function new_tracking_no(): string {
    do { $n = 'TIG' . date('y') . str_pad((string)random_int(0, 999999), 6, '0', STR_PAD_LEFT); }
    while (val('SELECT 1 FROM shipments WHERE tracking_no=?', [$n]));
    return $n;
}
function new_quote_ref(): string {
    do { $n = 'Q' . date('ym') . '-' . strtoupper(substr(bin2hex(random_bytes(3)), 0, 5)); }
    while (val('SELECT 1 FROM quotes WHERE ref=?', [$n]));
    return $n;
}
function add_event(int $shipId, string $status, string $loc = '', string $note = '', ?int $by = null): void {
    q('INSERT INTO shipment_events(shipment_id,status,location,note,created_by,created_at) VALUES(?,?,?,?,?,?)',
      [$shipId, $status, substr($loc, 0, 160), substr($note, 0, 500), $by, now()]);
    q('UPDATE shipments SET status=? WHERE id=?', [$status, $shipId]);
}
function human_size(int $b): string { return $b > 1048576 ? round($b / 1048576, 1) . ' MB' : max(1, (int)round($b / 1024)) . ' KB'; }

/* ---------- file upload ---------- */
function save_upload(array $f, int $userId, ?int $shipmentId, string $title, string $cat, ?int $by): ?string {
    if (($f['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) return 'Upload failed (code ' . ($f['error'] ?? '?') . ').';
    if ($f['size'] > cfg('max_upload')) return 'File too large (max ' . human_size(cfg('max_upload')) . ').';
    $ext = strtolower(pathinfo($f['name'], PATHINFO_EXTENSION));
    if (!in_array($ext, cfg('allowed_ext'), true)) return 'File type not allowed: .' . $ext;
    $dir = cfg('upload_dir');
    if (!is_dir($dir)) @mkdir($dir, 0775, true);
    $stored = bin2hex(random_bytes(16)) . '.' . $ext;
    if (!move_uploaded_file($f['tmp_name'], $dir . '/' . $stored)) return 'Could not save file on server.';
    $fi = function_exists('finfo_open') ? finfo_open(FILEINFO_MIME_TYPE) : null;
    $mime = $fi ? (finfo_file($fi, $dir . '/' . $stored) ?: 'application/octet-stream') : 'application/octet-stream';
    $orig = preg_replace('/[^A-Za-z0-9._ \-]/', '_', basename($f['name']));
    q('INSERT INTO documents(user_id,shipment_id,title,category,original_name,stored_name,mime,size,uploaded_by,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)',
      [$userId, $shipmentId, substr($title !== '' ? $title : $orig, 0, 160), $cat, $orig, $stored, $mime, (int)$f['size'], $by, now()]);
    log_activity('upload', $orig, $by);
    return null;
}
function paginate(int $total, int $per, int $page): array {
    $pages = max(1, (int)ceil($total / $per)); $page = min(max(1, $page), $pages);
    return ['page' => $page, 'pages' => $pages, 'offset' => ($page - 1) * $per, 'per' => $per, 'total' => $total];
}
function json_out($data, int $code = 200): never {
    http_response_code($code); header('Content-Type: application/json; charset=utf-8'); echo json_encode($data); exit;
}
