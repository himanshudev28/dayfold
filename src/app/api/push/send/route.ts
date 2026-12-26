import { readConfig, sendDue } from "@/lib/push/server";

export const maxDuration = 60;

/**
 * What keeps this private is the "schedule/v1beta" trigger in vercel.json: on Vercel
 * the route has no public address. The header is easy to forge, so it only turns away
 * strays; anywhere but on Vercel, where the route is public, it does nothing at all.
 */
export async function POST(request: Request) {
  if (process.env.VERCEL !== "1") {
    console.warn("Phone alerts are off. not on Vercel, or its system environment variables are hidden");
    return new Response(null, { status: 404 });
  }
  if (request.headers.get("ce-type") !== "com.vercel.schedule.v1beta") return new Response(null, { status: 404 });

  const config = readConfig(process.env);
  if (typeof config === "string") {
    console.warn(`Phone alerts are off. ${config}`);
    return Response.json({ off: config });
  }
  try {
    const count = await sendDue(config);
    console.log("Phone alerts", JSON.stringify(count));
    return Response.json(count);
  } catch (error) {
    // Our own messages hold only a status number; anything else is named, not quoted
    const reason = error instanceof Error && / answered \d+$/.test(error.message) ? error.message : "no answer, or a bad key";
    console.error(`Phone alerts failed: ${reason}`);
    return Response.json({ error: reason }, { status: 500 });
  }
}
