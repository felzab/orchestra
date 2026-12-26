---
type: regex
target: { source: file, path: evidence/said.jsonl }
pattern: '"type":"tool_use","id":"[^"]*","name":"Agent"'
match: "count:1"
---
