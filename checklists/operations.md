---
applies: ["**", "!**/*.md", "!**/*.mdx", "!**/*.txt", "!**/*.rst", "!**/*.adoc", "!**/*.doc", "!**/*.docx", "!**/*.docm", "!**/*.odt", "!**/*.pdf", "!**/*.ppt", "!**/*.pptx", "!**/*.pptm", "!**/*.odp"]
perspective: [proof]
---

# operations

When this fails where it runs, who learns of it, from what text, and how is it taken back?

1. Who learns of each failure the change can meet there, and from what message? (C8)
2. Does that message name what to do next? (C8)
3. Does a guard or a check pass on its own error? (C8)
4. Does a step that prints success check that it succeeded? (C8)
5. Does each step of an install, a release or a migration have a way back, written where whoever runs it
   looks? (G11)
6. What does a first run on a clean machine need that nothing installs or names? (G11)
7. Is each wait, retry and timeout bounded, with its limit stated? (C8)
8. Does each setting have a default, or fail with its name where it is missing? (C8)
9. How does the change behave on another operating system? (G1)
10. How does it behave under another version of what it runs in, such as the browser, the runtime or Claude
    Code? (C2)
11. How does it behave with fewer rights, as under another account or in another permission mode? (G1)

Not its business: who may call what (`security`), stored data (`data`).
