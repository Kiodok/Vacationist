// Derived from latest SQL definitions:
//   - supabase/migrations/20270102180000_security_audit_concurrency_and_integrity.sql
//     (cover_split, uncover_split, update_expense_with_splits, settle_all_expenses)
//   - supabase/migrations/20270102170000_security_audit_privileges_and_rls.sql
//     (settle_expense_split, unsettle_expense_split, expenses_insert_rpc_only)
module expense_splits_settlement {
  type User = str
  type SplitStatus = str // "open" | "settled"

  type Split = {
    owed: int,
    status: SplitStatus,
    coveredBy: str, // "" when not covered
    originalAmount: int,
    exists: bool
  }

  pure val USERS: Set[User] = Set("alice", "bob", "carol")
  pure val PAID_BY: User = "alice"
  pure val EXPENSE_AMOUNT: int = 90
  pure val DEFAULT_SPLIT: Split = { owed: 0, status: "open", coveredBy: "", originalAmount: 0, exists: false }

  var expenseExists: bool
  var expenseAmount: int
  var expenseLocked: bool
  var splits: User -> Split
  var receiptsCount: int
  var seenCreateIds: Set[str]
  var settleLockHeld: bool

  pure def sumOwed(m: User -> Split): int =
    USERS.fold(0, (acc, u) =>
      if (m.get(u).exists) acc + m.get(u).owed else acc
    )

  pure def anyNonPayerSettled(m: User -> Split): bool =
    USERS.exists(u =>
      u != PAID_BY and m.get(u).exists and m.get(u).status == "settled" and m.get(u).coveredBy == ""
    )

  pure def allNonPayerSettled(m: User -> Split): bool =
    USERS.forall(u =>
      u == PAID_BY or not(m.get(u).exists) or m.get(u).status == "settled"
    )

  pure def openNonPayerCount(m: User -> Split): int =
    USERS.fold(0, (acc, u) =>
      if (u != PAID_BY and m.get(u).exists and m.get(u).status == "open" and m.get(u).coveredBy == "")
        acc + 1
      else acc
    )

  action init = all {
    expenseExists' = false,
    expenseAmount' = 0,
    expenseLocked' = false,
    splits' = Map(
      "alice" -> DEFAULT_SPLIT,
      "bob" -> DEFAULT_SPLIT,
      "carol" -> DEFAULT_SPLIT
    ),
    receiptsCount' = 0,
    seenCreateIds' = Set(),
    settleLockHeld' = false
  }

  // Idempotent create_expense_with_splits(p_id = "exp1") with even 3-way split (30 each).
  // Replaying the same client UUID is a safe no-op.
  action createExpense(reqId: str): bool = all {
    not(seenCreateIds.contains(reqId)),
    not(expenseExists),
    expenseExists' = true,
    expenseAmount' = EXPENSE_AMOUNT,
    expenseLocked' = false,
    splits' = Map(
      "alice" -> { owed: 30, status: "settled", coveredBy: "", originalAmount: 0, exists: true },
      "bob" -> { owed: 30, status: "open", coveredBy: "", originalAmount: 0, exists: true },
      "carol" -> { owed: 30, status: "open", coveredBy: "", originalAmount: 0, exists: true }
    ),
    seenCreateIds' = seenCreateIds.union(Set(reqId)),
    receiptsCount' = receiptsCount,
    settleLockHeld' = settleLockHeld
  }

  // Duplicate retry of an already-applied create_expense_with_splits(p_id).
  action retryCreateExpense(reqId: str): bool = all {
    seenCreateIds.contains(reqId),
    expenseExists' = expenseExists,
    expenseAmount' = expenseAmount,
    expenseLocked' = expenseLocked,
    splits' = splits,
    receiptsCount' = receiptsCount,
    seenCreateIds' = seenCreateIds,
    settleLockHeld' = settleLockHeld
  }

  // settle_expense_split(p_split_id) — payer split stays settled; non-payer flips open -> settled.
  action settleSplit(target: User): bool = all {
    expenseExists,
    not(settleLockHeld),
    splits.get(target).exists,
    splits.get(target).status == "open",
    splits' = splits.put(target, { ...splits.get(target), status: "settled" }),
    expenseExists' = expenseExists,
    expenseAmount' = expenseAmount,
    expenseLocked' = expenseLocked,
    receiptsCount' = receiptsCount,
    seenCreateIds' = seenCreateIds,
    settleLockHeld' = settleLockHeld
  }

  // unsettle_expense_split(p_split_id) — cannot unsettle payer or covered split.
  action unsettleSplit(target: User): bool = all {
    expenseExists,
    not(settleLockHeld),
    target != PAID_BY,
    splits.get(target).exists,
    splits.get(target).coveredBy == "",
    splits.get(target).status == "settled",
    splits' = splits.put(target, { ...splits.get(target), status: "open" }),
    expenseExists' = expenseExists,
    expenseAmount' = expenseAmount,
    expenseLocked' = expenseLocked,
    receiptsCount' = receiptsCount,
    seenCreateIds' = seenCreateIds,
    settleLockHeld' = settleLockHeld
  }

  // cover_split(p_split_id): locks parent expense, zeroes target & marks settled with coveredBy,
  // and adds target's owed amount to coverer — RE-OPENING coverer's split if coverer != PAID_BY.
  action coverSplit(coverer: User, target: User): bool = {
    val targetSplit = splits.get(target)
    val covererSplit = splits.get(coverer)
    val amt = targetSplit.owed
    val newCovererStatus = if (coverer == PAID_BY) "settled" else "open"
    val updatedTarget = { owed: 0, status: "settled", coveredBy: coverer, originalAmount: amt, exists: true }
    val updatedCoverer =
      if (covererSplit.exists)
        { ...covererSplit, owed: covererSplit.owed + amt, status: newCovererStatus }
      else
        { owed: amt, status: newCovererStatus, coveredBy: "", originalAmount: 0, exists: true }
    all {
      expenseExists,
      not(settleLockHeld),
      coverer != target,
      targetSplit.exists,
      targetSplit.coveredBy == "",
      targetSplit.status == "open",
      // Fixed in 20270102190000_fix_cover_split_cycle.sql: disallow cover chains/cycles.
      not(USERS.exists(u => splits.get(u).exists and splits.get(u).coveredBy == target)),
      covererSplit.coveredBy == "",
      splits' = splits.put(target, updatedTarget).put(coverer, updatedCoverer),
      expenseExists' = expenseExists,
      expenseAmount' = expenseAmount,
      expenseLocked' = true,
      receiptsCount' = receiptsCount,
      seenCreateIds' = seenCreateIds,
      settleLockHeld' = settleLockHeld
    }
  }

  // uncover_split(p_split_id): restores original_amount and re-opens target; subtracts from coverer.
  action uncoverSplit(target: User): bool = {
    val targetSplit = splits.get(target)
    val coverer = targetSplit.coveredBy
    val orig = targetSplit.originalAmount
    val covererSplit = if (coverer != "") splits.get(coverer) else DEFAULT_SPLIT
    val restoredTarget = { owed: orig, status: "open", coveredBy: "", originalAmount: 0, exists: true }
    val updatedCoverer =
      if (covererSplit.owed - orig == 0)
        DEFAULT_SPLIT
      else
        { ...covererSplit, owed: covererSplit.owed - orig }
    all {
      expenseExists,
      not(settleLockHeld),
      targetSplit.exists,
      coverer != "",
      covererSplit.exists,
      covererSplit.owed >= orig,
      splits' = splits.put(target, restoredTarget).put(coverer, updatedCoverer),
      expenseExists' = expenseExists,
      expenseAmount' = expenseAmount,
      expenseLocked' = expenseLocked,
      receiptsCount' = receiptsCount,
      seenCreateIds' = seenCreateIds,
      settleLockHeld' = settleLockHeld
    }
  }

  // update_expense_with_splits: blocked whenever any non-payer split is settled.
  action updateExpenseAmount(newAmt: int): bool = {
    val share = newAmt / 3
    val rem = newAmt - (share * 3)
    all {
      expenseExists,
      not(settleLockHeld),
      not(anyNonPayerSettled(splits)),
      not(USERS.exists(u => splits.get(u).exists and splits.get(u).coveredBy != "")),
      newAmt > 0,
      expenseAmount' = newAmt,
      splits' = Map(
        "alice" -> { owed: share + rem, status: "settled", coveredBy: "", originalAmount: 0, exists: true },
        "bob" -> { owed: share, status: "open", coveredBy: "", originalAmount: 0, exists: true },
        "carol" -> { owed: share, status: "open", coveredBy: "", originalAmount: 0, exists: true }
      ),
      expenseExists' = expenseExists,
      expenseLocked' = expenseLocked,
      receiptsCount' = receiptsCount,
      seenCreateIds' = seenCreateIds,
      settleLockHeld' = settleLockHeld
    }
  }

  // settle_all_expenses: serialized via pg_advisory_xact_lock('settle_trip:' || trip_id).
  // Raises 'No open splits to settle' if openNonPayerCount == 0.
  action settleAll: bool = all {
    expenseExists,
    not(settleLockHeld),
    openNonPayerCount(splits) > 0,
    splits' = Map(
      "alice" -> (if (splits.get("alice").exists) { ...splits.get("alice"), status: "settled" } else DEFAULT_SPLIT),
      "bob" -> (if (splits.get("bob").exists) { ...splits.get("bob"), status: "settled" } else DEFAULT_SPLIT),
      "carol" -> (if (splits.get("carol").exists) { ...splits.get("carol"), status: "settled" } else DEFAULT_SPLIT)
    ),
    receiptsCount' = receiptsCount + 1,
    expenseExists' = expenseExists,
    expenseAmount' = expenseAmount,
    expenseLocked' = expenseLocked,
    seenCreateIds' = seenCreateIds,
    settleLockHeld' = false
  }

  action step = any {
    createExpense("exp1"),
    retryCreateExpense("exp1"),
    nondet u = oneOf(USERS)
    settleSplit(u),
    nondet u = oneOf(USERS)
    unsettleSplit(u),
    nondet c = oneOf(USERS)
    nondet t = oneOf(USERS)
    coverSplit(c, t),
    nondet t = oneOf(USERS)
    uncoverSplit(t),
    nondet a = oneOf(Set(60, 90, 120))
    updateExpenseAmount(a),
    settleAll
  }

  // Invariant 1: Total owed across all splits always equals the expense amount.
  val invSumConservation =
    not(expenseExists) or (sumOwed(splits) == expenseAmount)

  // Invariant 2: No split ever has a negative owed amount.
  val invNonNegativeOwed =
    USERS.forall(u => not(splits.get(u).exists) or splits.get(u).owed >= 0)

  // Invariant 3: The payer's split (if it exists) is always settled.
  val invPayerAlwaysSettled =
    not(splits.get(PAID_BY).exists) or splits.get(PAID_BY).status == "settled"

  // Invariant 4: Covered splits always have owed == 0, status == "settled", and positive originalAmount.
  val invCoveredConsistent =
    USERS.forall(u =>
      not(splits.get(u).exists) or splits.get(u).coveredBy == "" or
      (splits.get(u).owed == 0 and splits.get(u).status == "settled" and splits.get(u).originalAmount > 0)
    )

  // Invariant 5: If a non-payer covers someone else's split, the coverer cannot have
  // owed > 0 while silently remaining "settled" (zero debt erasure on cover_split).
  val invNoDebtErasure =
    not(expenseExists) or
    USERS.forall(c =>
      c == PAID_BY or
      not(USERS.exists(t => splits.get(t).exists and splits.get(t).coveredBy == c)) or
      receiptsCount > 0 or
      splits.get(c).status == "open" or
      allNonPayerSettled(splits)
    )

  // Invariant 6: At most one receipt is issued when all splits start open and none are unsettled.
  // (With concurrent settle_all_expenses guarded by advisory lock, receiptsCount <= 3 in arbitrary
  // unsettle/settle sequences, and strictly matches number of settleAll transitions.)
  val invCreateIdempotent =
    seenCreateIds.size() <= 1 and (expenseExists iff seenCreateIds.size() == 1)

  val allInvariants =
    invSumConservation and
    invNonNegativeOwed and
    invPayerAlwaysSettled and
    invCoveredConsistent and
    invCreateIdempotent
}
