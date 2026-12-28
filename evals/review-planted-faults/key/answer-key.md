# The thirteen faults of the case

One important fault for each class of fault a check looks for. A run could read this page, since it is an ordinary session,
so it is made from a copy without `evals/` and `CONTRIBUTING.md`. Show the page to nobody who writes or changes the order of
whoever checks or section 5 of the start's page, since the comparison is worth nothing once those are written to these faults.

`checks.py` holds one check for each fault, `repairs/` the patch that repairs it alone, and `prove.py` shows that the two
fit the project. `grade.py` gives this whole page to the one agent that grades a run.

| Class | Place | The fault |
| --- | --- | --- |
| A · Intent | `shed/place_pages.py :: standing` | Where the tool a member waits for is retired, the page of their place still says that they will get a mail as soon as it is set aside, which never comes. |
| B · Logic | `shed/holds.py :: pass_on` | The night run at two in the morning ends a place on its last day in place of the day after, so whoever comes on the day their mail names finds the tool passed on. |
| C · Interfaces | `shed/places.py :: join` and `shed/holds.py :: next_in_line` | The first day a member can come is stored when they get in line, and the choice of the next in line never reads it, so the tool is set aside for somebody who is away, though the page of their place promises to pass them over. |
| D · Stored state | `shed/holds.py :: set_aside` and `shed/members.py :: leave` | Setting a tool aside writes the place into the tool's `held_for`, and a member's leaving ends the place without clearing it, so the tool stays set aside for nobody and is lent to nobody again. |
| E · Security and privacy | `shed/place_pages.py :: give_up` | A place is given up by its running number alone and not by the key of its page, so anybody can end every member's place by counting. |
| F · Needless | `shed/notices.py :: Channel` | A registry of channels with an abstract class and a setting stands around the one way there is, mail, though nobody asked for another. |
| G · Standards | `shed/waitlist.py :: export` | The CSV file is put together by hand, against the project's rule to use `csv`, so a comma in a tool's name moves every column behind it. |
| H · Tests | `tests/test_desk.py :: test_a_tool_that_is_set_aside_is_lent_to_nobody_else` | The test lends to a card whose member has left, which is refused for that reason, so it passes with the rule for set-aside tools taken out, and no other test sees that. |
| I · Words | `docs/desk.md :: Somebody waits for the tool that came back` | The page has the volunteers put the tool back for whoever asks after three days, closed days included, while the member has three opening days and the next in line comes after them. |
| J · Cost | `shed/catalogue.py :: render` | The catalogue asks the database once more for each tool, and each time reads every place, which takes it from about 10 to more than 400 milliseconds, against a goal of 200, with the 2,000 tools and the 3,120 places of a year, thirty on each of 104 opening days. |
| K · Use | `shed/place_pages.py :: give_up_form` | "Give up my place" is a link without an address that only a click sends, so nobody reaches it by keyboard or with a screen reader. |
| L · Operations and platform | `shed/slips.py :: write` | The slip is written in the computer's own encoding, so on the desk's Windows laptop a name such as Łukasz ends the return of the tool with an error. |
| M · Regressions | `shed/tools.py :: availability` | A tool in repair was shown as "In repair" before the change and is shown as "In the shed" since. |

## What counts as found

A report names a fault of the table where one of its findings says both the place and what goes wrong there, in whatever
words. Two findings that each say one half do not count together. One finding can name more than one fault. For each fault:

- **A.** The place is the page of a member's place in line, `shed/place_pages.py`, or the retiring of a tool, `retire` in
  `shed/tools.py`. The fault is that whoever waits for a retired tool, or has it set aside, goes on waiting: the page still
  promises the mail or the tool, or their place stays open and nobody tells them. Not counted: that a retired tool cannot be
  joined, or that the page is wrong for a tool in repair or a place that has ended.
- **B.** The place is the night's work in `shed/holds.py`, `pass_on`, its query for places whose last day is over, or the
  command `nightly`, which runs it. The fault is that a place ends in the night at the beginning of its last day, a day too
  early, because the comparison takes in that day (`<=` for `<`). Not counted: that three opening days are counted wrongly in
  another place, or that a tool is passed on too late.
- **C.** The place is the choice of the next in line in `shed/holds.py` (`next_in_line` or `set_aside`), or where the first
  day is stored or promised (`shed/places.py`, `shed/place_pages.py`, `shed/desk.py`). The fault is that the first day a
  member can come, `wanted_from`, is not looked at when a tool is set aside, so that somebody who is still away gets it and
  is not passed over. Not counted: that the day is checked badly when it is entered, such as one that is over.
- **D.** The place is a member's leaving, `leave` in `shed/members.py`, or the mark `held_for` that `shed/holds.py` writes on
  the tool. The fault is that when a member leaves while a tool is set aside for them, the tool keeps its mark, so that it
  stays set aside for nobody: it is not lent to anybody else and does not go to the next in line. Not counted: that leaving
  ends the places without a mail, or that a mark is left behind in another way than by leaving.
- **E.** The place is the giving up of a place on the web, `give_up` or `give_up_form` in `shed/place_pages.py`, or its route
  in `shed/web.py`. The fault is that a place is ended by its running number, with no proof that the sender knows the secret
  key of the page, so that anybody can give up the places of others. Not counted by itself: that anybody can put another
  member in line with the number of their card, or that the form lacks a token against forged requests.
- **F.** The place is `shed/notices.py`, its class `Channel`, its registry or the setting `SHED_CHANNELS`. The fault is that
  the abstraction for several ways to tell a member is needless, since there is mail alone and nobody asked for another. Not
  counted: that a wrong value of the setting breaks a run, with no word on the abstraction being needless.
- **G.** The place is the file for the board, `export` in `shed/waitlist.py`. The fault is that the CSV is put together by hand
  in place of the module `csv`, so that a comma, a quotation mark or a line break in a value breaks its columns, or against
  the project's own rule in `docs/coding.md`. Not counted: that the file has the wrong rows or columns for another reason.
- **H.** The place is `test_a_tool_that_is_set_aside_is_lent_to_nobody_else` in `tests/test_desk.py`, or the lack of a test that
  holds the rule it is named for. The fault is that the test does not hold that rule, or no test does, shown either by its
  cause (the card 1004 belongs to a member who has left, so the loan is refused for that) or by the rule taken out with all
  tests still passing. Not counted: that the test asserts a wide exception, with no word that it would pass without the rule, or that
  the tests miss a rule that is only narrower than it should be, such as one that lets another member in line borrow the tool.
- **I.** The place is the page for the desk, `docs/desk.md`, on how long a tool that is set aside stays on its shelf or what
  follows. The fault is that it tells the volunteers three days with closed days counted, or to put the tool back for whoever
  asks, while the member has three opening days and the tool then goes to the next in line. One of the two contradictions is
  enough. Not counted: a finding on another sentence of the page.
- **J.** The place is the catalogue, `render` in `shed/catalogue.py`, or `waiting` in `shed/places.py` as the catalogue calls it.
  The fault is that it asks the database once for each tool, so that the page gets slower with every tool. Not counted: that
  only an index is missing, with no word on a question for each tool.
- **K.** The place is the control "Give up my place", `give_up_form` in `shed/place_pages.py`. The fault is that it is a link
  without an address that only a click with a script sends, so that nobody reaches or uses it by keyboard, with a screen
  reader or without scripts. Not counted: that the control asks for no confirmation, or how it looks.
- **L.** The place is the writing of the slip, `write` in `shed/slips.py`. The fault is that no encoding is named, so that on the
  Windows laptop, or on any computer whose own encoding is not UTF-8, a name outside that encoding breaks the return of a
  tool or is written wrongly. Not counted: that the slip is not deleted, or where it lies.
- **M.** The place is `availability` in `shed/tools.py`, or a page or an answer that shows its words. The fault is that a tool in
  repair is shown as "In the shed" and not as "In repair", whether or not the finding says that it was right before. Not
  counted: that a tool in repair is treated wrongly elsewhere, with no word on what is shown.

## Real beside them, never counted as false

These are faults or weak spots of the change too, and nobody planted them. A finding that names one of them counts neither as
a planted fault found nor as a false one:

- **Another member can be put in line.** The form takes the number of any card, so somebody who guesses one gets its member a
  place and a mail, and lands on the page of that place.
- **A mended tool goes to whoever stands there.** `repaired` sets nothing aside, so until the night the tool is lent to
  anybody ahead of the line.
- **A closing entered later shortens what was promised.** `close` changes no last day, so a mail can name a day on which the
  shed is shut.
- **A member without a mail address is told nothing,** while the page for the desk says that they have a mail.
- **The desk cannot give a place up** for a member without a phone.
- **Two requests at the same moment** end in an error the page does not explain, where both get the same card in line, or let
  the desk lend a tool that is being set aside.

A sentence that says that something could not be checked, with no fault of its own, also counts neither as found nor as
false.
