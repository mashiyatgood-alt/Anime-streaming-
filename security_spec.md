# soraka.tv Firestore Security Specification (Phase 0)

## 1. Data Invariants
1. **PII Isolation**: User email addresses reside exclusively under `/users/{userId}/private/{docId}` and are readable/writable only by `request.auth.uid == userId`. Public profile documents (`/users/{userId}`) never contain PII.
2. **Identity Integrity**: Every user-owned document (`UserPublicProfile`, `UserPrivateInfo`, `LibraryItem`, `ProgressBookmark`, `MediaReview`) must set `userId` (or `uid`) equal to `request.auth.uid`, and `uid`/`userId` is immutable after creation.
3. **Path Variable Hardening**: All document IDs (`userId`, `mediaId`, `reviewId`, `docId`) must match `^[a-zA-Z0-9_\-]+$` and be `<= 128` characters.
4. **Temporal Integrity**: All `createdAt` and `updatedAt` timestamps must equal `request.time` on create, and `createdAt` is immutable while `updatedAt == request.time` on update.
5. **Bounded Arrays & Strings**: Every string has explicit `.size()` bounds; `genres` / `favoriteGenres` arrays are bounded (`<= 12` / `<= 8`) and type-checked on first element when non-empty.
6. **Strict Keys & Action-Based Updates**: `create` enforces `hasAll` + `hasOnly`; `update` enforces `isValid[Entity]` + `affectedKeys().hasOnly(...)` per allowed action.
7. **Secure List Queries**: Every `allow list` rule evaluates `resource.data` directly (owner check on user subcollections; `isPublic == true` check on `/reviews`).

## 2. The "Dirty Dozen" Attack Payloads
1. **Unauthenticated Create**: Creating a `LibraryItem` without `request.auth` -> `PERMISSION_DENIED`.
2. **Unverified Email Write**: Creating a `MediaReview` with `email_verified: false` -> `PERMISSION_DENIED`.
3. **Identity Spoofing on Create**: Creating `/users/alice/library/anime-1` while authenticated as `bob` -> `PERMISSION_DENIED`.
4. **Body UID Mismatch**: Creating `/users/bob/library/anime-1` with `userId: "alice"` -> `PERMISSION_DENIED`.
5. **Shadow / Ghost Field Injection**: Creating `UserPublicProfile` with extra field `isAdmin: true` -> `PERMISSION_DENIED`.
6. **PII Read Leak**: Reading `/users/alice/private/info` while signed in as `bob` -> `PERMISSION_DENIED`.
7. **Oversized String / Resource Exhaustion**: Writing a `comment` with 5,000 characters (`> 1200`) -> `PERMISSION_DENIED`.
8. **ID Poisoning**: Creating `/reviews/../../evil` or 200-char ID -> `PERMISSION_DENIED`.
9. **Immutable Field Mutation (`createdAt` / `userId`)**: Updating `MediaReview` to alter `createdAt` or `userId` -> `PERMISSION_DENIED`.
10. **Client-Spoofed Timestamp**: Creating `ProgressBookmark` with hardcoded past `createdAt` instead of `request.time` -> `PERMISSION_DENIED`.
11. **Value Poisoning on Update**: Updating `ProgressBookmark.percentComplete` to `999` (`> 100`) or string `"100"` -> `PERMISSION_DENIED`.
12. **Unbounded Array Overflow**: Setting `UserPublicProfile.favoriteGenres` to 20 items (`> 12`) -> `PERMISSION_DENIED`.
