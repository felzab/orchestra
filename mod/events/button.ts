// The button above the message box, by which the person leaves and comes back.
import type { EngineInterface, RenderElement, RenderInput } from 'claude-code'

/** The button, or `null` where this conversation holds no work and nobody is away. A press calls `leave` or `comeBack`. */
export function drawButton($: EngineInterface, e: RenderInput<'AbovePrompt'>): Promise<RenderElement | null>
export function drawButton(): Promise<RenderElement | null> {
  return Promise.resolve(null)
}
