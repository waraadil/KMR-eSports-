/**
 * Lobby publish timing rules.
 *
 * A custom-room lobby announced hours early gets scouted, so credentials only
 * become publishable inside the final 20 minutes — and only *revealed* to
 * players at the 5-minute mark. Three surfaces share these two thresholds so
 * the API gate, the admin hint, the public page and the push can never drift:
 *
 *   T-20m  publishing opens (a push may go out)
 *   T-5m   the countdown ends and the credentials appear
 *
 * Between them a registrant gets a live countdown; at or after T-5m they get
 * the room ID and password straight away.
 */
export const LOBBY_PUBLISH_WINDOW_MS = 20 * 60_000;
export const LOBBY_REVEAL_OFFSET_MS = 5 * 60_000;

export type LobbyPhase = "too_early" | "countdown" | "reveal";

/** Which stage of the lobby rollout applies right now for a given start time. */
export function lobbyPhase(startsAtMs: number, now: number = Date.now()): LobbyPhase {
  const remaining = startsAtMs - now;
  if (remaining > LOBBY_PUBLISH_WINDOW_MS) return "too_early";
  if (remaining > LOBBY_REVEAL_OFFSET_MS) return "countdown";
  return "reveal";
}

/** The instant the countdown ends and the credentials become visible. */
export function lobbyRevealAtMs(startsAtMs: number): number {
  return startsAtMs - LOBBY_REVEAL_OFFSET_MS;
}
