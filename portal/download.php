<?php
require __DIR__ . '/../app/bootstrap.php';
$u = current_user(); if (!$u) { http_response_code(403); exit('Please sign in.'); }
$d = row('SELECT * FROM documents WHERE id=?', [(int)getp('id')]);
if (!$d || ($u['role'] !== 'admin' && (int)$d['user_id'] !== (int)$u['id'])) { http_response_code(404); exit('Not found.'); }
$path = cfg('upload_dir') . '/' . $d['stored_name'];
if (!is_file($path)) { http_response_code(410); exit('File missing on server.'); }
log_activity('download', $d['original_name']);
header('Content-Type: ' . ($d['mime'] ?: 'application/octet-stream'));
header('Content-Length: ' . filesize($path));
header('Content-Disposition: attachment; filename="' . str_replace('"', '', $d['original_name']) . '"');
header('X-Content-Type-Options: nosniff');
readfile($path);
