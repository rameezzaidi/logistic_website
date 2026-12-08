<?php
// Public endpoint used by the website contact/quote form and the chatbot lead capture.
require __DIR__ . '/../app/bootstrap.php';
if ($_SERVER['REQUEST_METHOD'] !== 'POST') json_out(['ok' => false, 'error' => 'POST only'], 405);
$in = json_decode((string)file_get_contents('php://input'), true);
if (!is_array($in)) $in = $_POST;
$g = fn($k, $n = 255) => mb_substr(trim((string)($in[$k] ?? '')), 0, $n);
if (!empty($in['website'])) json_out(['ok' => true]); // honeypot
$name = $g('name', 120); $email = $g('email', 160); $phone = $g('phone', 40);
if ($name === '' || ($email === '' && $phone === '')) json_out(['ok' => false, 'error' => 'Name and email or phone required'], 422);
if ($email !== '' && !filter_var($email, FILTER_VALIDATE_EMAIL)) json_out(['ok' => false, 'error' => 'Invalid email'], 422);
// simple flood control: max 5 per IP per hour
$rl = $_SESSION['rl'] ?? []; $rl = array_filter($rl, fn($t) => $t > time() - 3600);
if (count($rl) >= 5) json_out(['ok' => false, 'error' => 'Too many requests, try later'], 429);
$rl[] = time(); $_SESSION['rl'] = $rl;
$src = in_array($g('source', 12), ['website', 'chatbot'], true) ? $g('source', 12) : 'website';
$ref = new_quote_ref();
q('INSERT INTO quotes(ref,source,name,email,phone,division,mode,origin,destination,cargo,message) VALUES(?,?,?,?,?,?,?,?,?,?,?)',
  [$ref, $src, $name, $email ?: null, $phone ?: null, in_array($g('division', 30), DIVISIONS, true) ? $g('division', 30) : null, $g('mode', 20) ?: null, $g('origin', 120) ?: null, $g('destination', 120) ?: null, $g('cargo') ?: $g('need') ?: null, $g('message', 3000) ?: null]);
log_activity('public_quote_' . $src, $ref, null);
json_out(['ok' => true, 'ref' => $ref]);
