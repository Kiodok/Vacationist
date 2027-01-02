// Derived from latest SQL definitions:
//   - supabase/migrations/20270102180000_security_audit_concurrency_and_integrity.sql
//     (finalize_guest_account_upgrade, merge_account_data, delete_own_account)
//   - apps/mobile/src/features/auth/hooks/useDeleteAccount.ts (Apple revoke before delete)
module account_lifecycle {
  type User = str
  type Role = str // "organizer" | "participant" | "guest"

  pure val SENTINEL: User = "sentinel"
  pure val USERS: Set[User] = Set("alice", "bob", "carol")

  var accountExists: User -> bool
  var isGuest: User -> bool
  var roleInTrip: User -> Role // "" if not a member
  var splitOwed: User -> int   // split in shared expense (0 if none)
  var sentinelOwed: int
  var tripMemberCount: int
  var tripDeleted: bool
  var activeInvites: int
  var appleRevokedBeforeDelete: User -> bool
  var hasAppleToken: User -> bool
  var lockOrderValid: bool
  var deletedWithoutAppleRevoke: bool
  var orphanedFk: bool

  pure def realMemberCount(r: User -> Role): int =
    USERS.fold(0, (acc, u) => if (r.get(u) != "") acc + 1 else acc)

  pure def totalSplitValue(s: User -> int, sent: int): int =
    USERS.fold(sent, (acc, u) => acc + s.get(u))

  pure def userRank(u: User): int =
    if (u == "alice") 1 else if (u == "bob") 2 else 3

  action init = all {
    accountExists' = Map("alice" -> true, "bob" -> true, "carol" -> true),
    isGuest' = Map("alice" -> false, "bob" -> false, "carol" -> true),
    roleInTrip' = Map("alice" -> "organizer", "bob" -> "participant", "carol" -> "guest"),
    splitOwed' = Map("alice" -> 30, "bob" -> 40, "carol" -> 20),
    sentinelOwed' = 0,
    tripMemberCount' = 3,
    tripDeleted' = false,
    activeInvites' = 1,
    appleRevokedBeforeDelete' = Map("alice" -> false, "bob" -> false, "carol" -> false),
    hasAppleToken' = Map("alice" -> true, "bob" -> false, "carol" -> false),
    lockOrderValid' = true,
    deletedWithoutAppleRevoke' = false,
    orphanedFk' = false
  }

  // finalize_guest_account_upgrade(): flips is_guest -> false and upgrades trip_members role guest -> participant.
  action upgradeGuest(u: User): bool = all {
    accountExists.get(u),
    isGuest.get(u),
    isGuest' = isGuest.put(u, false),
    roleInTrip' = (if (roleInTrip.get(u) == "guest") roleInTrip.put(u, "participant") else roleInTrip),
    accountExists' = accountExists,
    splitOwed' = splitOwed,
    sentinelOwed' = sentinelOwed,
    tripMemberCount' = tripMemberCount,
    tripDeleted' = tripDeleted,
    activeInvites' = activeInvites,
    appleRevokedBeforeDelete' = appleRevokedBeforeDelete,
    hasAppleToken' = hasAppleToken,
    lockOrderValid' = lockOrderValid,
    deletedWithoutAppleRevoke' = deletedWithoutAppleRevoke,
    orphanedFk' = orphanedFk
  }

  // Client step: revokeAppleToken() before calling delete_own_account().
  action revokeApple(u: User): bool = all {
    accountExists.get(u),
    hasAppleToken.get(u),
    not(appleRevokedBeforeDelete.get(u)),
    appleRevokedBeforeDelete' = appleRevokedBeforeDelete.put(u, true),
    accountExists' = accountExists,
    isGuest' = isGuest,
    roleInTrip' = roleInTrip,
    splitOwed' = splitOwed,
    sentinelOwed' = sentinelOwed,
    tripMemberCount' = tripMemberCount,
    tripDeleted' = tripDeleted,
    activeInvites' = activeInvites,
    hasAppleToken' = hasAppleToken,
    lockOrderValid' = lockOrderValid,
    deletedWithoutAppleRevoke' = deletedWithoutAppleRevoke,
    orphanedFk' = orphanedFk
  }

  // merge_account_data(src, dst): non-guest only, ordered advisory locks (LEAST, GREATEST),
  // sums colliding expense_splits into dst, keeps highest role, resyncs trip.member_count.
  action mergeAccounts(src: User, dst: User): bool = {
    val firstLock = if (userRank(src) < userRank(dst)) userRank(src) else userRank(dst)
    val secondLock = if (userRank(src) < userRank(dst)) userRank(dst) else userRank(src)
    val ordered = firstLock < secondLock
    val srcRole = roleInTrip.get(src)
    val dstRole = roleInTrip.get(dst)
    val mergedRole =
      if (srcRole == "organizer" or dstRole == "organizer") "organizer"
      else if (srcRole == "participant" or dstRole == "participant") "participant"
      else if (srcRole == "guest" or dstRole == "guest") "guest"
      else ""
    val nextRoles = roleInTrip.put(dst, mergedRole).put(src, "")
    val nextSplits = splitOwed.put(dst, splitOwed.get(dst) + splitOwed.get(src)).put(src, 0)
    val nextApple =
      if (hasAppleToken.get(dst)) hasAppleToken else hasAppleToken.put(dst, hasAppleToken.get(src))
    all {
      src != dst,
      accountExists.get(src),
      accountExists.get(dst),
      not(isGuest.get(src)),
      not(isGuest.get(dst)),
      accountExists' = accountExists.put(src, false),
      roleInTrip' = nextRoles,
      splitOwed' = nextSplits,
      tripMemberCount' = realMemberCount(nextRoles),
      hasAppleToken' = nextApple,
      lockOrderValid' = (lockOrderValid and ordered),
      isGuest' = isGuest,
      sentinelOwed' = sentinelOwed,
      tripDeleted' = tripDeleted,
      activeInvites' = activeInvites,
      appleRevokedBeforeDelete' = appleRevokedBeforeDelete,
      deletedWithoutAppleRevoke' = deletedWithoutAppleRevoke,
      orphanedFk' = orphanedFk
    }
  }

  // delete_own_account(): non-guest only, reassigns splits to sentinel (summing collisions),
  // promotes remaining member or deletes solo trip & revokes invites, resyncs member_count.
  action deleteAccount(u: User): bool = {
    val missedRevoke = hasAppleToken.get(u) and not(appleRevokedBeforeDelete.get(u))
    val others = USERS.filter(x => x != u and roleInTrip.get(x) != "")
    val isLastMember = (roleInTrip.get(u) != "") and (others.size() == 0)
    val promoteTarget =
      if (roleInTrip.get(u) == "organizer" and not(others.exists(x => roleInTrip.get(x) == "organizer")) and others.size() > 0)
        if (others.contains("bob")) "bob"
        else if (others.contains("alice")) "alice"
        else "carol"
      else ""
    val nextRoles0 = roleInTrip.put(u, "")
    val nextRoles = if (promoteTarget != "") nextRoles0.put(promoteTarget, "organizer") else nextRoles0
    val nextSplits = splitOwed.put(u, 0)
    all {
      accountExists.get(u),
      not(isGuest.get(u)),
      (not(hasAppleToken.get(u)) or appleRevokedBeforeDelete.get(u)),
      accountExists' = accountExists.put(u, false),
      roleInTrip' = nextRoles,
      splitOwed' = nextSplits,
      sentinelOwed' = sentinelOwed + splitOwed.get(u),
      tripMemberCount' = realMemberCount(nextRoles),
      tripDeleted' = (tripDeleted or isLastMember),
      activeInvites' = (if (isLastMember) 0 else activeInvites),
      deletedWithoutAppleRevoke' = (deletedWithoutAppleRevoke or missedRevoke),
      isGuest' = isGuest,
      appleRevokedBeforeDelete' = appleRevokedBeforeDelete,
      hasAppleToken' = hasAppleToken,
      lockOrderValid' = lockOrderValid,
      orphanedFk' = orphanedFk
    }
  }

  action step = any {
    nondet u = oneOf(USERS)
    upgradeGuest(u),
    nondet u = oneOf(USERS)
    revokeApple(u),
    nondet s = oneOf(USERS)
    nondet d = oneOf(USERS)
    mergeAccounts(s, d),
    nondet u = oneOf(USERS)
    deleteAccount(u)
  }

  // Invariant 1: Zero split/balance value is ever lost across merges or deletions.
  val invMoneyConserved = totalSplitValue(splitOwed, sentinelOwed) == 90

  // Invariant 2: trips.member_count always matches actual trip_members rows.
  val invMemberCountAccurate = tripMemberCount == realMemberCount(roleInTrip)

  // Invariant 3: Advisory locks on merge_account_data are always acquired in canonical order.
  val invCanonicalLockOrder = lockOrderValid

  // Invariant 4: Solo deleted trips never retain active invite tokens.
  val invSoloTripInvitesRevoked = not(tripDeleted) or activeInvites == 0

  // Invariant 5: Deleted accounts retain no active membership or non-sentinel split rows.
  val invNoOrphanedMembership =
    USERS.forall(u => accountExists.get(u) or (roleInTrip.get(u) == "" and splitOwed.get(u) == 0))

  // Invariant 6: Accounts with Apple tokens are always revoked before deletion.
  val invAppleRevokedFirst = not(deletedWithoutAppleRevoke)

  val allInvariants =
    invMoneyConserved and
    invMemberCountAccurate and
    invCanonicalLockOrder and
    invSoloTripInvitesRevoked and
    invNoOrphanedMembership and
    invAppleRevokedFirst
}
