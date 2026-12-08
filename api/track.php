<?php
require __DIR__ . '/../app/bootstrap.php';
$no = strtoupper(preg_replace('/[^A-Za-z0-9]/', '', (string)($_GET['no'] ?? '')));
$s = $no ? row('SELECT id,tracking_no,status,origin,destination,mode,eta FROM shipments WHERE tracking_no=?', [$no]) : null;
if (!$s) json_out(['ok' => false, 'error' => 'Not found'], 404);
$ev = rows('SELECT status,location,note,created_at FROM shipment_events WHERE shipment_id=? ORDER BY created_at DESC, id DESC', [$s['id']]);
unset($s['id']); json_out(['ok' => true, 'shipment' => $s, 'events' => $ev]);
