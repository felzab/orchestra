// Why a shell command is refused before it runs, and how to write it right. None quotes the command, which can hold a secret.

export const guardTexts = {
  python:
    'Python with nothing to run waits for a keyboard, and nobody types here: give it a script file, or the code behind -c',
  backtick:
    "Inside double quotes, and in a heredoc whose delimiter is not quoted, the shell runs what stands between backticks: write literal text in single quotes or through a file, and a command's output as $(...)",
  environment:
    'This prints every environment variable, and keys and passwords can be among them: read the one you need by its name',
  reset:
    '"git reset --hard" throws away every change to the files that is in no Git commit yet, and with an older commit named it also takes the newer Git commits off the branch. Whether that may go is for the person to decide',
  restore:
    'This throws away the changes to the files here that are in no Git commit yet, and whether they may go is for the person to decide',
  clean:
    '"git clean" deletes the files Git does not track, which no Git commit can bring back, and whether they may go is for the person to decide',
  push: "A forced push replaces what stands on the remote, the project's copy on GitHub or another host. Git commits that are only there are lost. Whether they may go is for the person to decide",
}
