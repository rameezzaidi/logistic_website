<?php
// Default settings. Do NOT edit here for production: copy values into config.local.php
// (same folder) so updates never overwrite your credentials.
return [
    'db_host' => getenv('TIG_DB_HOST') ?: '127.0.0.1',
    'db_port' => getenv('TIG_DB_PORT') ?: '3306',
    'db_name' => getenv('TIG_DB_NAME') ?: 'tig_portal',
    'db_user' => getenv('TIG_DB_USER') ?: 'root',
    'db_pass' => getenv('TIG_DB_PASS') ?: '',
    'site_name' => 'TIG Group',
    'upload_dir' => __DIR__ . '/storage/uploads',   // keep OUTSIDE public_html in production
    'max_upload' => 10 * 1024 * 1024,                // 10 MB
    'allowed_ext' => ['pdf','jpg','jpeg','png','doc','docx','xls','xlsx','csv','txt','zip'],
    'timezone' => 'Asia/Karachi',
    'debug' => false,
];
