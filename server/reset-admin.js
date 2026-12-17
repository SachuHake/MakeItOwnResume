// Reset the super admin's password from the server machine (for when the super admin forgets it).
// Usage:  npm run reset-admin -- NewPassword123
//         npm run reset-admin -- NewPassword123 new-admin@email.com   (also change the admin email)
const { db } = require('./db');
const { hashPassword } = require('./auth');

const [password, email] = process.argv.slice(2);
if (!password || password.length < 6) {
  console.error('Usage: npm run reset-admin -- <new password (6+ chars)> [new admin email]');
  process.exit(1);
}
const admin = db.prepare("SELECT id, email FROM users WHERE role = 'superadmin' ORDER BY id LIMIT 1").get();
if (!admin) { console.error('No super admin account found. Start the server once to create it.'); process.exit(1); }
if (email) {
  const taken = db.prepare('SELECT id FROM users WHERE email = ? AND id != ?').get(email.toLowerCase(), admin.id);
  if (taken) { console.error('That email is already used by another account.'); process.exit(1); }
}
db.prepare('UPDATE users SET password_hash = ?, email = ? WHERE id = ?')
  .run(hashPassword(password), (email || admin.email).toLowerCase(), admin.id);
console.log(`Super admin password updated. Log in with: ${(email || admin.email).toLowerCase()}`);
