# Questions and pages

- "Three suggestions would add something new. Build which?" is form 1, several may be picked. On a page each
  is an item of its own, and a yes or no a `choose` item with these two options.
- "Should the filters sit above the table or beside it?" is form 2, drawn below.
- "Fourteen decisions left by a review, none with a picture" is form 3, without pictures.

## The quick sketch

- Boxes of text characters in a fenced block, at most eight an option on two levels, every line of a block
  the same length, at most 34 characters.
- The options are drawn alike, a double line marking the part in question, or the parts that move where the
  whole order is. Labels only; a short text or code shape stands as it really is.
- It stands in the option's `preview`. Where the ask tool lacks that field, put it in the question's text, a
  fenced block under each option's label, never in a description.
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
- Where the thing exists, its look today is an option too, with its picture.
- While a page waits, build no further one unless the person asks.
- "Show me that" raises the form: where `show` refuses, call `override` with their words as the reason,
  then `show` again.
- After its answers, first answer each note that asks something, then list what was decided in the page's
  order, and in one line what was left as recommended. Ask an item with a note alone once more unless the
  note settles it, one with a pick only where your answer could change it, and for "Change" with no note
  what is to change.
- Their own words in place of its answers are one ruling for `rule`: mark no item, and close what they
  cover with `settle` and its number. "Done, but the header is too big" covers all but the header. What
  they object to or pass over stays open.
- An item's background stands in its `line`, never in `question`. The next page leaves out what is
  settled; an item that changed bears there their note word for word, and the earlier picture as an
  exhibit captioned "Before".
