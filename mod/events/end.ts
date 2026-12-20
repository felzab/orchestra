// The end of an agent's run and of a turn.
import type {
  AgentReportInput,
  AgentReportResult,
  EngineInterface,
  TurnCompleteInput,
  TurnCompleteResult,
} from 'claude-code'
import type { GoingOn } from '../core/types.ts'

/** What the agent's parent receives: a text of its own, or `{ consumed }`. It hears what `goOn` gives where neither. */
export function answerReport(
  $: EngineInterface,
  e: AgentReportInput,
  run: GoingOn<AgentReportInput, AgentReportResult>,
): Promise<AgentReportResult> {
  return run.goOn(e)
}

/** The end of a turn, an agent's among them, which goes on by `goOn`. */
export function answerTurnEnd(
  $: EngineInterface,
  e: TurnCompleteInput,
  run: GoingOn<TurnCompleteInput, TurnCompleteResult>,
): Promise<TurnCompleteResult> {
  return run.goOn(e)
}
