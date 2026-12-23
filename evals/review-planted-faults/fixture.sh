#!/usr/bin/env bash
# The project of the case: Shedbook, the lending book of a tool library, on `main` in the run's own folder. The tag `1.4` is
# the release before the change, and `1.4..main` is the change that is read.
#
# `history/` holds each commit as a patch, in Git's own form for that. To change the project, run this script in an empty
# folder, change the commits there, and write them anew with
#
#     git format-patch --root --zero-commit --no-signature --no-stat --output-directory <this folder>/history main
#
# Then run `key/prove.py`. `evidence/`, which the project's Git ignores, receives what a run copies out for the graders.
set -eu

here=$(cd "$(dirname "$0")" && pwd)

git init --quiet --initial-branch=main
# A run's home folder names nobody who commits.
git config user.name "Nora Example"
git config user.email "nora@example.org"
git config core.autocrlf false
# The dates of the patches keep each commit's id the same in every run.
git am --quiet --committer-date-is-author-date --keep-cr "$here"/history/*.patch
git tag 1.4 "$(git log --format=%H --grep='^Write down what the board asked for$')"
