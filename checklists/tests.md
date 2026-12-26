---
applies: ["**", "!**/*.md", "!**/*.mdx", "!**/*.txt", "!**/*.rst", "!**/*.adoc", "!**/*.doc", "!**/*.docx", "!**/*.docm", "!**/*.odt", "!**/*.pdf", "!**/*.ppt", "!**/*.pptx", "!**/*.pptm", "!**/*.odp"]
perspective: [proof]
---

# tests

Can each new or changed test fail, does it hold something nothing else holds, and does one reach each
added behaviour?

1. Which line of the code under test, once broken, turns it red? (C13)
2. Does it compare a thing to its own definition, or assert a constant or a text that nothing executed?
   (C13)
3. Does it run the project's real code, and replace only what the project does not own, such as the
   network, the clock, the storage or the platform? (C13)
4. Does a stand-in answer as the real thing does, failures included? (C13)
5. Does it check the behaviour its name states, or only that something ran? (C13)
6. Does it depend on order, time, a shared resource or what another case left behind? (G8)
7. Was it made to ask less so that it passes, as by a raised timeout or tolerance, a skipped case or a new
   expected value? (C3)
8. Does a guard or a lint rule match the violation in every spelling the tree uses? (G8)
9. Does an old case still assert what the change replaced? (M9)
10. Which added behaviour would break unnoticed, with no case that reaches it? (G8)
11. Which test here holds nothing of its own, because another test, the types or the tool itself holds it
    already? Ask it over all tests of the change together. (C13)
12. What harm would reach a user once the case is gone, and on what evidence is it likely here? (G2)
13. Could cases that differ only in data be one case over a list, or keep only the edge values? (C13)
14. Which of the test files the change touches takes the most seconds, by the runner's own report, and what
    would be lost by cutting it? (G2)

Each case to remove or to merge is a finding of its own, of the class `minor`, which names what holds the
same.

Not its business: whether the tested behaviour is right (`logic`, `data`, `security`, `contract`), a
test's helper or fixture (`essential`).
