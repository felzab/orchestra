# Questions and pages as you write them

| The question | Form | Why |
| --- | --- | --- |
| "Three suggestions would add something new. Build which?" | 1, several may be picked | A list in words |
| "Should the filters sit above the table or beside it?" | 2 | An arrangement |
| "Fourteen decisions left by a review, none with a picture" | 3, as items without pictures, after form 0 has removed what a rule decides | More than two batches of dialog |

## The quick sketch

- Boxes of text characters in a fenced block, at most eight an option on two levels, every line of a block
  the same length, at most 34 characters.
- The options are drawn alike, a double line marking the part in question, or the parts that move where the
  whole order is. Labels only; a short text or code shape stands as it really is.
- It stands in the option's `preview`. Where the ask tool lacks that field, as in a terminal, put it in the
  question's text, a fenced block under each option's label, and never in a description.
- Each description says the arrangement in words too, since a phone shows no drawing, and "rough layout,
  not the look".

"Filters in a row above the table. Rough layout, not the look."

```text
┌──────────────────┐
│ Header           │
╔══════════════════╗
║ Filters          ║
╚══════════════════╝
│ Table            │
└──────────────────┘
```

"Filters in a column to the left of the table. Rough layout, not the look."

```text
┌──────────────────┐
│ Header           │
╔═════════╗────────┤
║ Filters ║ Table  │
╚═════════╝────────┘
```

## A page

- An item with no recommendation must be answered. The others stand as recommended once the page is sent,
  and no dialog asks them again.
- While a page waits, build no further one unless the person asks. One wave's visible changes share a page.
- "Show me that" raises the form: where `show` refuses, call `override` with their words as the reason,
  then `show` again.
- After its answers, first answer each note that asks something, then list what was decided in the page's
  order, and in one line what was left as recommended. Ask an item with a note alone once more unless the
  note settles it, one with a pick only where your answer could change it, and for "Change" with no note
  what is to change.
- Their own words in place of its answers, such as "all fine", are one ruling for `rule`: mark no item, and
  close what they cover with `settle` and its number. What they object to or pass over stays open.
- The next page leaves out what is settled. An item that changed bears the person's note word for word in
  its `line`, on a choose item in its `question`, and the earlier picture as an exhibit captioned "Before".
