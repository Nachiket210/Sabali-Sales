# Firestore Security Spec (Multi-Client Sales Assistant)

## Data Invariants
1. **Default Deny**: Any unmatched path or unauthenticated request is rejected.
2. **Email Verification**: Every read/write requires `request.auth != null && request.auth.token.email_verified == true`.
3. **Platform Admin**: Only the verified owner email (`deodikarnachiket@gmail.com`) can create/delete client workspaces or list all clients globally.
4. **Strict Client Isolation (Master Gate)**: Every subcollection under `/clients/{clientId}` verifies membership against `/clients/{clientId}/members/{emailKey(request.auth.token.email)}` (with `active == true`) or `isPlatformAdmin()`.
5. **Role Separation**: Only client `admin` (or platform admin) can modify team memberships, delete leads/alerts, or overwrite workspace configuration sections. Client `sales` members can read their own client's workspace, update leads/messages, and resolve alerts.
6. **Immutability & Identity Integrity**: `id`, `clientId`, `createdAt`, and `ownerUid` cannot change after creation; `updatedByUid` must equal `request.auth.uid`.
7. **Path & Size Guards**: Every document ID matches `^[a-zA-Z0-9_\-]+$` (<= 128 chars). Every string and array has an explicit `.size()` bound.

## Dirty Dozen Adversarial Payloads
1. Unauthenticated read of `/clients/sabali/leads/lead_1` -> `PERMISSION_DENIED`
2. Unverified email (`email_verified: false`) impersonating `deodikarnachiket@gmail.com` -> `PERMISSION_DENIED`
3. Client A `sales` member reading `/clients/client-b/leads/lead_1` -> `PERMISSION_DENIED`
4. Client A `sales` member creating `/clients/client-b/leads/lead_evil` -> `PERMISSION_DENIED`
5. Client A `sales` member promoting themselves to `role: "admin"` in `/clients/client-a/members/...` -> `PERMISSION_DENIED`
6. Non-admin creating a new top-level client `/clients/rogue-client` -> `PERMISSION_DENIED`
7. Shadow field injection (`{ ..., isSuperAdmin: true }`) on `/clients/sabali` create -> `PERMISSION_DENIED`
8. Spoofed `ownerUid` on `/clients/new-client` create -> `PERMISSION_DENIED`
9. Malformed/oversized doc ID (`"x".repeat(200)` or `"bad..id"`) -> `PERMISSION_DENIED`
10. Cross-tenant `clientId` mismatch (`clientId: "other"` inside `/clients/sabali/leads/l1`) -> `PERMISSION_DENIED`
11. Unbounded `clientIds` array (`size > 50`) in `/userWorkspaces/{emailKey}` -> `PERMISSION_DENIED`
12. Deleting the default `sabali` client workspace `/clients/sabali` -> `PERMISSION_DENIED`
