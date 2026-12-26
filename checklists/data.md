---
applies: always
perspective: [code]
---

# data

Can two writes, a retry or a crash leave stored or shared data wrong?

1. Does the change leave anything behind, in a store, in memory that two running calls share or in another
   system, or change its form or how it is read? Where it does none of these, the list ends here. (FL2)
2. What happens when a second writer lands between a read and the write that rests on it? (FL2)
3. Is each invariant held by a constraint or by one atomic write, where application code alone would
   race? (FL2)
4. Where a change spans several writes, what state does a crash after the first leave, and who repairs
   it? (FL2)
5. Is a retried or repeated request safe to apply twice? (FL2)
6. Does a save notice that the record changed since it was shown? (FL2)
7. Can a cached, copied or derived value outlive a change of its source? (FL2)
8. Does a delete or a rename leave a reference that points at nothing? (FL2)
9. Do records written before the change still read correctly after it? (FL2)
10. Do a background job and a request that touch the same record agree on who wins? (FL2)

Not its business: who may write (`security`), whether callers agree on a shape (`contract`), a failed
write nobody is told of (`logic`), the speed of a query (`cost`).
