---
applies: declared
perspective: [proof]
---

# cost

What does one event on this path cost in time, memory or tokens, and how often is it paid?

Reading only names suspects, so each answer is a measurement.

1. Which changed code runs for each request, event, file or tool call, and how often in a session? (M3)
2. What does it cost at the commit the change starts from and at its tip, with what else ran? (M3)
3. Does it do work on every event that only a rare case needs? (G2)
4. Does its work grow faster than its input, as a loop inside a loop or a read for each item does? (G1)
5. Does it start a process, load a module or read a file on each event that it could hold once? (G1)
6. Does its output grow with the data, so that every reader pays to read it? (G1)
7. Is a gain that lies within the spread of the runs reported as no gain? (W3)

Not its business: whether the path is correct (`logic`), whether it should exist (`essential`).
