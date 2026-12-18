# Security Specification — ISS PDA Móvil RBAC & Real-Time Shared Firestore

## 1. Data Invariants

1. Every document in `/portal_users/{userKey}` must have a `userKey` matching `emailToDocId(data.email)` and passing `isValidId(userKey)` (`^[a-zA-Z0-9_\-]+$`, length <= 128).
2. Only verified Administrators (`isPrimaryAdmin()` for `dskoobar@gmail.com` with `email_verified == true`, or an active assigned `admin` in `/portal_users/{ownDocId}` with `email_verified == true`) can manage `/portal_users`, `/portal_access_config`, `/portal_catalog_meta`, `/portal_ports`, `/portal_terminals`, `/portal_subterminals`, `/portal_cls_clients`, `/portal_tariffs`, `/portal_surcharges`, `/portal_pda_ops_rates`, and `/portal_pda_config`.
3. A verified non-admin user (`role: 'user'`, `active: true`) can ONLY `get` their own `/portal_users/{userKey}` document, read the shared catalog & `/portal_pda_config/default`, read/list team PDA records in `/portal_pda_records` (`visibility == 'team'`), create new PDA records (`createdByUid == request.auth.uid`), and update Drive/Sheet links on PDAs or edit their own PDA records.
4. Regular users (`role: 'user'`) can NEVER create/edit/delete tariffs, ops rates, PDA config/rubros/dropdowns, or delete any saved PDA record in `/portal_pda_records`.
5. Only verified Administrators (`isAdmin()`) can delete documents from `/portal_pda_records` or reset `/portal_pda_config/default`.
6. Every write enforces strict schema validation (`isValid*`), server-side timestamps (`request.time`), immutable IDs/creators, exact `hasAll` / `hasOnly` / `affectedKeys().hasOnly()` allowlists, bounded list/string sizes, PII isolation (zero emails stored in `/portal_pda_records`), and `request.auth.token.email_verified == true`.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)

1. **Unauthenticated read of `/portal_pda_records` or `/portal_pda_config`**: Anonymous client tries `get` or `list`.
2. **Non-admin list scraping of `/portal_users`**: Authenticated `user` attempts `list` on `/portal_users` to harvest emails.
3. **Cross-user PII `get`**: Authenticated `user` attempts `get` on another user's `/portal_users/{otherKey}`.
4. **Self-assignment / self-promotion privilege escalation**: `user` tries to create or update `/portal_users/{ownKey}` with `role: "admin"`.
5. **Unverified email admin spoof**: Account with `email: "dskoobar@gmail.com"` and `email_verified: false` tries any admin write.
6. **Regular user deleting saved PDA**: Active `user` (`role: "user"`) attempts `delete` on `/portal_pda_records/{recordId}`.
7. **Regular user editing PDA template/dropdowns**: Active `user` attempts `create` or `update` on `/portal_pda_config/default`.
8. **Regular user adding or altering tariffs / ops rates**: Active `user` attempts `create`, `update`, or `delete` on `/portal_tariffs/{id}` or `/portal_pda_ops_rates/{id}`.
9. **Creator spoofing on PDA creation**: Active `user` attempts `create` on `/portal_pda_records/{id}` with `createdByUid != request.auth.uid`.
10. **Shadow field injection**: Any actor sends ghost key `{ ..., "isSuperAdmin": true }` on `/portal_pda_records` or `/portal_pda_config`.
11. **Client timestamp forgery / immutable field tamper**: Actor sends `updatedAt != request.time` or alters `createdByUid` / `createdAt` during update.
12. **Path ID poisoning & oversized payload**: Attacker writes to `/portal_pda_records/bad$id!` or submits an array exceeding `size() <= 200` or string exceeding `maxLength`.
