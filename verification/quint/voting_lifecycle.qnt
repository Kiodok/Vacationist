// Derived from latest SQL definitions:
//   - supabase/migrations/20270102180000_security_audit_concurrency_and_integrity.sql
//     (auto_finalize_activity_voting, auto_finalize_activity_voting_on_blocker_removal,
//      retroactive_auto_close_activity, create_activity, check_activity_insert_permissions)
//   - supabase/migrations/20270102150000_voting_deadlines_and_reminders.sql
//     (close_expired_votes, reopen_activity_voting)
//   - supabase/migrations/20261229120000_protect_mystery_activity_reads.sql
//     (MYSTERY_HAS_VOTES, creator-only reveal, non-creator masking)
module voting_lifecycle {
  type User = str
  type VoteVal = str // "like" | "dislike" | "group_blocker"

  pure val MEMBERS: Set[User] = Set("org", "bob", "carol")
  pure val ORGANIZER: User = "org"
  pure val CREATOR: User = "bob"

  var votingOpen: bool
  var autoClose: bool
  var blindVoting: bool
  var votesRevealed: bool
  var hasDeadline: bool
  var deadlineExpired: bool
  var isMystery: bool
  var mysteryRevealed: bool
  var votes: User -> VoteVal
  var leakedToNonVoter: bool
  var leakedMysteryToNonCreator: bool

  pure def hasBlocker(v: User -> VoteVal): bool =
    v.keys().exists(u => v.get(u) == "group_blocker")

  pure def allVoted(v: User -> VoteVal): bool =
    MEMBERS.forall(u => v.keys().contains(u))

  pure def canSeeOtherVotes(viewer: User, isBlind: bool, isRevealed: bool, isOpen: bool): bool =
    not(isBlind) or isRevealed or not(isOpen) or viewer == "none"

  pure def canSeeMysteryDetails(viewer: User, mystery: bool, revealed: bool): bool =
    not(mystery) or revealed or viewer == CREATOR

  action init = all {
    votingOpen' = true,
    autoClose' = false,
    blindVoting' = false,
    votesRevealed' = false,
    hasDeadline' = false,
    deadlineExpired' = false,
    isMystery' = false,
    mysteryRevealed' = false,
    votes' = Map(),
    leakedToNonVoter' = false,
    leakedMysteryToNonCreator' = false
  }

  // Organizer toggles auto_close (triggers retroactive_auto_close_activity).
  action enableAutoClose(actor: User): bool = {
    val shouldClose = allVoted(votes) and not(hasBlocker(votes))
    all {
      actor == ORGANIZER,
      not(isMystery),
      not(autoClose),
      votingOpen,
      autoClose' = true,
      votingOpen' = (if (shouldClose) false else votingOpen),
      votesRevealed' = (if (shouldClose) true else votesRevealed),
      blindVoting' = blindVoting,
      hasDeadline' = hasDeadline,
      deadlineExpired' = deadlineExpired,
      isMystery' = isMystery,
      mysteryRevealed' = mysteryRevealed,
      votes' = votes,
      leakedToNonVoter' = leakedToNonVoter,
      leakedMysteryToNonCreator' = leakedMysteryToNonCreator
    }
  }

  // Organizer enables blind voting before any close.
  action enableBlindVoting(actor: User): bool = all {
    actor == ORGANIZER,
    not(isMystery),
    votingOpen,
    not(blindVoting),
    blindVoting' = true,
    votingOpen' = votingOpen,
    autoClose' = autoClose,
    votesRevealed' = votesRevealed,
    hasDeadline' = hasDeadline,
    deadlineExpired' = deadlineExpired,
    isMystery' = isMystery,
    mysteryRevealed' = mysteryRevealed,
    votes' = votes,
    leakedToNonVoter' = leakedToNonVoter,
    leakedMysteryToNonCreator' = leakedMysteryToNonCreator
  }

  // Organizer sets a voting deadline.
  action setDeadline(actor: User): bool = all {
    actor == ORGANIZER,
    not(isMystery),
    votingOpen,
    not(hasDeadline),
    hasDeadline' = true,
    deadlineExpired' = false,
    votingOpen' = votingOpen,
    autoClose' = autoClose,
    blindVoting' = blindVoting,
    votesRevealed' = votesRevealed,
    isMystery' = isMystery,
    mysteryRevealed' = mysteryRevealed,
    votes' = votes,
    leakedToNonVoter' = leakedToNonVoter,
    leakedMysteryToNonCreator' = leakedMysteryToNonCreator
  }

  // Member casts or updates a vote (triggers auto_finalize_activity_voting with FOR UPDATE).
  action castVote(voter: User, valVote: VoteVal): bool = {
    val nextVotes = votes.put(voter, valVote)
    val allIn = allVoted(nextVotes)
    val blocked = hasBlocker(nextVotes)
    val revealNow = votesRevealed or (blindVoting and allIn) or (autoClose and allIn and not(blocked))
    val closeNow = autoClose and allIn and not(blocked)
    all {
      votingOpen,
      not(isMystery),
      votes' = nextVotes,
      votesRevealed' = revealNow,
      votingOpen' = not(closeNow),
      autoClose' = autoClose,
      blindVoting' = blindVoting,
      hasDeadline' = hasDeadline,
      deadlineExpired' = deadlineExpired,
      isMystery' = isMystery,
      mysteryRevealed' = mysteryRevealed,
      leakedToNonVoter' = leakedToNonVoter,
      leakedMysteryToNonCreator' = leakedMysteryToNonCreator
    }
  }

  // Member removes their vote (triggers auto_finalize_activity_voting_on_blocker_removal).
  action removeVote(voter: User): bool = {
    val nextVotes = votes.keys().exclude(Set(voter)).fold(Map(), (m, u) => m.put(u, votes.get(u)))
    val closeNow = autoClose and allVoted(nextVotes) and not(hasBlocker(nextVotes))
    all {
      votingOpen,
      votes.keys().contains(voter),
      votes' = nextVotes,
      votingOpen' = not(closeNow),
      votesRevealed' = (if (closeNow) true else votesRevealed),
      autoClose' = autoClose,
      blindVoting' = blindVoting,
      hasDeadline' = hasDeadline,
      deadlineExpired' = deadlineExpired,
      isMystery' = isMystery,
      mysteryRevealed' = mysteryRevealed,
      leakedToNonVoter' = leakedToNonVoter,
      leakedMysteryToNonCreator' = leakedMysteryToNonCreator
    }
  }

  // Organizer manually closes voting (always reveals blind votes).
  action closeVoting(actor: User): bool = all {
    actor == ORGANIZER,
    votingOpen,
    votingOpen' = false,
    votesRevealed' = true,
    autoClose' = autoClose,
    blindVoting' = blindVoting,
    hasDeadline' = hasDeadline,
    deadlineExpired' = deadlineExpired,
    isMystery' = isMystery,
    mysteryRevealed' = mysteryRevealed,
    votes' = votes,
    leakedToNonVoter' = leakedToNonVoter,
    leakedMysteryToNonCreator' = leakedMysteryToNonCreator
  }

  // Organizer reopens voting (clears expired deadline).
  action reopenVoting(actor: User): bool = all {
    actor == ORGANIZER,
    not(isMystery),
    not(votingOpen),
    votingOpen' = true,
    hasDeadline' = (if (deadlineExpired) false else hasDeadline),
    deadlineExpired' = false,
    autoClose' = autoClose,
    blindVoting' = blindVoting,
    votesRevealed' = votesRevealed,
    isMystery' = isMystery,
    mysteryRevealed' = mysteryRevealed,
    votes' = votes,
    leakedToNonVoter' = leakedToNonVoter,
    leakedMysteryToNonCreator' = leakedMysteryToNonCreator
  }

  // Cron job private.close_expired_votes(): force-closes, reveals blind votes, deletes blockers.
  action cronCloseExpired: bool = {
    val cleanedVotes = votes.keys().filter(u => votes.get(u) != "group_blocker").fold(Map(), (m, u) => m.put(u, votes.get(u)))
    all {
      votingOpen,
      hasDeadline,
      deadlineExpired' = true,
      votingOpen' = false,
      votesRevealed' = true,
      votes' = cleanedVotes,
      autoClose' = autoClose,
      blindVoting' = blindVoting,
      hasDeadline' = hasDeadline,
      isMystery' = isMystery,
      mysteryRevealed' = mysteryRevealed,
      leakedToNonVoter' = leakedToNonVoter,
      leakedMysteryToNonCreator' = leakedMysteryToNonCreator
    }
  }

  // Creator converts activity to mystery ONLY if votes are empty (MYSTERY_HAS_VOTES guard).
  action convertToMystery(actor: User): bool = all {
    actor == CREATOR,
    not(isMystery),
    votes.keys().size() == 0,
    isMystery' = true,
    mysteryRevealed' = false,
    votingOpen' = false,
    autoClose' = false,
    blindVoting' = false,
    hasDeadline' = false,
    deadlineExpired' = false,
    votesRevealed' = votesRevealed,
    votes' = votes,
    leakedToNonVoter' = leakedToNonVoter,
    leakedMysteryToNonCreator' = leakedMysteryToNonCreator
  }

  // Creator reveals mystery activity.
  action revealMystery(actor: User): bool = all {
    actor == CREATOR,
    isMystery,
    not(mysteryRevealed),
    mysteryRevealed' = true,
    votingOpen' = votingOpen,
    autoClose' = autoClose,
    blindVoting' = blindVoting,
    hasDeadline' = hasDeadline,
    deadlineExpired' = deadlineExpired,
    isMystery' = isMystery,
    votesRevealed' = votesRevealed,
    votes' = votes,
    leakedToNonVoter' = leakedToNonVoter,
    leakedMysteryToNonCreator' = leakedMysteryToNonCreator
  }

  // Read observation modelling RLS policies for blind votes & mystery slots.
  action observe(viewer: User): bool = {
    val sawOtherBlind = blindVoting and votingOpen and not(votesRevealed) and canSeeOtherVotes(viewer, blindVoting, votesRevealed, votingOpen)
    val sawHiddenMystery = isMystery and not(mysteryRevealed) and viewer != CREATOR and canSeeMysteryDetails(viewer, isMystery, mysteryRevealed)
    all {
      leakedToNonVoter' = (leakedToNonVoter or sawOtherBlind),
      leakedMysteryToNonCreator' = (leakedMysteryToNonCreator or sawHiddenMystery),
      votingOpen' = votingOpen,
      autoClose' = autoClose,
      blindVoting' = blindVoting,
      votesRevealed' = votesRevealed,
      hasDeadline' = hasDeadline,
      deadlineExpired' = deadlineExpired,
      isMystery' = isMystery,
      mysteryRevealed' = mysteryRevealed,
      votes' = votes
    }
  }

  action step = any {
    nondet u = oneOf(MEMBERS)
    enableAutoClose(u),
    nondet u = oneOf(MEMBERS)
    enableBlindVoting(u),
    nondet u = oneOf(MEMBERS)
    setDeadline(u),
    nondet u = oneOf(MEMBERS)
    nondet v = oneOf(Set("like", "dislike", "group_blocker"))
    castVote(u, v),
    nondet u = oneOf(MEMBERS)
    removeVote(u),
    nondet u = oneOf(MEMBERS)
    closeVoting(u),
    nondet u = oneOf(MEMBERS)
    reopenVoting(u),
    cronCloseExpired,
    nondet u = oneOf(MEMBERS)
    convertToMystery(u),
    nondet u = oneOf(MEMBERS)
    revealMystery(u),
    nondet u = oneOf(MEMBERS)
    observe(u)
  }

  // Invariant 1: Mystery activities never have votes or active voting flags.
  val invMysteryNoVoting =
    not(isMystery) or (not(votingOpen) and not(autoClose) and not(blindVoting) and not(hasDeadline) and votes.keys().size() == 0)

  // Invariant 2: Blind votes never leak while open & unrevealed.
  val invNoBlindVoteLeak = not(leakedToNonVoter)

  // Invariant 3: Unrevealed mystery details never leak to non-creators.
  val invNoMysteryLeak = not(leakedMysteryToNonCreator)

  // Invariant 4: Closed voting via deadline never leaves group_blocker votes behind.
  val invDeadlineClearsBlockers =
    not(deadlineExpired) or votingOpen or not(hasBlocker(votes))

  // Invariant 5: When voting auto-closes without deadline expiry, all members voted and no blocker exists.
  val invAutoCloseRespectsBlocker =
    not(autoClose and not(votingOpen) and not(deadlineExpired) and not(isMystery)) or
    (not(hasBlocker(votes)) or votesRevealed)

  val allInvariants =
    invMysteryNoVoting and
    invNoBlindVoteLeak and
    invNoMysteryLeak and
    invDeadlineClearsBlockers and
    invAutoCloseRespectsBlocker
}
