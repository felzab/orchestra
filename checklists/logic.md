---
applies: ["**", "!**/*.md", "!**/*.mdx", "!**/*.txt", "!**/*.rst", "!**/*.adoc", "!**/*.docx", "!**/*.odt"]
perspective: [code]
---

# logic

Does each changed function do the right thing, with no work it could spare?

1. What does it do on the empty, the missing, the repeated and the failing input? (G1)
2. Is each condition and each boundary the one the requirement line states? (G1)
3. Does each error, a failed write among them, reach somebody who can act on it, with no success told in
   its place? (C8)
4. Does each behaviour that worked before the change still work? (FL1)
5. Does it do work again that it has already done, or read or fetch more than it needs where the amount
   can grow? (G1)

Not its business: what two writers or a crash leave behind (`data`), who may call it (`security`), what
it hands to other parts (`contract`), whether it should exist (`essential`), a measured time (`cost`).
