# KasaDefteri Security Specification

## 1. Data Invariants
1. **Strict User Isolation**: Every document under `/users/{userId}` and its subcollections (`accounts`, `transactions`, `budgets`, `receipts`, `backups`) is readable and writable strictly by the verified authenticated owner (`request.auth.uid == userId && request.auth.token.email_verified == true`).
2. **Relational Parent Integrity**: Every transaction references an `accountId` that must exist in `/users/{userId}/accounts/{accountId}` (verified via `exists()` on create/update), and every receipt references an existing transaction or valid ID owned by the user.
3. **Immutable Ownership & Creation Timestamps**: `ownerId`, `uid`, `id`, and `createdAt` cannot be modified after creation. All `createdAt` and `updatedAt` fields must match server `request.time`.
4. **Strict Payload & Size Bounds**: Every string field enforces `.size()` limits, numbers are bounded against overflow/negative-expense spoofing, and unknown ghost fields are rejected via `keys().hasOnly(...)` and `affectedKeys().hasOnly(...)`.

## 2. The "Dirty Dozen" Attack Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Read/Write**: Reading or writing `/users/userA/transactions/tx1` with `auth == null`.
2. **Unverified Email Spoofing**: Writing `/users/userA/transactions/tx1` with `auth.uid == 'userA'` and `email_verified == false`.
3. **Cross-Tenant Read**: `userB` attempting `get` or `list` on `/users/userA/transactions`.
4. **Identity Spoofing on Create**: `userA` creating `/users/userA/transactions/tx1` with `ownerId: "userB"`.
5. **Shadow / Ghost Field Injection**: `userA` creating a transaction with an extra unallowed key `isAdmin: true`.
6. **Negative or Zero Transaction Amount**: `userA` creating a transaction with `amount: -500` or `amount: 0`.
7. **ID Poisoning (1.5KB Document ID)**: `userA` creating `/users/userA/transactions/${'a'.repeat(1500)}`.
8. **Oversized String Exhaustion**: `userA` setting `notes` to 10,000 characters (`> 400`).
9. **Client Timestamp Forgery**: `userA` supplying a backdated `createdAt` instead of `request.time`.
10. **Immutable Owner Mutation on Update**: `userA` attempting to update `ownerId` or `createdAt` on an existing transaction.
11. **Orphaned Transaction Account**: `userA` creating a transaction pointing to non-existent `accountId: "ghost_acc"`.
12. **Blanket List Query Bypass**: Attempting `list` on `/users` or `/users/userA/transactions` without ownership and `resource.data.ownerId == request.auth.uid`.
