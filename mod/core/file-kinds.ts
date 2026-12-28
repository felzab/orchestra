// What kind of file a path names, told by its name alone.

export const isCode = (path: string): boolean => !isReaderText(path)
/** Whether the file holds tests, by the names that their runners look for, such as `tests/till.ts`, `till.test.js`, `test_till.py` or `TillTest.java`. */
export const isTest = (path: string): boolean => isCode(path) && /(?:^|[/._-])(?:tests?|specs?|__tests__)[/._-]|[a-z](?:Tests?|Spec)\.\w+$/.test(path)
export const isPdf = (path: string): boolean => /\.pdf$/i.test(path)
export const isOffice = (path: string): boolean => /\.(docx?|docm|odt|xlsx?|xlsm|ods|pptx?|pptm|odp)$/i.test(path)

/** Whether a path is text for readers, which gets the writing page and not the coding one. */
export const isReaderText = (path: string): boolean => /\.(md|mdx|txt|rst|adoc|docx?|docm|odt|pdf|pptx?|pptm|odp)$/i.test(path)

/** Whether a program wrote the file to fix the versions of packages, so that its lines say nothing of the size of a work. */
export const isLockFile = (path: string): boolean =>
  /(?:^|\/)(?:[^/]*[.-]lock(?:\.(?:json|ya?ml))?|bun\.lockb|npm-shrinkwrap\.json|gradle\.lockfile|go\.sum|Package\.resolved)$/.test(path)
