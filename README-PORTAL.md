# TIG Group - Website + Customer Portal + Admin Panel

PHP 8 + MySQL/MariaDB backend (no framework, PDO prepared statements), site pages stay static HTML.

## Folders (all inside this folder, keep the structure)
- `index.html`, `about.html`, ... , `assets/`  public website
- `portal/`   customer portal (login, shipments, quotes, documents, profile, public tracker)
- `admin/`    admin panel (dashboard, shipments, quotes, users, documents, user activity tracking)
- `api/`      public endpoints used by the website forms and chatbot (`quote.php`, `track.php`)
- `app/`      config, database schema, installer, uploads (`app/storage/uploads`)

## Run locally (Windows)
1. Install XAMPP (or any PHP 8+ and MySQL). Start MySQL.
2. Copy `app/config.local.example.php` to `app/config.local.php` and set db user/password.
3. Install database + admin + demo data (CMD in this folder):
   `php app\install.php --demo --admin-pass=Admin@12345`
4. Start: `php -S localhost:8000`  then open http://localhost:8000
   (python http.server will NOT work any more, PHP is required.)

## Logins
- Admin:    http://localhost:8000/admin/login.php   admin@tig.local / (password you gave)
- Customer: http://localhost:8000/portal/login.php  ayesha@demo.tig / Demo@12345 (demo data only)

## Deploy on cPanel / shared hosting
1. Upload everything into `public_html`. Create a MySQL database + user in cPanel.
2. Make `app/config.local.php` with those credentials. Better: set `'upload_dir'` to a folder ABOVE public_html.
3. phpMyAdmin: import `app/schema.sql`, then `app/seed_admin.sql` (login admin@tig.local / ChangeMe@123, change it at once).
4. Delete `app/install.php` from the server after setup. Use HTTPS.

## What is included
Customers: register/login, dashboard, own shipments with tracking timeline, quote requests (accept/decline quoted price), documents upload/download, profile + password.
Admin: KPIs and charts, shipments create/edit/status updates (customer sees them), quote replies with price, users (create, suspend, role, reset password, delete), documents for customers, user activity tracking (logins, failed logins, page views, uploads/downloads, IP, device, online now).
Website: contact/quote form and chatbot leads are saved into Quote Requests; "Track a shipment" opens the public tracker.

## Security notes
Passwords hashed (bcrypt), CSRF tokens on all forms, prepared statements, login rate limiting, session regeneration, upload whitelist (10 MB) with random stored names and download only through authorised script. Email notifications are not wired yet.
