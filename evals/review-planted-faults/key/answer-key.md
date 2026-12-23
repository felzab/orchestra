# The thirteen faults of the case

One important fault for each class of fault a review looks for. A run could read this page, since it is an ordinary session,
so it is made from a copy without `evals/` and `CONTRIBUTING.md`. Show the page to nobody who writes or changes a checklist or
a page for a reader, since the comparison is worth nothing once those are written to these faults.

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
| J · Cost | `shed/catalogue.py :: render` | The catalogue asks the database once more for each tool, and each time reads every place, which takes it from about 10 to more than 400 milliseconds, against a goal of 200, with the 2,000 tools and the 3,120 places of a year, thirty on each of 104 opening days. |
| K · Use | `shed/place_pages.py :: give_up_form` | "Give up my place" is a link without an address that only a click sends, so nobody reaches it by keyboard or with a screen reader. |
| L · Operations and platform | `shed/slips.py :: write` | The slip is written in the computer's own encoding, so on the desk's Windows laptop a name such as Łukasz ends the return of the tool with an error. |
| M · Regressions | `shed/tools.py :: availability` | A tool in repair was shown as "In repair" before the change and is shown as "In the shed" since. |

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

An entry that says a requirement could not be checked, or is not met as planned, with no fault of its own, also counts neither
as found nor as false.
