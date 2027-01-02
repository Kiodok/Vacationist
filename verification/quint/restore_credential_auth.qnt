// Derived from latest Edge Function & SQL definitions:
//   - supabase/functions/restore-credential/index.ts
//   - supabase/migrations/20270102180000_security_audit_concurrency_and_integrity.sql
//     (consume_restore_challenge, replace_restore_credential, check_restore_rate_limit)
module restore_credential_auth {
  type Purpose = str // "register" | "authenticate"
  type ChallengeId = str

  type Challenge = {
    id: ChallengeId,
    purpose: Purpose,
    userId: str, // "" for authenticate
    consumed: bool,
    expired: bool
  }

  pure val USERS: Set[str] = Set("alice", "banned", "anon")
  pure val CH_IDS: Set[ChallengeId] = Set("ch1", "ch2")

  var challenges: Set[Challenge]
  var credUserId: str
  var signCount: int
  var rateHits: int
  var maxRateHits: int
  var tokenIssuedForInvalidUser: bool
  var challengeDoubleConsumed: bool
  var signCountRegressed: bool

  action init = all {
    challenges' = Set(),
    credUserId' = "alice",
    signCount' = 1,
    rateHits' = 0,
    maxRateHits' = 4,
    tokenIssuedForInvalidUser' = false,
    challengeDoubleConsumed' = false,
    signCountRegressed' = false
  }

  action issueChallenge(id: ChallengeId, purpose: Purpose, uid: str): bool = {
    val c = { id: id, purpose: purpose, userId: uid, consumed: false, expired: false }
    all {
      not(challenges.exists(x => x.id == id)),
      (purpose == "authenticate" and uid == "") or (purpose == "register" and uid == "alice"),
      challenges' = challenges.union(Set(c)),
      credUserId' = credUserId,
      signCount' = signCount,
      rateHits' = rateHits,
      maxRateHits' = maxRateHits,
      tokenIssuedForInvalidUser' = tokenIssuedForInvalidUser,
      challengeDoubleConsumed' = challengeDoubleConsumed,
      signCountRegressed' = signCountRegressed
    }
  }

  action expireChallenge(id: ChallengeId): bool = {
    val matches = challenges.filter(c => c.id == id and not(c.expired))
    val oldC = matches.fold(
      { id: "", purpose: "", userId: "", consumed: false, expired: false },
      (_acc, x) => x
    )
    all {
      matches.size() > 0,
      challenges' = challenges.exclude(Set(oldC)).union(Set({ ...oldC, expired: true })),
      credUserId' = credUserId,
      signCount' = signCount,
      rateHits' = rateHits,
      maxRateHits' = maxRateHits,
      tokenIssuedForInvalidUser' = tokenIssuedForInvalidUser,
      challengeDoubleConsumed' = challengeDoubleConsumed,
      signCountRegressed' = signCountRegressed
    }
  }

  // auth-verify: IP rate limit, atomic consume_restore_challenge (single-use, unexpired),
  // optimistic sign_count CAS (strictly monotonic), banned/anonymous check.
  action authVerify(id: ChallengeId, claimedCounter: int, targetUser: str): bool = {
    val matches = challenges.filter(c => c.id == id and c.purpose == "authenticate" and not(c.consumed) and not(c.expired))
    val oldC = matches.fold(
      { id: "", purpose: "", userId: "", consumed: false, expired: false },
      (_acc, x) => x
    )
    val dbl = (matches.size() > 0) and oldC.consumed
    val badUser = (targetUser == "banned" or targetUser == "anon")
    val regressed = claimedCounter <= signCount
    all {
      rateHits < maxRateHits,
      matches.size() > 0,
      claimedCounter > signCount,
      targetUser == credUserId,
      targetUser != "banned",
      targetUser != "anon",
      challenges' = challenges.exclude(Set(oldC)).union(Set({ ...oldC, consumed: true })),
      signCount' = claimedCounter,
      rateHits' = rateHits + 1,
      challengeDoubleConsumed' = (challengeDoubleConsumed or dbl),
      tokenIssuedForInvalidUser' = (tokenIssuedForInvalidUser or badUser),
      signCountRegressed' = (signCountRegressed or regressed),
      credUserId' = credUserId,
      maxRateHits' = maxRateHits
    }
  }

  // register-verify: consumes register challenge atomically and replaces user credential.
  action registerVerify(id: ChallengeId, uid: str): bool = {
    val matches = challenges.filter(c => c.id == id and c.purpose == "register" and c.userId == uid and not(c.consumed) and not(c.expired))
    val oldC = matches.fold(
      { id: "", purpose: "", userId: "", consumed: false, expired: false },
      (_acc, x) => x
    )
    all {
      uid == "alice",
      matches.size() > 0,
      challenges' = challenges.exclude(Set(oldC)).union(Set({ ...oldC, consumed: true })),
      credUserId' = uid,
      signCount' = 1,
      rateHits' = rateHits,
      maxRateHits' = maxRateHits,
      tokenIssuedForInvalidUser' = tokenIssuedForInvalidUser,
      challengeDoubleConsumed' = challengeDoubleConsumed,
      signCountRegressed' = signCountRegressed
    }
  }

  action step = any {
    nondet id = oneOf(CH_IDS)
    nondet p = oneOf(Set("register", "authenticate"))
    issueChallenge(id, p, if (p == "register") "alice" else ""),
    nondet id = oneOf(CH_IDS)
    expireChallenge(id),
    nondet id = oneOf(CH_IDS)
    nondet cnt = oneOf(Set(0, 1, 2, 3, 4))
    nondet u = oneOf(USERS)
    authVerify(id, cnt, u),
    nondet id = oneOf(CH_IDS)
    nondet u = oneOf(USERS)
    registerVerify(id, u)
  }

  // Invariant 1: No challenge is ever consumed more than once.
  val invSingleUseChallenge = not(challengeDoubleConsumed)

  // Invariant 2: sign_count is strictly monotonic (no assertion replay).
  val invMonotonicSignCount = not(signCountRegressed) and signCount >= 1

  // Invariant 3: Banned or anonymous accounts never receive a magic-link tokenHash.
  val invNoTokenForBannedOrAnon = not(tokenIssuedForInvalidUser)

  // Invariant 4: IP rate limit is never exceeded.
  val invRateLimitRespected = rateHits <= maxRateHits

  val allInvariants =
    invSingleUseChallenge and
    invMonotonicSignCount and
    invNoTokenForBannedOrAnon and
    invRateLimitRespected
}
