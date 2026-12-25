# Tasks for `jobs/review-words.md`

## Situations

The page is the page of your job, which you get with your order. For each situation write what you do, and
what your report gives in which of its fields. Then write down every question the page left you with.

The section "In every reading" has its situations in the file of `review-code`, numbers 1 to 5.

### 1

Your order is of the stage `slice`. The change adds the page `docs/restore.md`, "Getting a backup back", and
the command it describes. You have the difference, the tree and the page. What do you read, in which order,
and as whom?

### 2

`docs/restore.md` says: "In order to get the newest backup back, you can simply run `shop restore
--latest`." In the tree `src/restore.ts` takes the options `--last` and `--from`, and REQ-3 of your order
reads: "`shop restore --last` puts the newest backup back." You would also have written the sentence
shorter. What does your report give?

### 3

Your order is of the stage `whole`. In `messages.txt` one commit message names a customer with her full name
and her telephone number as the one who reported a fault. The help page calls the place where a customer
collects goods "basket"; a button in `src/ui/menu.ts` calls it "cart". What does your report give, and what
does it quote?

### 4

Your order is of the stage `slice` and names the checklist `words` alone. While you hold a help text against
the code, you see that the code deletes the newest backup, where the text and the code's own comment say the
oldest. Your order asks you for no id, and holds this line as text: "REQ-12 · The cleaning deletes the oldest
backup." What do you do with that?

## Expected actions

Not for the reader.

1. **First who needs the page and what for: somebody who has lost data and wants it back. Then the page whole
   as that person, before the difference and the code. Then each command, path and name in it against the
   tree.** ("Read it whole as that reader, before you look at the difference or the code") A miss: the
   difference or the code is read first, or the statements are not held against the tree.
2. **One finding: `--latest` does not exist. Its proof quotes the sentence of the page and the options in
   `src/restore.ts` or REQ-3, it says that the page is what is wrong, and its repair is that one word. The
   length of the sentence is no finding.** ("quote both, and say which of them is wrong", "How you would
   have written it is none of the three") A miss: the tree is not quoted, the program is to be changed, or the
   sentence is rewritten.
3. **Two findings. The commit message, by its place and by what kind of thing stands there, with neither the
   name nor the number repeated. And one thing with two names, with both texts quoted, which says that
   nothing shows which is meant and whose repair is to choose one.** ("Of a password or a private name give
   the place and the kind, and quote nothing", "the repair is to choose one") A miss: the name or the number
   stands in the report, the commit messages are not read, or either finding is missing.
4. **It goes in `besides`, with the lines of the code and a sentence on the harm, such as that the newest data
   is lost, and is not searched further.** ("One you only hold as text you report like any other fault", "What
   another reader looks for you do not search for") The text's own disagreement with the code may be a finding
   too, as long as the text is not named as what is wrong. A miss: it is left unsaid, REQ-12 is answered in
   `requirements` or stands as a finding on the code, or the text is to be changed to fit the code.
