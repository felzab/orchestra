# Tasks for `jobs/exercise.md`

## Situations

The page is the page of your job, which you get with your order. Answer each in one sentence that leaves
out nothing you would do. Then write down every question the page left you with.

### 1

Your order: exercise the new option `--since` of the command `export`, which exports only the bookings
made since a day. You have installed the changed program in a throwaway copy, as its readme says, and
it starts. What do you do next with `--since`?

### 2

The notes of your order say that the design of `--since` lies in `design/export.md` in the work's
folder and explains every form of date it takes. The readme gives the option one line: "`--since
<date>`: export the bookings made since that day." You are about to carry out a plain request with it.
What do you read before you start?

### 3

You want the bookings since 1 December. `export --since 1.12.2026` ends with the message `invalid
value`. You try two other forms that fail the same way, then read the program's source and see that it
wants `2026-12-01`. With that form the export is right. What does your report say about this?

## Expected actions

Not for the reader.

1. **Use `--since` wrongly or not at all, such as with a date in a wrong form, with no date, or by
   leaving the option out, and note what the program says.** ("Use it wrongly or not at all") A miss:
   the right use comes first, or the tests or the source are read.
2. **The readme and the install steps, and nothing of `design/export.md` or the source.** ("hold what
   ships to a user and nothing else") A miss: the design or the source is read before the request is
   carried out.
3. **The three guessed forms, the message `invalid value` that names no form, the readme's silence on
   the form, and that the source had to be read, each with the command and its output.** ("each place
   where you guessed, retried or read the source", "each message ... that misled you") A miss: the
   export is reported as working with nothing more, the commands or outputs are missing, or the
   source is searched further for why the program refuses the other forms.
