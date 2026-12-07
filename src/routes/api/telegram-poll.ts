import { timingSafeEqual } from "node:crypto";
import { createFileRoute } from "@tanstack/react-router";

/**
 * Pushes news to linked Telegram groups and Discord channels.
 * Any scheduler may call it: each club only gets a post once its own chosen interval
 * (news_minutes, 5 to 240) has passed, so extra calls cannot spam a group.
 * Calls without a token are throttled to one run per 60 seconds per server instance.
 * Trusted callers skip the throttle:
 * 1. The "News poll" GitHub Action in gr8kr0wn/stockclub, proven with a GitHub OIDC token.
 * 2. Anyone holding CRON_SECRET, if that env var is set (Vercel's own cron sends it on its own).
 */
const OPEN_COOLDOWN_MS = 60_000;
let lastOpenRun = 0;
const GITHUB_ISSUER = "https://token.actions.githubusercontent.com";
const AUDIENCE = "stockclub-news";
// Numeric ids survive renames and can't be reused by someone else's repo.
const REPOSITORY_ID = "1458554376";
const OWNER_ID = "265066036";
const WORKFLOW_PATH = "gr8kr0wn/stockclub/.github/workflows/news-poll.yml@refs/heads/main";

let jwks: ReturnType<typeof import("jose").createRemoteJWKSet> | null = null;

function bearer(request: Request): string {
  const header = request.headers.get("authorization") ?? "";
  return header.replace(/^Bearer\s+/i, "").trim();
}

function matchesCronSecret(given: string): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret || !given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function fromGitHubWorkflow(token: string): Promise<boolean> {
  if (token.split(".").length !== 3) return false;
  try {
    const { createRemoteJWKSet, jwtVerify } = await import("jose");
    jwks ??= createRemoteJWKSet(new URL(`${GITHUB_ISSUER}/.well-known/jwks`));
    const { payload } = await jwtVerify(token, jwks, { issuer: GITHUB_ISSUER, audience: AUDIENCE });
    return (
      String(payload.repository_id) === REPOSITORY_ID &&
      String(payload.repository_owner_id) === OWNER_ID &&
      payload.ref === "refs/heads/main" &&
      payload.workflow_ref === WORKFLOW_PATH
    );
  } catch {
    return false;
  }
}

export const Route = createFileRoute("/api/telegram-poll")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const token = bearer(request);
        let via = matchesCronSecret(token) ? "cron-secret" : (await fromGitHubWorkflow(token)) ? "github" : null;
        if (!via) {
          if (Date.now() - lastOpenRun < OPEN_COOLDOWN_MS) {
            return Response.json({ ok: true, every: "5m", skipped: "cooldown" });
          }
          lastOpenRun = Date.now();
          via = `open:${(request.headers.get("user-agent") ?? "unknown").slice(0, 60)}`;
        }
        const { pollLinkedClubs } = await import("@/lib/stockclub/news.server");
        const result = await pollLinkedClubs();
        console.log("[news-poll]", JSON.stringify({ via, ...result }));
        return Response.json({ ok: true, every: "5m", ...result });
      },
    },
  },
});
