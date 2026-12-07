import { timingSafeEqual } from "node:crypto";
import { createFileRoute } from "@tanstack/react-router";

/**
 * Pushes news to linked Telegram groups and Discord channels.
 * Called every 5 minutes by .github/workflows/news-poll.yml and once a day by the Vercel cron.
 * When CRON_SECRET is set, callers must send `Authorization: Bearer <CRON_SECRET>`
 * (Vercel's cron sends it on its own).
 */
function allowed(request: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return true;
  const header = request.headers.get("authorization") ?? "";
  const given = header.replace(/^Bearer\s+/i, "").trim();
  const a = Buffer.from(given);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

export const Route = createFileRoute("/api/telegram-poll")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        if (!allowed(request)) return Response.json({ ok: false, reason: "unauthorized" }, { status: 401 });
        const { pollLinkedClubs } = await import("@/lib/stockclub/news.server");
        const result = await pollLinkedClubs();
        return Response.json({ ok: true, every: "5m", ...result });
      },
    },
  },
});
