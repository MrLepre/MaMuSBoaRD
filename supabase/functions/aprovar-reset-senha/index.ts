// MaMuSBoaRD — aprovação de reset de senha pelo master global.
//
// Segurança:
// - Exige JWT válido e confere eh_master_global() com o JWT do chamador.
// - Service role só é usada no servidor, depois dessa conferência.
// - A senha temporária é retornada uma única vez ao master e nunca logada.
// - Erros ao cliente são genéricos e não expõem e-mail nem ID do alvo.

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const SUPABASE_SERVICE_ROLE_KEY =
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

function origemPermitida(origem: string | null): string | null {
  if (!origem) return null;
  if (origem === "https://mrlepre.github.io") return origem;
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origem)) return origem;
  return null;
}

function corsHeaders(req: Request): HeadersInit {
  const origem = origemPermitida(req.headers.get("Origin"));
  return {
    ...(origem ? { "Access-Control-Allow-Origin": origem } : {}),
    "Access-Control-Allow-Headers":
      "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin",
  };
}

function responder(req: Request, status: number, corpo: unknown): Response {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { ...corsHeaders(req), "Content-Type": "application/json" },
  });
}

function erroGenerico(req: Request, status = 400): Response {
  return responder(req, status, {
    error: "Não foi possível concluir o reset agora.",
  });
}

async function chamar(
  caminho: string,
  init: RequestInit,
  chave: string,
  autorizacao?: string,
): Promise<Response> {
  return await fetch(`${SUPABASE_URL}${caminho}`, {
    ...init,
    headers: {
      apikey: chave,
      Authorization: autorizacao ?? `Bearer ${chave}`,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });
}

function senhaTemporaria(): string {
  // 16 caracteres legíveis, sem 0/O, 1/l/I e outros ambíguos.
  const alfabeto = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  const chars = Array.from(bytes, (b) => alfabeto[b % alfabeto.length]);
  // Agrupa para facilitar o repasse manual: XXXX-XXXX-XXXX-XXXX.
  return [0, 4, 8, 12].map((i) => chars.slice(i, i + 4).join("")).join("-");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    if (!origemPermitida(req.headers.get("Origin"))) {
      return new Response(null, { status: 403 });
    }
    return new Response(null, { status: 204, headers: corsHeaders(req) });
  }

  if (req.method !== "POST") return erroGenerico(req, 405);
  if (!origemPermitida(req.headers.get("Origin"))) {
    return erroGenerico(req, 403);
  }
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !SUPABASE_SERVICE_ROLE_KEY) {
    return erroGenerico(req, 500);
  }

  const autorizacao = req.headers.get("Authorization") ?? "";
  if (!/^Bearer\s+.+/i.test(autorizacao)) return erroGenerico(req, 401);

  let pedidoId = "";
  try {
    const corpo = await req.json();
    pedidoId = typeof corpo?.pedido_id === "string" ? corpo.pedido_id : "";
  } catch {
    return erroGenerico(req);
  }
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(pedidoId)) {
    return erroGenerico(req);
  }

  try {
    // 1) JWT precisa pertencer a um usuário real.
    const usuarioResp = await chamar(
      "/auth/v1/user",
      { method: "GET" },
      SUPABASE_ANON_KEY,
      autorizacao,
    );
    if (!usuarioResp.ok) return erroGenerico(req, 401);
    const chamador = await usuarioResp.json();
    if (!chamador?.id) return erroGenerico(req, 401);

    // 2) E esse usuário precisa ser o master global, segundo o banco.
    const masterResp = await chamar(
      "/rest/v1/rpc/eh_master_global",
      { method: "POST", body: "{}" },
      SUPABASE_ANON_KEY,
      autorizacao,
    );
    if (!masterResp.ok || (await masterResp.json()) !== true) {
      return erroGenerico(req, 403);
    }

    // 3) Busca o pedido pendente com service role.
    const pedidoResp = await chamar(
      `/rest/v1/pedidos_reset_senha?id=eq.${encodeURIComponent(pedidoId)}&status=eq.pendente&select=id,usuario_id,nick&limit=1`,
      { method: "GET" },
      SUPABASE_SERVICE_ROLE_KEY,
    );
    if (!pedidoResp.ok) return erroGenerico(req, 500);
    const pedidos = await pedidoResp.json();
    const pedido = Array.isArray(pedidos) ? pedidos[0] : null;
    if (!pedido?.usuario_id) return erroGenerico(req, 404);

    // 4) Reserva o pedido de forma condicional para evitar aprovação dupla.
    const reservaResp = await chamar(
      `/rest/v1/pedidos_reset_senha?id=eq.${encodeURIComponent(pedidoId)}&status=eq.pendente`,
      {
        method: "PATCH",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify({
          status: "aprovado",
          resolvido_em: new Date().toISOString(),
          resolvido_por: chamador.id,
        }),
      },
      SUPABASE_SERVICE_ROLE_KEY,
    );
    const reservados = reservaResp.ok ? await reservaResp.json() : [];
    if (!Array.isArray(reservados) || reservados.length !== 1) {
      return erroGenerico(req, 409);
    }

    const reverterPedido = async () => {
      await chamar(
        `/rest/v1/pedidos_reset_senha?id=eq.${encodeURIComponent(pedidoId)}&status=eq.aprovado`,
        {
          method: "PATCH",
          body: JSON.stringify({
            status: "pendente",
            resolvido_em: null,
            resolvido_por: null,
          }),
        },
        SUPABASE_SERVICE_ROLE_KEY,
      ).catch(() => undefined);
    };

    // 5) Troca a senha pela Admin API.
    const temporaria = senhaTemporaria();
    const senhaResp = await chamar(
      `/auth/v1/admin/users/${encodeURIComponent(pedido.usuario_id)}`,
      { method: "PUT", body: JSON.stringify({ password: temporaria }) },
      SUPABASE_SERVICE_ROLE_KEY,
    );
    if (!senhaResp.ok) {
      await reverterPedido();
      return erroGenerico(req, 500);
    }

    // 6) Player entra com a temporária e é obrigado a definir a própria.
    const flagResp = await chamar(
      "/rest/v1/conta_seguranca?on_conflict=usuario_id",
      {
        method: "POST",
        headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
        body: JSON.stringify({
          usuario_id: pedido.usuario_id,
          troca_senha_obrigatoria: true,
          atualizado_em: new Date().toISOString(),
        }),
      },
      SUPABASE_SERVICE_ROLE_KEY,
    );
    if (!flagResp.ok) {
      // A senha já mudou, mas sem flag o reset ficaria incompleto.
      // Volta o pedido a pendente: aprovar de novo gera outra temporária.
      await reverterPedido();
      return erroGenerico(req, 500);
    }

    return responder(req, 200, {
      nick: pedido.nick,
      senha_temporaria: temporaria,
    });
  } catch {
    return erroGenerico(req, 500);
  }
});
