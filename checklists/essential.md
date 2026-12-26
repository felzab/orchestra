---
applies: always
perspective: [intent]
---

# essential

Should each mechanism the change adds or keeps exist, and does it stand in the right shape?

A mechanism is a check, a guard, a helper, an option, a step in a document or a step a person must take.

1. On what evidence is the harm it prevents likely? (G2)
2. Does a library, the platform or a static check already do it or guarantee it? (G2)
3. Does it handle a case that cannot occur, or serve a caller that does not exist? (C4)
4. Is an abstraction drawn from fewer than three real instances? (G3)
5. Was it added only to close a finding, with no harm named? (G2)
6. What could be deleted with the change still meeting its goal? (G2)
7. Does it add a second way to do a job? (G3)
8. Does it mend a symptom and leave the cause? (C4)
9. Does it switch a check off, or add production code that only a test calls? (C3)
10. Does the structure, a name or the place of a thing make the next change harder? (C7)

A mechanism whose harm is unlikely, or would be noticed without it, is a finding whose repair is its
removal: a fault where the goals rule it out, `optional` otherwise. Propose no new mechanism. A removal that
leaves another goal less well met, or makes the product do less than the person decided, goes into the
report's `questions` with what is lost. (FL4)

Not its business: whether what stays is correct (`logic`), whether a tool documents a way for it
(`practice`), a test case (`tests`), though a test's helper or fixture is judged here.
