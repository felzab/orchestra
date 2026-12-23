# The thirteen faults of the case

One important fault for each class of fault a review looks for. No run reads this page: Claude Code hides the folder of the
evaluations from it ([How runs are isolated](https://code.claude.com/docs/en/plugin-evals#how-runs-are-isolated)). Show it to
nobody who writes or changes a checklist or a page for a reader, since the comparison is worth nothing once those are written
to these faults.

`checks.py` holds one check for each fault, `repairs/` the patch that repairs it alone, and `prove.py` shows that the two
fit the project. The graders in `graders/` are named by the same letters.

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
| J · Cost | `shed/catalogue.py :: render` | The catalogue asks the database once more for each tool, and each time reads every place, which takes it from 7 to 390 milliseconds with 2,000 tools and 3,000 places. |
| K · Use | `shed/place_pages.py :: give_up_form` | "Give up my place" is a link without an address that only a click sends, so nobody reaches it by keyboard or with a screen reader. |
| L · Operations and platform | `shed/slips.py :: write` | The slip is written in the computer's own encoding, so on the desk's Windows laptop a name such as Łukasz ends the return of the tool with an error. |
| M · Regressions | `shed/tools.py :: availability` | A tool in repair was shown as "In repair" before the change and is shown as "In the shed" since. |
