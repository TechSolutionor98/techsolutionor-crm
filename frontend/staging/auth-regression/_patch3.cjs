const fs = require('fs');
for (const f of ['frontend/staging/auth-regression/ActivityManager.tsx','frontend/staging/auth-regression/InvitationsManager.tsx','frontend/staging/auth-regression/NetworkManager.tsx']) {
  let c = fs.readFileSync(f, 'utf8');
  c = c.replace("import { adminFetch, adminList, type PagedResult } from '@/lib/admin-client';", "import { adminList } from '@/lib/admin-client';");
  fs.writeFileSync(f, c, 'utf8');
  console.log('cleaned ' + f);
}
