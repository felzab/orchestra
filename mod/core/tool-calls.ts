// What orchestra reads of a call of Claude Code's own tools, the same at `tool.call` and at `tool.check`.

/** A call of one of the tools for files, on the one file or folder it names. */
export interface FileCall {
  readonly tool: string
  /** As it was given, which may be relative to the caller's folder. */
  readonly path: string
  /** Whether the tool changes the file. */
  readonly isWrite: boolean
  /** `null` for the coordinator's own call. */
  readonly agentId: string | null
}

export interface ShellCall {
  readonly tool: 'Bash' | 'PowerShell'
  readonly command: string
  /** Whether Claude Code reports the command as one that only reads. It says so at `tool.check` and for `Bash` alone. */
  readonly isReadOnly: boolean
  /** Whether the call asks to run outside the person's sandbox. */
  readonly leavesSandbox: boolean
  /** `null` for the coordinator's own call. */
  readonly agentId: string | null
}

/** Each tool for files, with the field that holds its path and whether it changes the file. */
const fileTools: Readonly<Record<string, { readonly field: string; readonly isWrite: boolean }>> = {
  Read: { field: 'file_path', isWrite: false },
  Grep: { field: 'path', isWrite: false },
  Edit: { field: 'file_path', isWrite: true },
  Write: { field: 'file_path', isWrite: true },
  NotebookEdit: { field: 'notebook_path', isWrite: true },
}

const fieldsOf = (input: unknown): Partial<Record<string, unknown>> =>
  typeof input === 'object' && input !== null ? input : {}

/** The call as one of a tool for files, or `null` for any other tool and for a call that names no path. */
export function fileCallOf(tool: string, input: unknown, agentId?: string): FileCall | null {
  const known = Object.hasOwn(fileTools, tool) ? fileTools[tool] : undefined
  const path = known === undefined ? undefined : fieldsOf(input)[known.field]
  if (known === undefined || typeof path !== 'string') return null
  return { tool, path, isWrite: known.isWrite, agentId: agentId ?? null }
}

/** A `Glob` as a read of the folder it names, or `null` for any other tool and where its pattern can leave that folder. */
export function globCallOf(tool: string, input: unknown, agentId?: string): FileCall | null {
  const { path, pattern } = fieldsOf(input)
  if (tool !== 'Glob' || typeof path !== 'string' || typeof pattern !== 'string') return null
  if (/^(?:[\\/]|[A-Za-z]:)/.test(pattern) || pattern.includes('..')) return null
  return { tool, path, isWrite: false, agentId: agentId ?? null }
}

/** The call as one of a shell, or `null` for any other tool. */
export function shellCallOf(tool: string, input: unknown, agentId?: string, isReadOnly = false): ShellCall | null {
  const { command, dangerouslyDisableSandbox } = fieldsOf(input)
  if ((tool !== 'Bash' && tool !== 'PowerShell') || typeof command !== 'string') return null
  return { tool, command, isReadOnly, leavesSandbox: dangerouslyDisableSandbox === true, agentId: agentId ?? null }
}
