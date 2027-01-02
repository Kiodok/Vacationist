// Derived from latest SQL & Edge Function definitions:
//   - supabase/migrations/20270102180000_security_audit_concurrency_and_integrity.sql
//     (dispatch_pending_push_notifications, localize_mystery_visibility, notify_new_activity,
//      notify_activity_note_added)
//   - supabase/functions/push-notification/index.ts
module push_notification_dispatch {
  type User = str

  pure val USERS: Set[User] = Set("creator", "alice", "bob")
  pure val CREATOR: User = "creator"
  pure val MAX_RETRIES: int = 2

  type Notif = {
    id: str,
    recipient: User,
    isMystery: bool,
    mysteryRevealed: bool,
    realTitleLeaked: bool,
    deferred: bool,
    queued: bool,
    sent: bool,
    attempts: int
  }

  var batchDeferred: bool
  var prefsEnabled: User -> bool
  var notifs: Set[Notif]
  var mysteryLeaked: bool
  var optedOutDelivered: bool
  var retryBoundExceeded: bool

  action init = all {
    batchDeferred' = false,
    prefsEnabled' = Map("creator" -> true, "alice" -> true, "bob" -> false),
    notifs' = Set(),
    mysteryLeaked' = false,
    optedOutDelivered' = false,
    retryBoundExceeded' = false
  }

  action toggleBatchDefer(flag: bool): bool = all {
    batchDeferred' = flag,
    prefsEnabled' = prefsEnabled,
    notifs' = notifs,
    mysteryLeaked' = mysteryLeaked,
    optedOutDelivered' = optedOutDelivered,
    retryBoundExceeded' = retryBoundExceeded
  }

  // Insert notification (e.g. new_activity) masking mystery title & creator for non-creators.
  action insertActivityNotif(recipient: User, mystery: bool, revealed: bool): bool = {
    val canSeeReal = not(mystery) or revealed or recipient == CREATOR
    val n = {
      id: recipient,
      recipient: recipient,
      isMystery: mystery,
      mysteryRevealed: revealed,
      realTitleLeaked: mystery and not(revealed) and recipient != CREATOR and canSeeReal,
      deferred: batchDeferred,
      queued: false,
      sent: false,
      attempts: 0
    }
    all {
      not(notifs.exists(x => x.id == recipient)),
      prefsEnabled.get(recipient),
      notifs' = notifs.union(Set(n)),
      mysteryLeaked' = (mysteryLeaked or n.realTitleLeaked),
      batchDeferred' = batchDeferred,
      prefsEnabled' = prefsEnabled,
      optedOutDelivered' = optedOutDelivered,
      retryBoundExceeded' = retryBoundExceeded
    }
  }

  // Cron private.dispatch_pending_push_notifications() selects unsent rows with SKIP LOCKED
  // and bounds attempts.
  action dispatchBatch(targetId: str): bool = {
    val matches = notifs.filter(n => n.id == targetId and not(n.sent) and n.attempts < MAX_RETRIES)
    val oldN = matches.fold(
      { id: "", recipient: "", isMystery: false, mysteryRevealed: false, realTitleLeaked: false, deferred: false, queued: false, sent: false, attempts: 0 },
      (_acc, x) => x
    )
    val nextAttempts = oldN.attempts + 1
    val delivered = nextAttempts <= MAX_RETRIES
    val updatedN = { ...oldN, queued: true, sent: delivered, attempts: nextAttempts }
    val optOutBad = (matches.size() > 0) and not(prefsEnabled.get(oldN.recipient)) and delivered
    all {
      matches.size() > 0,
      notifs' = notifs.exclude(Set(oldN)).union(Set(updatedN)),
      optedOutDelivered' = (optedOutDelivered or optOutBad),
      retryBoundExceeded' = (retryBoundExceeded or nextAttempts > MAX_RETRIES),
      batchDeferred' = batchDeferred,
      prefsEnabled' = prefsEnabled,
      mysteryLeaked' = mysteryLeaked
    }
  }

  // Network crash / transient failure before push_sent_at is stamped (consumes one retry attempt).
  action transientPushFailure(targetId: str): bool = {
    val matches = notifs.filter(n => n.id == targetId and not(n.sent) and n.attempts < MAX_RETRIES)
    val oldN = matches.fold(
      { id: "", recipient: "", isMystery: false, mysteryRevealed: false, realTitleLeaked: false, deferred: false, queued: false, sent: false, attempts: 0 },
      (_acc, x) => x
    )
    val nextAttempts = oldN.attempts + 1
    val updatedN = { ...oldN, queued: false, sent: false, attempts: nextAttempts }
    all {
      matches.size() > 0,
      notifs' = notifs.exclude(Set(oldN)).union(Set(updatedN)),
      retryBoundExceeded' = (retryBoundExceeded or nextAttempts > MAX_RETRIES),
      batchDeferred' = batchDeferred,
      prefsEnabled' = prefsEnabled,
      mysteryLeaked' = mysteryLeaked,
      optedOutDelivered' = optedOutDelivered
    }
  }

  action step = any {
    nondet f = oneOf(Set(true, false))
    toggleBatchDefer(f),
    nondet r = oneOf(USERS)
    nondet m = oneOf(Set(true, false))
    nondet rev = oneOf(Set(true, false))
    insertActivityNotif(r, m, rev),
    nondet id = oneOf(USERS)
    dispatchBatch(id),
    nondet id = oneOf(USERS)
    transientPushFailure(id)
  }

  // Invariant 1: Unrevealed mystery titles never leak to non-creators in push payloads.
  val invNoMysteryLeak = not(mysteryLeaked)

  // Invariant 2: Opted-out recipients never receive push notifications.
  val invRespectsOptOut = not(optedOutDelivered)

  // Invariant 3: Retry attempts stay bounded by MAX_RETRIES.
  val invBoundedRetries = not(retryBoundExceeded) and notifs.forall(n => n.attempts <= MAX_RETRIES)

  val allInvariants =
    invNoMysteryLeak and
    invRespectsOptOut and
    invBoundedRetries
}
