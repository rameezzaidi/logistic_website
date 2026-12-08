<?php
// CLI installer:  php app/install.php [--demo] [--admin-email=a@b.com] [--admin-pass=Secret123]
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
require __DIR__ . '/bootstrap.php';
$o = []; foreach (array_slice($argv, 1) as $a) { if (preg_match('/^--([a-z\-]+)(?:=(.*))?$/', $a, $m)) $o[$m[1]] = $m[2] ?? true; }

// create database if missing
try {
    $pdo = new PDO(sprintf('mysql:host=%s;port=%s;charset=utf8mb4', cfg('db_host'), cfg('db_port')), cfg('db_user'), cfg('db_pass'), [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
    $pdo->exec('CREATE DATABASE IF NOT EXISTS `' . str_replace('`', '', cfg('db_name')) . '` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci');
} catch (Throwable $e) { fwrite(STDERR, "Cannot connect/create DB: " . $e->getMessage() . "\n(If your host does not allow CREATE DATABASE, create it in cPanel first.)\n"); }

db()->exec(file_get_contents(__DIR__ . '/schema.sql'));
echo "Tables ready.\n";

$email = strtolower($o['admin-email'] ?? 'admin@tig.local');
$pass = is_string($o['admin-pass'] ?? null) ? $o['admin-pass'] : bin2hex(random_bytes(5)) . 'A9';
if (!val('SELECT 1 FROM users WHERE email=?', [$email])) {
    q('INSERT INTO users(name,email,password_hash,role) VALUES(?,?,?,?)', ['TIG Administrator', $email, password_hash($pass, PASSWORD_DEFAULT), 'admin']);
    echo "ADMIN CREATED\n  email:    $email\n  password: $pass\n  (change it after first login: Admin > Users)\n";
} else { echo "Admin $email already exists (unchanged).\n"; }

if (isset($o['demo'])) {
    if ((int)val('SELECT COUNT(*) FROM shipments') > 0) { echo "Demo data skipped (shipments already exist).\n"; exit; }
    $dp = 'Demo@12345';
    $users = [['Ayesha Khan', 'ayesha@demo.tig', '+92 300 1112233', 'Khan Traders'], ['Daniel Mwangi', 'daniel@demo.tig', '+254 700 123456', 'Mwangi Exports'], ['Sara Ahmed', 'sara@demo.tig', '+92 321 9988776', 'Ahmed Textiles']];
    $ids = [];
    foreach ($users as $u) { q('INSERT INTO users(name,email,phone,company,password_hash,last_login,last_seen) VALUES(?,?,?,?,?,?,?)', [$u[0], $u[1], $u[2], $u[3], password_hash($dp, PASSWORD_DEFAULT), date('Y-m-d H:i:s', time() - rand(3600, 400000)), date('Y-m-d H:i:s', time() - rand(60, 90000))]); $ids[] = (int)db()->lastInsertId(); }
    $ships = [
        [0, 'Coffee', 'Ocean', 'Mombasa, KE', 'Karachi, PK', 'Green coffee, 18 tonnes', 18000, 'In Transit', 12],
        [0, 'Logistics', 'Air', 'Dubai, AE', 'Karachi, PK', 'Electronics spare parts', 420, 'At Customs', 2],
        [1, 'Metals', 'Ocean', 'Dar es Salaam, TZ', 'Rotterdam, NL', 'Copper cathodes', 24000, 'Booked', 28],
        [1, 'Commodities', 'Road', 'Nairobi, KE', 'Kampala, UG', 'Milled timber, 40 m3', 15000, 'Delivered', -3],
        [2, 'Logistics', 'Ocean', 'Karachi, PK', 'Jebel Ali, AE', 'Cotton fabric rolls', 9800, 'Delayed', 5],
        [2, 'Diamonds', 'Air', 'Antwerp, BE', 'Dubai, AE', 'Certified stones (insured)', 2, 'Out for Delivery', 0],
    ];
    $flow = ['Booked', 'Picked Up', 'In Transit', 'At Customs', 'Out for Delivery', 'Delivered'];
    foreach ($ships as $s) {
        q('INSERT INTO shipments(tracking_no,user_id,division,mode,origin,destination,cargo,weight_kg,status,eta,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)',
          [new_tracking_no(), $ids[$s[0]], $s[1], $s[2], $s[3], $s[4], $s[5], $s[6], $s[7], date('Y-m-d', strtotime(($s[8] >= 0 ? '+' : '') . $s[8] . ' days')), date('Y-m-d H:i:s', strtotime('-9 days'))]);
        $sid = (int)db()->lastInsertId(); $idx = array_search($s[7], $flow); if ($idx === false) $idx = 2;
        for ($i = 0; $i <= $idx; $i++) { q('INSERT INTO shipment_events(shipment_id,status,location,note,created_at) VALUES(?,?,?,?,?)', [$sid, $flow[$i], $i === 0 ? $s[3] : ($i === $idx ? 'En route' : $s[3]), 'Status updated: ' . $flow[$i], date('Y-m-d H:i:s', strtotime('-' . (8 - $i * 1.4) . ' days'))]); }
        if ($s[7] === 'Delayed') add_event($sid, 'Delayed', 'Port congestion', 'Vessel waiting for berth, new ETA being confirmed.');
    }
    $qs = [[0, 'portal', 'Ayesha Khan', 'Mombasa', 'Karachi', 'Coffee 20 tonnes', 'Quoted', 5400], [1, 'portal', 'Daniel Mwangi', 'Dar es Salaam', 'Antwerp', 'Copper 30 tonnes', 'New', null], [null, 'website', 'Bilal Raza', 'Lahore', 'Dubai', 'Furniture 2 containers', 'In Review', null], [null, 'chatbot', 'Hassan Ali', 'Karachi', 'Jeddah', 'Cold chain, 5 pallets', 'New', null]];
    foreach ($qs as $x) q('INSERT INTO quotes(ref,user_id,source,name,origin,destination,cargo,status,quote_amount,admin_reply,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)', [new_quote_ref(), $x[0] === null ? null : $ids[$x[0]], $x[1], $x[2], $x[3], $x[4], $x[5], $x[6], $x[7], $x[7] ? 'Rate includes ocean freight and origin handling. Valid 14 days.' : null, date('Y-m-d H:i:s', strtotime('-' . rand(1, 6) . ' days'))]);
    foreach ($ids as $i => $uid) foreach (['login', 'page_view', 'page_view', 'page_view'] as $k => $act) q('INSERT INTO activity_log(user_id,action,detail,url,ip,user_agent,created_at) VALUES(?,?,?,?,?,?,?)', [$uid, $act, $act === 'login' ? 'Signed in' : ['Dashboard', 'My Shipments', 'Quotes'][$k % 3], '/portal/', '203.0.113.' . (10 + $i), 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120 Safari/537.36', date('Y-m-d H:i:s', strtotime('-' . (($i + 1) * 3 + $k) . ' hours'))]);
    echo "DEMO DATA added. Demo customers (password for all: $dp):\n"; foreach ($users as $u) echo "  {$u[1]}\n";
}
echo "Done.\n";
