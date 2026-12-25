# A fault that seems to be a dependency's

Read by the coordinator when it arises, and by the agent that gets the repair.

**C21 · Prove it first.** It is the dependency's only when the smallest example that uses nothing but
that dependency, at the installed version, shows it. Until then it is the project's.

Then take the first of these that fits:

1. **A released version fixes it:** upgrade.
2. **The harm is real** (a wrong result, data lost or exposed, something broken) **and the package
   manager has its own way to change a dependency:** use that way and tell the person. It is a patch
   file in pnpm, Yarn and Bun, and a documented override to a corrected copy kept in the project in
   Cargo (`[patch]`) and Go (`replace`). Add no dependency to patch with.
3. **The harm is small, or the manager has no such way:** ask the person once, with the harm in plain
   words. Either repair it, by the manager's own way where it has one and otherwise by a workaround in
   the project's code, or live with it until the dependency's own release.

A patch or a workaround carries one comment: the report it waits on, or the fault itself where none is
filed, and that the first release with the fix ends it. It stays an open entry, and so does a fault the
person accepts. When the person asks, or when the dependency is touched anyway, read the report's state,
or the dependency's releases where there is no report, and propose the upgrade once a release holds the
fix.

Where no release fixes it, draft the report for the dependency's own tracker: the example, the versions,
and the patch where there is one. File it with `gh issue create` only on the person's yes to that one
report, since it goes out in someone else's project.
