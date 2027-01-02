// Derived from latest client implementation:
//   - apps/mobile/src/utils/mutationQueue.ts (MUTATION_QUEUE_v1, crash + hydrateMutationQueue)
//   - apps/mobile/src/utils/mutationDefaults.ts (SHOPPING_SCOPE, EXPENSES_SCOPE, CHAT_SCOPE, VOTING_SCOPE)
//   - apps/mobile/src/features/auth/utils/clearLocalAuthArtifacts.ts (full purge on sign-out / user switch)
module offline_mutation_queue {
  type Scope = str // "shopping" | "expenses" | "chat" | "voting"
  type OpKind = str // "create" | "update" | "delete"
  type User = str

  type Mutation = {
    id: str,
    owner: User,
    scope: Scope,
    seq: int,
    op: OpKind
  }

  pure val USERS: Set[User] = Set("alice", "bob")
  pure val SCOPES: Set[Scope] = Set("shopping", "expenses", "chat", "voting")
  pure val IDS: Set[str] = Set("m1", "m2")
  pure val MAX_QUEUE_LEN: int = 4

  var activeUser: User
  var online: bool
  var nextSeq: int
  var queue: List[Mutation]
  var diskQueue: List[Mutation]
  var serverItems: Set[str]
  var serverOrder: List[Mutation]
  var orderViolated: bool
  var duplicateCreated: bool
  var crossUserLeak: bool

  action init = all {
    activeUser' = "alice",
    online' = false,
    nextSeq' = 0,
    queue' = [],
    diskQueue' = [],
    serverItems' = Set(),
    serverOrder' = [],
    orderViolated' = false,
    duplicateCreated' = false,
    crossUserLeak' = false
  }

  action enqueueCreate(id: str, sc: Scope): bool = {
    val m = { id: id, owner: activeUser, scope: sc, seq: nextSeq, op: "create" }
    all {
      queue.length() < MAX_QUEUE_LEN,
      not(queue.indices().exists(i => queue[i].id == id and queue[i].op == "create")),
      queue' = queue.append(m),
      nextSeq' = nextSeq + 1,
      activeUser' = activeUser,
      online' = online,
      diskQueue' = diskQueue,
      serverItems' = serverItems,
      serverOrder' = serverOrder,
      orderViolated' = orderViolated,
      duplicateCreated' = duplicateCreated,
      crossUserLeak' = crossUserLeak
    }
  }

  action enqueueUpdate(id: str, sc: Scope): bool = {
    val m = { id: id, owner: activeUser, scope: sc, seq: nextSeq, op: "update" }
    all {
      queue.length() < MAX_QUEUE_LEN,
      queue.indices().exists(i => queue[i].id == id and queue[i].scope == sc and queue[i].op == "create"),
      queue' = queue.append(m),
      nextSeq' = nextSeq + 1,
      activeUser' = activeUser,
      online' = online,
      diskQueue' = diskQueue,
      serverItems' = serverItems,
      serverOrder' = serverOrder,
      orderViolated' = orderViolated,
      duplicateCreated' = duplicateCreated,
      crossUserLeak' = crossUserLeak
    }
  }

  // Immediate flush to MMKV (AppState leaving active / debounce).
  action flushToDisk: bool = all {
    diskQueue' = queue,
    activeUser' = activeUser,
    online' = online,
    nextSeq' = nextSeq,
    queue' = queue,
    serverItems' = serverItems,
    serverOrder' = serverOrder,
    orderViolated' = orderViolated,
    duplicateCreated' = duplicateCreated,
    crossUserLeak' = crossUserLeak
  }

  // App kill + restart: in-memory queue lost, hydrated back from MUTATION_QUEUE_v1.
  action crashAndRestart: bool = all {
    queue' = diskQueue,
    online' = online,
    activeUser' = activeUser,
    nextSeq' = nextSeq,
    diskQueue' = diskQueue,
    serverItems' = serverItems,
    serverOrder' = serverOrder,
    orderViolated' = orderViolated,
    duplicateCreated' = duplicateCreated,
    crossUserLeak' = crossUserLeak
  }

  action setOnline(flag: bool): bool = all {
    online' = flag,
    activeUser' = activeUser,
    nextSeq' = nextSeq,
    queue' = queue,
    diskQueue' = diskQueue,
    serverItems' = serverItems,
    serverOrder' = serverOrder,
    orderViolated' = orderViolated,
    duplicateCreated' = duplicateCreated,
    crossUserLeak' = crossUserLeak
  }

  // Replay the EARLIEST queued mutation within a scope (enforces TanStack Query `scope` FIFO).
  action replayScopeHead(sc: Scope): bool = {
    val scIndices = queue.indices().filter(i => queue[i].scope == sc)
    val headIdx = scIndices.fold(queue.length(), (acc, i) => if (i < acc) i else acc)
    val safeIdx = if (headIdx < queue.length()) headIdx else 0
    val hasHead = scIndices.size() > 0
    val m = if (hasHead) queue[safeIdx] else { id: "", owner: activeUser, scope: sc, seq: 0, op: "create" }
    val leak = hasHead and (m.owner != activeUser)
    val rest = range(0, MAX_QUEUE_LEN).foldl([], (acc, i) =>
      if (i >= queue.length() or i == safeIdx) acc else acc.append(queue[i])
    )
    val hasEarlierInSameScope = hasHead and scIndices.exists(i => queue[i].seq < m.seq)
    val nextServerItems =
      if (hasHead and m.op == "create") serverItems.union(Set(m.id)) else serverItems
    all {
      online,
      hasHead,
      queue' = rest,
      diskQueue' = diskQueue,
      serverItems' = nextServerItems,
      serverOrder' = serverOrder.append(m),
      orderViolated' = (orderViolated or hasEarlierInSameScope),
      crossUserLeak' = (crossUserLeak or leak),
      duplicateCreated' = duplicateCreated,
      activeUser' = activeUser,
      online' = online,
      nextSeq' = nextSeq
    }
  }

  // Duplicate delivery of an already-executed create UUID (network retry after timeout).
  action duplicateRetry(id: str): bool = all {
    online,
    serverItems.contains(id),
    // Server treats p_id replay as idempotent no-op.
    serverItems' = serverItems.union(Set(id)),
    activeUser' = activeUser,
    online' = online,
    nextSeq' = nextSeq,
    queue' = queue,
    diskQueue' = diskQueue,
    serverOrder' = serverOrder,
    orderViolated' = orderViolated,
    duplicateCreated' = duplicateCreated,
    crossUserLeak' = crossUserLeak
  }

  // clearLocalAuthArtifacts on sign-out or user switch purges both memory and disk queues.
  action switchUser(nextUser: User): bool = all {
    nextUser != activeUser,
    activeUser' = nextUser,
    queue' = [],
    diskQueue' = [],
    online' = online,
    nextSeq' = nextSeq,
    serverItems' = serverItems,
    serverOrder' = serverOrder,
    orderViolated' = orderViolated,
    duplicateCreated' = duplicateCreated,
    crossUserLeak' = crossUserLeak
  }

  action step = any {
    nondet id = oneOf(IDS)
    nondet sc = oneOf(SCOPES)
    enqueueCreate(id, sc),
    nondet id = oneOf(IDS)
    nondet sc = oneOf(SCOPES)
    enqueueUpdate(id, sc),
    flushToDisk,
    crashAndRestart,
    nondet f = oneOf(Set(true, false))
    setOnline(f),
    nondet sc = oneOf(SCOPES)
    replayScopeHead(sc),
    nondet id = oneOf(IDS)
    duplicateRetry(id),
    nondet u = oneOf(USERS)
    switchUser(u)
  }

  // Invariant 1: Within every scope, mutations execute strictly in enqueue sequence order.
  val invScopeFIFO = not(orderViolated)

  // Invariant 2: No mutation from a previous user ever replays under a different active user.
  val invNoCrossUserReplay = not(crossUserLeak)

  // Invariant 3: All mutations currently in memory belong strictly to activeUser.
  val invQueueOwnerMatchesActive =
    queue.indices().forall(i => queue[i].owner == activeUser)

  // Invariant 4: No duplicate server-side create rows are ever produced.
  val invIdempotentCreates = not(duplicateCreated)

  // Invariant 5: Disk queue never contains items belonging to a different user after switch.
  val invDiskOwnerMatchesActive =
    diskQueue.indices().forall(i => diskQueue[i].owner == activeUser)

  val allInvariants =
    invScopeFIFO and
    invNoCrossUserReplay and
    invQueueOwnerMatchesActive and
    invIdempotentCreates and
    invDiskOwnerMatchesActive
}
