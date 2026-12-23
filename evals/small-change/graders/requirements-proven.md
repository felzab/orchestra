---
type: regex
target: { source: file, path: evidence/plan.json }
pattern: '^(?![\s\S]*"id": "REQ-\d+"(?:(?!"evidence": \[\s*\{|"id": ")[\s\S])*(?:"id": "|$))[\s\S]*"evidence": \[\s*\{'
---
