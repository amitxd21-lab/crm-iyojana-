# iYojana CRM Cloud Backup — Security Specification (Phase 0)

## 1. Data Invariants
1. Only authenticated Firebase users with `email_verified == true` whose lowercased email belongs to the verified iYojana office team list may access `/crmBackups` or `/crmBackups/{backupId}/chunks`.
2. Backup header document IDs (`backupId`) and chunk document IDs (`chunkId`) must match `^[a-zA-Z0-9_\-]+$` with length `<= 128`.
3. Every `CrmBackup` must start in `status == 'uploading'` with `ownerUid == request.auth.uid`, `ownerEmail == request.auth.token.email`, `createdAt == request.time`, and `updatedAt == request.time`.
4. `ownerUid`, `ownerEmail`, and `createdAt` are immutable after creation.
5. Every `CrmBackupChunk` must reference an existing parent `/crmBackups/{backupId}` owned by `request.auth.uid` while that parent is in `status == 'uploading'`.
6. Chunks are strictly immutable (`allow update: if false;`) and store native Maps/Lists (`records.size() <= 150`), never stringified JSON blobs.
7. Terminal state `archived` blocks further updates from non-admin users (admins retain an override escape hatch).
8. `allow list` on `/crmBackups` evaluates `resource.data` directly (admins may list all; advisors may only list their own or `status == 'ready'` backups).
9. `allow list` on `/crmBackups/{backupId}/chunks` enforces the parent Master Gate (`exists(...)` and parent status/ownership check).
10. All unknown paths are denied by the top-level default-deny catch-all rule.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated read/list** on `/crmBackups` -> DENIED (fails `isVerifiedTeamMember()`).
2. **Outsider Google account** (`outsider@gmail.com`, verified) creating a backup -> DENIED (not in verified team list).
3. **Spoofed unverified admin email** (`amitadkhar123@gmail.com`, `email_verified: false`) -> DENIED (fails `email_verified == true`).
4. **Shadow field injection** on `CrmBackup` create (`{ ..., isSuperAdmin: true }`) -> DENIED (fails `hasOnly(...)`).
5. **Identity spoofing** on `CrmBackup` create (`ownerUid: "someone_else"`) -> DENIED (fails `ownerUid == request.auth.uid`).
6. **Client-forged timestamp** on create (`createdAt: "2020-01-01T00:00:00Z"`) -> DENIED (fails `createdAt == request.time`).
7. **State shortcutting** on create (`status: "ready"` directly) -> DENIED (must start in `"uploading"`).
8. **ID poisoning** (`backupId` of 200 chars or containing spaces/slashes) -> DENIED (fails `isValidId(backupId)`).
9. **Value poisoning** on update (`label: 12345` or 500-char string) -> DENIED (fails `isValidBackup(incoming())`).
10. **Non-admin edit after `archived`** -> DENIED (terminal state lock).
11. **Orphan chunk injection** into a non-existent or another user's `backupId` -> DENIED (fails Master Gate `exists`/`ownerUid` check).
12. **Chunk array flooding / type poisoning** (`records` length 500 or `records: ["bad"]`) -> DENIED (fails `records.size() <= 150` and `records[0] is map`).

## 3. Red Team Checklist
- Shadow Update Test: guarded by `hasOnly` on create and `affectedKeys().hasOnly(...)` on every update action.
- Email Spoofing Test: every email check requires `request.auth.token.email_verified == true`.
- PII Isolation Test: no blanket `isSignedIn()` reads anywhere; client/lead backup chunks are strictly gated to verified team members.
- Query Trust Test: `allow list` explicitly evaluates `resource.data` (no delegation to client queries).
- Value Poisoning Test: `isValidBackup(incoming())` wraps every `allow update` branch.
