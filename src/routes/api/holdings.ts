import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/holdings")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { loadHoldings, clearHoldingsCache } = await import("@/lib/stockclub/holdings.server");
        if (new URL(request.url).searchParams.get("fresh") === "1") clearHoldingsCache();
        try {
          return Response.json(await loadHoldings());
        } catch (error) {
          const message = error instanceof Error ? error.message : "Holdings unavailable";
          return Response.json({ clubs: [], at: null, error: message });
        }
      },
    },
  },
});
