// Derived from latest SQL definitions:
//   - supabase/migrations/20270102180000_security_audit_concurrency_and_integrity.sql
//     (create_document_access_request, get_member_document_access_list, reveal_member_documents)
module document_access {
  type User = str

  pure val ORGANIZERS: Set[User] = Set("org1", "org2")
  pure val MEMBER: User = "bob"
  pure val ALL_USERS: Set[User] = Set("org1", "org2", "bob")

  // Clock ticks (0..6). Request window = 24h (modeled as 3 ticks); grant duration = 2 ticks.
  var now: int
  var members: Set[User]
  var reqActive: bool
  var reqBy: User
  var reqCreatedAt: int
  var grantGranted: bool
  var grantRevoked: bool
  var grantDeadline: int
  var grantActivated: bool
  var grantExpiresAt: int
  var auditLogCount: int
  var revealCount: int
  var badRevealOccurred: bool

  action init = all {
    now' = 0,
    members' = ALL_USERS,
    reqActive' = false,
    reqBy' = "",
    reqCreatedAt' = -10,
    grantGranted' = false,
    grantRevoked' = false,
    grantDeadline' = -1,
    grantActivated' = false,
    grantExpiresAt' = -1,
    auditLogCount' = 0,
    revealCount' = 0,
    badRevealOccurred' = false
  }

  action tick: bool = all {
    now < 10,
    now' = now + 1,
    members' = members,
    reqActive' = reqActive,
    reqBy' = reqBy,
    reqCreatedAt' = reqCreatedAt,
    grantGranted' = grantGranted,
    grantRevoked' = grantRevoked,
    grantDeadline' = grantDeadline,
    grantActivated' = grantActivated,
    grantExpiresAt' = grantExpiresAt,
    auditLogCount' = auditLogCount,
    revealCount' = revealCount,
    badRevealOccurred' = badRevealOccurred
  }

  // Serialized by pg_advisory_xact_lock('doc_access_req:' || trip_id).
  action createRequest(org: User): bool = all {
    ORGANIZERS.contains(org),
    members.contains(org),
    not(reqActive and (now < reqCreatedAt + 3 or (grantGranted and not(grantRevoked) and ((not(grantActivated) and grantDeadline > now) or (grantActivated and grantExpiresAt > now))))),
    reqActive' = true,
    reqBy' = org,
    reqCreatedAt' = now,
    grantGranted' = false,
    grantRevoked' = false,
    grantDeadline' = now + 3,
    grantActivated' = false,
    grantExpiresAt' = -1,
    now' = now,
    members' = members,
    auditLogCount' = auditLogCount,
    revealCount' = revealCount,
    badRevealOccurred' = badRevealOccurred
  }

  action grantAccess: bool = all {
    reqActive,
    members.contains(MEMBER),
    not(grantGranted),
    not(grantRevoked),
    now < grantDeadline,
    grantGranted' = true,
    now' = now,
    members' = members,
    reqActive' = reqActive,
    reqBy' = reqBy,
    reqCreatedAt' = reqCreatedAt,
    grantRevoked' = grantRevoked,
    grantDeadline' = grantDeadline,
    grantActivated' = grantActivated,
    grantExpiresAt' = grantExpiresAt,
    auditLogCount' = auditLogCount,
    revealCount' = revealCount,
    badRevealOccurred' = badRevealOccurred
  }

  action revokeAccess: bool = all {
    grantGranted,
    not(grantRevoked),
    grantGranted' = false,
    grantRevoked' = true,
    now' = now,
    members' = members,
    reqActive' = reqActive,
    reqBy' = reqBy,
    reqCreatedAt' = reqCreatedAt,
    grantDeadline' = grantDeadline,
    grantActivated' = grantActivated,
    grantExpiresAt' = grantExpiresAt,
    auditLogCount' = auditLogCount,
    revealCount' = revealCount,
    badRevealOccurred' = badRevealOccurred
  }

  action removeMember: bool = all {
    members.contains(MEMBER),
    members' = members.exclude(Set(MEMBER)),
    now' = now,
    reqActive' = reqActive,
    reqBy' = reqBy,
    reqCreatedAt' = reqCreatedAt,
    grantGranted' = grantGranted,
    grantRevoked' = grantRevoked,
    grantDeadline' = grantDeadline,
    grantActivated' = grantActivated,
    grantExpiresAt' = grantExpiresAt,
    auditLogCount' = auditLogCount,
    revealCount' = revealCount,
    badRevealOccurred' = badRevealOccurred
  }

  // reveal_member_documents: locks grant row FOR UPDATE, checks organizer + active member +
  // grant_deadline + expires_at, activates timer on first open, appends audit log.
  action revealDocs(caller: User): bool = {
    val effExp = if (grantActivated) grantExpiresAt else now + 2
    val invalid = grantRevoked or not(members.contains(MEMBER)) or not(grantGranted) or effExp <= now
    all {
      reqActive,
      ORGANIZERS.contains(caller),
      caller == reqBy,
      members.contains(caller),
      members.contains(MEMBER),
      grantGranted,
      not(grantRevoked),
      grantDeadline > now,
      effExp > now,
      grantActivated' = true,
      grantExpiresAt' = effExp,
      auditLogCount' = auditLogCount + 1,
      revealCount' = revealCount + 1,
      badRevealOccurred' = (badRevealOccurred or invalid),
      now' = now,
      members' = members,
      reqActive' = reqActive,
      reqBy' = reqBy,
      reqCreatedAt' = reqCreatedAt,
      grantGranted' = grantGranted,
      grantRevoked' = grantRevoked,
      grantDeadline' = grantDeadline
    }
  }

  action step = any {
    tick,
    nondet o = oneOf(ORGANIZERS)
    createRequest(o),
    grantAccess,
    revokeAccess,
    removeMember,
    nondet o = oneOf(ORGANIZERS)
    revealDocs(o)
  }

  // Invariant 1: Revoked, expired, or removed-member grants can NEVER be revealed.
  val invNoUnauthorizedReveal = not(badRevealOccurred)

  // Invariant 2: Every reveal appends an entry to document_access_audit_log.
  val invAuditMatchesReveals = auditLogCount == revealCount

  // Invariant 3: An activated grant always has a positive expiration time after creation.
  val invActivatedHasExpiry = not(grantActivated) or grantExpiresAt >= 0

  val allInvariants =
    invNoUnauthorizedReveal and
    invAuditMatchesReveals and
    invActivatedHasExpiry
}
