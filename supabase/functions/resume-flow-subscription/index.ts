import { adminClient, callerId, CORS, FLOW_QA_ORGANIZATION_ID, flowRequest, isFlowQaPlan, isSuperAdmin, json } from "../_shared/flow.ts";
import { chileDate, flowDate, flowStartInstant, isPendingStartFlowSubscription, resolveResumeStart, resumeAccessEndsAt, startOfChileDay } from "../_shared/subscription-state.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const RESUMABLE_STATUSES = ["cancelled", "expired"];

class HttpError extends Error {
  status: number;
  constructor(message: string, status = 409) {
    super(message);
    this.status = status;
  }
}

// Flow no reactiva suscripciones canceladas: se crea una nueva sobre el mismo
// cliente, reutilizando la tarjeta que ya tiene registrada.
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Método no permitido." }, 405);

  try {
    const sb = adminClient();
    const userId = await callerId(req, sb);
    if (!userId) return json({ error: "Debes iniciar sesión." }, 401);
    const body = await req.json().catch(() => ({}));

    // Solo un superadministrador: la fecha del primer cobro define hasta cuándo hay
    // acceso sin pagar, así que no puede quedar en manos del propio negocio.
    if (!(await isSuperAdmin(userId, sb))) {
      throw new HttpError("Solo un superadministrador puede retomar una suscripción.", 403);
    }
    const organizationId = String(body.organizationId || "").trim();
    if (!UUID.test(organizationId)) throw new HttpError("El negocio no es válido.", 400);

    const { data: local, error: localError } = await sb.from("organization_subscriptions")
      .select("status,flow_customer_id,flow_subscription_id,flow_plan_id,current_period_end")
      .eq("organization_id", organizationId).maybeSingle();
    if (localError) throw localError;
    if (!local) throw new HttpError("No existe la suscripción del negocio.", 404);
    if (!RESUMABLE_STATUSES.includes(String(local.status))) {
      throw new HttpError("Solo se puede retomar una suscripción cancelada o vencida.");
    }
    if (!local.flow_customer_id) throw new HttpError("El negocio no tiene un cliente en Flow. Debe suscribirse desde cero.");

    // 1. El cliente de Flow debe existir y tener la tarjeta registrada.
    const customer = await flowRequest("customer/get", "GET", { customerId: String(local.flow_customer_id) });
    if (String(customer.customerId || "") !== local.flow_customer_id) {
      throw new Error("El cliente de Flow no corresponde a este negocio.");
    }
    if (customer.status !== undefined && Number(customer.status) !== 1) {
      throw new HttpError("El cliente está inactivo en Flow. Debe registrarse de nuevo.");
    }
    const cardType = String(customer.creditCardType || "").trim();
    const cardLast4 = String(customer.last4CardDigits || "").trim();
    if (!cardType || !cardLast4) {
      throw new HttpError("El cliente no tiene una tarjeta registrada en Flow. Debe registrarla de nuevo desde la pantalla de suscripción.");
    }

    // 2. Suscripciones vigentes del cliente en Flow. Con pagos vencidos no se retoma.
    //    Si hay una sola vigente que FoodHub no tiene guardada (un retomar anterior la
    //    creó en Flow pero no se pudo guardar), se registra esa en vez de crear otra.
    const existing = await flowRequest("customer/getSubscriptions", "GET", {
      customerId: String(local.flow_customer_id), start: 0, limit: 100,
    });
    const subscriptions: Record<string, unknown>[] = Array.isArray(existing.data) ? existing.data : [];
    // Vigente: activa, en prueba, con pagos vencidos o que todavía no empieza (estado 0).
    const live = subscriptions.filter((item) => [1, 2].includes(Number(item.status))
      || Number(item.morose) === 1
      || isPendingStartFlowSubscription({
        remoteStatus: item.status,
        startsAt: flowStartInstant(item.subscription_start) || flowStartInstant(item.next_invoice_date),
      }));
    if (live.some((item) => Number(item.morose) === 1)) {
      throw new HttpError("El cliente tiene pagos vencidos en Flow. Debe regularizarlos antes de retomar.");
    }
    let recovered: Record<string, unknown> | null = null;
    if (live.length > 0) {
      const liveId = String(live[0].subscriptionId || live[0].id || "");
      if (live.length > 1 || !liveId || liveId === String(local.flow_subscription_id || "")) {
        throw new HttpError("El cliente ya tiene una suscripción vigente en Flow. Sincroniza su estado antes de continuar.");
      }
      recovered = await flowRequest("subscription/get", "GET", { subscriptionId: liveId });
      if (String(recovered.subscriptionId || "") !== liveId || String(recovered.customerId || "") !== local.flow_customer_id) {
        throw new Error("Flow devolvió una suscripción que no corresponde al cliente.");
      }
    }

    // 3. Plan: el de la suscripción recuperada, o el anterior salvo que se indique otro.
    const planId = recovered
      ? String(recovered.planId || "").trim()
      : String(body.planId || local.flow_plan_id || "").trim();
    if (!planId) throw new HttpError("Selecciona un plan de Flow.", 400);
    const plan = await flowRequest("plans/get", "GET", { planId });
    if (String(plan.planId || "") !== planId || (!recovered && Number(plan.status) !== 1)) {
      throw new HttpError("Ese plan ya no está disponible en Flow.");
    }
    if (isFlowQaPlan(plan) && organizationId !== FLOW_QA_ORGANIZATION_ID) {
      throw new HttpError("Este plan está reservado para las pruebas internas de FoodHub.", 403);
    }

    let subscriptionId: string;
    let verified: Record<string, unknown>;
    let firstChargeAt: string | null;
    if (recovered) {
      // 4a. Recuperación: no se crea nada en Flow; la fecha del primer cobro es la de Flow.
      subscriptionId = String(recovered.subscriptionId);
      verified = recovered;
      firstChargeAt = flowStartInstant(recovered.subscription_start) || flowStartInstant(recovered.next_invoice_date);
      if (!firstChargeAt) {
        throw new HttpError(`Flow no informa la fecha del primer cobro de ${subscriptionId}. No se guardó nada: revísala en Flow.`);
      }
    } else {
      // 4b. Cuándo empieza a cobrar: al terminar el período ya pagado, salvo fecha explícita.
      const start = resolveResumeStart({ periodEnd: local.current_period_end, override: body.startDate });
      if (start.error) throw new HttpError(start.error, 400);
      if (start.immediate && body.confirmImmediateCharge !== true) {
        return json({
          error: "No hay un período pagado vigente: la suscripción cobraría hoy mismo. Confirma el cobro inmediato para continuar.",
          requiresImmediateChargeConfirmation: true,
        }, 409);
      }

      const createParams: Record<string, string | number> = { planId, customerId: String(local.flow_customer_id) };
      if (!start.immediate) createParams.subscription_start = String(start.startDate);
      const created = await flowRequest("subscription/create", "POST", createParams);
      subscriptionId = String(created.subscriptionId || created.id || "");
      if (!subscriptionId) throw new Error("Flow no devolvió el identificador de la suscripción.");
      verified = await flowRequest("subscription/get", "GET", { subscriptionId });
      if (String(verified.subscriptionId || "") !== subscriptionId || String(verified.customerId || "") !== local.flow_customer_id) {
        throw new Error("Flow devolvió una suscripción que no corresponde al cliente.");
      }
      firstChargeAt = start.immediate ? new Date().toISOString() : startOfChileDay(String(start.startDate));
      if (!firstChargeAt) throw new HttpError("La fecha de inicio no es válida.", 400);
    }
    const immediate = new Date(firstChargeAt).getTime() <= Date.now();

    const update: Record<string, unknown> = {
      status: immediate ? "pending_payment" : "trialing",
      flow_subscription_id: subscriptionId,
      flow_plan_id: planId,
      flow_plan_name: String(plan.name || ""),
      flow_plan_amount: Math.round(Number(plan.amount) || 0),
      flow_plan_currency: String(plan.currency || "CLP"),
      flow_plan_interval: Number(plan.interval) || null,
      flow_plan_interval_count: Number(plan.interval_count) || 1,
      flow_status: Number(verified.status),
      flow_morose: Number(verified.morose) === 1,
      flow_card_type: cardType,
      flow_card_last4: cardLast4,
      subscribed_at: flowDate(verified.created) || new Date().toISOString(),
      next_payment_at: flowDate(verified.next_invoice_date),
      cancel_at_period_end: false,
      cancellation_requested_at: null,
      cancellation_effective_at: null,
      cancellation_requested_by: null,
      scheduled_plan_id: null,
      scheduled_plan_name: null,
      scheduled_plan_change_at: null,
      payment_failure_reason: null,
      flow_registration_token: null,
      flow_checkout_url: null,
      last_flow_sync_at: new Date().toISOString(),
    };
    // El cliente se muestra como activo desde ya. El acceso se mantiene hasta el
    // primer cobro más unos días de gracia, para que llegue la confirmación de Flow;
    // al confirmarse el pago, la suscripción pasa a 'active'.
    update.resumed_first_charge_at = firstChargeAt;
    update.trial_ends_at = resumeAccessEndsAt(firstChargeAt);

    let saveError: unknown = null;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const { error } = await sb.from("organization_subscriptions").update(update).eq("organization_id", organizationId);
      saveError = error;
      if (!error) break;
    }
    if (saveError) {
      console.error("resume-flow-subscription: Flow creó la suscripción pero no se pudo guardar", subscriptionId, saveError);
      throw new Error(`La suscripción se creó en Flow (${subscriptionId}) pero no se pudo guardar. Avisa a soporte con ese identificador.`);
    }

    const { error: auditError } = await sb.from("subscription_admin_events").insert({
      organization_id: organizationId,
      action: "resume",
      previous_status: local.status,
      flow_subscription_id: subscriptionId,
      actor_id: userId,
    });
    if (auditError) console.error("Could not persist resume audit", auditError);

    return json({
      resumed: true,
      subscriptionId,
      planName: String(plan.name || ""),
      startDate: chileDate(firstChargeAt),
      immediate,
      recovered: Boolean(recovered),
      nextPaymentAt: update.next_payment_at,
    });
  } catch (error) {
    const status = error instanceof HttpError ? error.status : 400;
    if (!(error instanceof HttpError)) console.error("resume-flow-subscription failed", error);
    return json({ error: error instanceof Error ? error.message : "No se pudo retomar la suscripción." }, status);
  }
});
