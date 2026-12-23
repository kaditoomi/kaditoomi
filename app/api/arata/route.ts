import { timingSafeEqual } from "node:crypto";
import { sql } from "@/lib/db";
import { env } from "@/lib/env";

/**
 * Automaatne "äratus": Verceli cron (vercel.json) kutsub seda kord päevas, et
 * Supabase'i tasuta projekt ei peatuks vaikuse tõttu.
 *
 * Teeb ainult `select 1` (ühtegi tabelit ei loeta, seega asUser/RLS pole vajalik)
 * ja Supabase Authi tervisekontrolli. Kaitstud saladusega CRON_SECRET:
 * Vercel saadab selle päises "Authorization: Bearer <CRON_SECRET>".
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret || !matches(request.headers.get("authorization") ?? "", `Bearer ${secret}`)) {
    return new Response("Keelatud", { status: 401 });
  }

  const result: Record<string, string> = {};
  try {
    await sql`select 1`;
    result.andmebaas = "ok";
  } catch (e) {
    console.error("Äratus: andmebaasipäring ebaõnnestus:", (e as Error).message);
    result.andmebaas = "viga";
  }
  if (env.supabaseUrl && env.supabaseKey) {
    try {
      const r = await fetch(`${env.supabaseUrl}/auth/v1/health`, {
        headers: { apikey: env.supabaseKey },
        signal: AbortSignal.timeout(10_000),
      });
      result.auth = r.ok ? "ok" : `HTTP ${r.status}`;
    } catch (e) {
      console.error("Äratus: Supabase Auth ei vastanud:", (e as Error).message);
      result.auth = "viga";
    }
  }
  const ok = Object.values(result).every((v) => v === "ok");
  return Response.json(result, { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}

function matches(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
