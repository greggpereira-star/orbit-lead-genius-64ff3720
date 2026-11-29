/**
 * Meta Lead Ads webhook — public endpoint.
 * GET  → verification handshake (hub.challenge)
 * POST → leadgen events, HMAC-verified
 */
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/meta-webhook")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const verifyToken = process.env.META_VERIFY_TOKEN;
        if (!verifyToken) return new Response("Missing verify token", { status: 500 });
        const url = new URL(request.url);
        const mode = url.searchParams.get("hub.mode");
        const token = url.searchParams.get("hub.verify_token");
        const challenge = url.searchParams.get("hub.challenge");
        if (mode === "subscribe" && token === verifyToken && challenge) {
          return new Response(challenge, { status: 200, headers: { "Content-Type": "text/plain" } });
        }
        return new Response("Forbidden", { status: 403 });
      },

      POST: async ({ request }) => {
        const appSecret = process.env.META_APP_SECRET;
        if (!appSecret) return new Response("Server not configured", { status: 500 });

        const rawBody = await request.text();
        const signature = request.headers.get("x-hub-signature-256");
        const { verifyMetaSignature } = await import("@/lib/meta-lead-processor.server");
        if (!verifyMetaSignature(rawBody, signature, appSecret)) {
          return new Response("Invalid signature", { status: 401 });
        }

        let payload: {
          object?: string;
          entry?: Array<{
            id: string;
            time: number;
            changes?: Array<{
              field: string;
              value: { leadgen_id: string; page_id: string; form_id?: string; ad_id?: string; created_time?: number };
            }>;
          }>;
        };
        try {
          payload = JSON.parse(rawBody);
        } catch {
          return new Response("Invalid JSON", { status: 400 });
        }

        if (payload.object !== "page") {
          return new Response("ok", { status: 200 });
        }

        const mudancas = (payload.entry ?? [])
          .flatMap((entry) => entry.changes ?? [])
          .filter((c) => c.field === "leadgen" && c.value?.leadgen_id && c.value?.page_id);
        if (!mudancas.length) return new Response("ok", { status: 200 });

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { guardarEventos, reservarEvento, processarEvento } = await import("@/lib/meta-fila.server");

        // Primeiro gravar, depois confirmar: sem gravação, a Meta precisa reenviar.
        if (!(await guardarEventos(supabaseAdmin, mudancas))) {
          return new Response("Try again", { status: 500 });
        }

        // Process asynchronously so Meta gets 200 fast
        const recebido = new Date().toISOString();
        void (async () => {
          for (const change of mudancas) {
            const v = change.value;
            try {
              if (!(await reservarEvento(supabaseAdmin, v.leadgen_id))) continue;
              await processarEvento(supabaseAdmin as never, {
                leadgen_id: v.leadgen_id,
                page_id: v.page_id,
                form_id: v.form_id ?? null,
                ad_id: v.ad_id ?? null,
                raw_payload: change,
                received_at: recebido,
              });
            } catch (err) {
              console.error("[meta-webhook] process failed:", err);
            }
          }
        })();

        return new Response("ok", { status: 200 });
      },
    },
  },
});
