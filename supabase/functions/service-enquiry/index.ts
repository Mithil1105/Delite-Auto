// POST /functions/v1/service-enquiry: a customer asks about a service. Open to signed-out visitors. The only writer of
// `service_enquiries`. See Documentations MD/services-and-enquiries.md.

import { createClient } from "npm:@supabase/supabase-js@2";
import { sendEmail } from "../_shared/email/index.ts";
import { withRateLimit } from "../_shared/limit/index.ts";
import { enquiryEmail, optionProblem, readEnquiry } from "../_shared/service/enquiry.ts";

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...CORS_HEADERS } });

Deno.serve(withRateLimit({ name: "service-enquiry", limit: 8, windowSeconds: 600 }, async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS_HEADERS });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
    if (!body || typeof body !== "object") throw new Error("not an object");
  } catch {
    return json({ error: "Invalid request" }, 400);
  }
  if (body.website) return json({ ok: true }); // a hidden box only bots fill in

  const read = readEnquiry(body);
  if ("error" in read) return json({ error: read.error }, 400);
  const { enquiry } = read;

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const jwt = req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
  const [service, user] = await Promise.all([
    db.from("services").select("name, options").eq("id", enquiry.serviceId).eq("visible", true).is("deleted_at", null).maybeSingle(),
    jwt ? db.auth.getUser(jwt).then((r) => r.data.user?.id ?? null, () => null) : null,
  ]);
  if (service.error) {
    console.error("[service-enquiry] service read failed", service.error.message);
    return json({ error: "Couldn't send your enquiry. Please try again" }, 502);
  }
  if (!service.data) return json({ error: "This service is no longer available" }, 404);
  const problem = optionProblem(enquiry.option, service.data.options ?? []);
  if (problem) return json({ error: problem }, 400);

  const { data: saved, error } = await db
    .from("service_enquiries")
    .insert({
      service_id: enquiry.serviceId, service_name: service.data.name, option: enquiry.option, user_id: user,
      name: enquiry.name, phone: enquiry.phone, email: enquiry.email, vehicle: enquiry.vehicle, message: enquiry.message,
    })
    .select("id")
    .single();
  if (error || !saved) {
    console.error("[service-enquiry] insert failed", error?.message);
    return json({ error: "Couldn't send your enquiry. Please try again" }, 502);
  }

  // The enquiry is saved; a failed email must not look like a failed enquiry.
  const to = Deno.env.get("CONTACT_NOTIFICATION_EMAIL");
  if (to) {
    try {
      await sendEmail({
        idempotencyKey: `service_enquiry_notification:${saved.id}`, emailType: "service_enquiry_notification", to,
        subject: `New service enquiry: ${service.data.name}`, html: enquiryEmail(service.data.name, enquiry),
      });
    } catch (err) {
      console.error("[service-enquiry] email failed", err instanceof Error ? err.message : err);
    }
  }
  return json({ ok: true });
}));
