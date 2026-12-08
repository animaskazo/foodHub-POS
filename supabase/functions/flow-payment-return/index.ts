import { CORS } from "../_shared/flow.ts";

// Flow regresa al cliente con POST a urlReturn. La tienda (hosting estático) no acepta POST,
// así que esta función recibe el token y redirige con GET a la tienda.
const ALLOWED_HOST = /(^|\.)foodhub\.work$|^localhost$/;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const url = new URL(req.url);
  const returnTo = url.searchParams.get("returnTo") || "";

  let target: URL;
  try {
    target = new URL(returnTo);
  } catch {
    return new Response("URL de retorno no válida.", { status: 400, headers: CORS });
  }
  if (target.protocol !== "https:" && target.hostname !== "localhost") {
    return new Response("URL de retorno no válida.", { status: 400, headers: CORS });
  }
  if (!ALLOWED_HOST.test(target.hostname)) {
    return new Response("URL de retorno no autorizada.", { status: 400, headers: CORS });
  }

  let token = url.searchParams.get("token") || "";
  if (req.method === "POST") {
    const form = await req.formData().catch(() => null);
    token = String(form?.get("token") || token);
  }
  if (token) target.searchParams.set("token", token);
  target.searchParams.set("payment", "flow");

  return new Response(null, { status: 303, headers: { ...CORS, Location: target.toString() } });
});
