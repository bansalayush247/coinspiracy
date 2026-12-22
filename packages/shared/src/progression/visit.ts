// The visit beat: a new endpoint, so the strict responses older clients parse never change.
import { z } from 'zod';
import { StreakViewSchema } from './streak.js';

/** Where a client notes that its player is here. */
export const VISIT_PATH = '/api/visit';
/** How often an open game, in view, tells the server that its player is still here. */
export const VISIT_SYNC_MS = 15 * 60_000;
/** The server writes a visit only when the one it holds is at least this old, however many tabs and devices beat. */
export const VISIT_WRITE_GAP_MS = 5 * 60_000;

/** The server's answer: ms since the visit before this one, by the server's clock (null when it knows of none), and the streak. */
export const VisitReplySchema = z.strictObject({
  away: z.int().min(0).max(Number.MAX_SAFE_INTEGER).nullable(),
  streak: StreakViewSchema,
});
export type VisitReply = z.infer<typeof VisitReplySchema>;
