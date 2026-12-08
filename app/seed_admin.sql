-- For hosts without command line (cPanel/phpMyAdmin): import schema.sql first, then this file.
-- Login: admin@tig.local  /  ChangeMe@123   (CHANGE THE PASSWORD IMMEDIATELY: Admin > Users > Reset password)
INSERT INTO users(name,email,password_hash,role) VALUES('TIG Administrator','admin@tig.local','$2y$10$zUo39NX6OOZ6nsubhSAye.k7T2WCIITAIxRWVBS.y0j5PIol9Ayx6','admin');
