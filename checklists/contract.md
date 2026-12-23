---
applies: ["**", "!**/*.md"]
perspective: [code]
---

# contract

Does each side of a boundary between parts, layers or tools still hold what the other relies on?

1. Is every caller and reader of a changed signature, field, status or exit code changed with it? (C4)
2. Does a consumer rely on what the producer never promised, such as an order, a default or a field? (C2)
3. Is each generated file, such as a client, a schema or a lockfile, made anew from the changed source?
   (M9)
4. Do parts written apart assume the same name, path, unit and encoding? (G3)
5. Does each error keep the shape its handler matches on? (C8)
6. Is a renamed or removed thing still cited, or a changed behaviour described as it was, in code,
   comments, tests or prose? (M9)
7. Does a consumer of the old version keep working, or is the break stated? (FL2)
8. Is a value checked on one side to the range the other side accepts? (C4)
9. Where a rule names the check that enforces it, does the check enforce all of it? (W3)
10. Does each unchanged function the change newly calls do what its name and documentation say, order and
    ties included? (C2)

Not its business: a fault inside one side (`logic`, `data`, `security`), whether the boundary should
exist (`essential`).
