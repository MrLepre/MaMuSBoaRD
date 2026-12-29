// Importador de sistema por guia (IA opcional).
// A chave da IA vive só no ambiente da função: AI_API_KEY (obrigatória para
// ligar), AI_MODEL e AI_API_URL opcionais (padrão: OpenAI chat completions).
// Sem chave, responde 503 IA_NAO_CONFIGURADA e o front cai na leitura local.
// O texto do guia não é salvo nem registrado em log.
const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const ANON = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const AI_KEY = Deno.env.get("AI_API_KEY") ?? Deno.env.get("OPENAI_API_KEY") ?? "";
const AI_MODEL = Deno.env.get("AI_MODEL") ?? "gpt-4o-mini";
const AI_URL = Deno.env.get("AI_API_URL") ?? "https://api.openai.com/v1/chat/completions";
const LIMITE_TEXTO = 120000;
// Rate limit simples por usuário nesta instância (3/hora). Não é trava
// global entre instâncias; serve para conter abuso e custo acidental.
const usos = new Map<string, number[]>();

function origem(o: string | null) {
  return o === "https://mrlepre.github.io" || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o ?? "") ? o : null;
}
function cors(req: Request) {
  const o = origem(req.headers.get("Origin"));
  return {
    ...(o ? { "Access-Control-Allow-Origin": o } : {}),
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}
function resp(req: Request, status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors(req), "Content-Type": "application/json" } });
}
const limpo = (v: unknown, max: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);

function sanitizar(bruta: any, fonte: string) {
  const lista = (itens: any, max: number) => {
    const vistos = new Set<string>(); const saida: any[] = [];
    for (const item of Array.isArray(itens) ? itens : []) {
      const nome = limpo(typeof item === "string" ? item : item?.nome, 60);
      if (!nome || vistos.has(nome.toLowerCase())) continue;
      vistos.add(nome.toLowerCase());
      saida.push({
        nome,
        sigla: limpo(item?.sigla, 8).toUpperCase(),
        tipo: ["numero", "texto", "area", "select", "checkbox"].includes(item?.tipo) ? item.tipo : "numero",
        atributo: limpo(item?.atributo, 40),
        opcoes: (Array.isArray(item?.opcoes) ? item.opcoes : []).map((x: any) => limpo(x, 60)).filter(Boolean).slice(0, 60),
        formula: /^[A-Za-zÀ-ÿ0-9_+\-*/().\s]{0,120}$/.test(limpo(item?.formula, 120)) ? limpo(item?.formula, 120) : "",
        calculado: !!item?.calculado,
        rolagem: limpo(item?.rolagem, 60),
        ajuda: limpo(item?.ajuda, 240),
        secao: limpo(item?.secao, 60),
        placeholder: limpo(item?.placeholder, 80),
      });
      if (saida.length >= max) break;
    }
    return saida;
  };
  const nomes = (itens: any, max: number) => lista(itens, max).map((x) => x.nome);
  return {
    nome: limpo(bruta?.nome, 100) || "Sistema importado",
    descricao: limpo(bruta?.descricao, 500),
    dados: [...new Set((Array.isArray(bruta?.dados) ? bruta.dados : []).map((d: any) => String(d).toLowerCase())
      .filter((d: string) => ["d4", "d6", "d8", "d10", "d12", "d20", "d100"].includes(d)))].slice(0, 7),
    atributos: lista(bruta?.atributos, 40),
    recursos: lista(bruta?.recursos, 30),
    pericias: lista(bruta?.pericias, 80),
    campos: lista(bruta?.campos, 60),
    classes: nomes(bruta?.classes, 40),
    itens: nomes(bruta?.itens, 80),
    regras: (Array.isArray(bruta?.regras) ? bruta.regras : []).map((x: any) => limpo(x, 300)).filter(Boolean).slice(0, 40),
    avisos: (Array.isArray(bruta?.avisos) ? bruta.avisos : []).map((x: any) => limpo(x, 240)).filter(Boolean).slice(0, 12),
    fonte: limpo(fonte, 120),
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: origem(req.headers.get("Origin")) ? 204 : 403, headers: cors(req) });
  if (req.method !== "POST" || !origem(req.headers.get("Origin"))) return resp(req, 403, { error: "Origem não permitida." });
  if (!AI_KEY) return resp(req, 503, { error: "IA não configurada no servidor.", codigo: "IA_NAO_CONFIGURADA" });
  const auth = req.headers.get("Authorization") ?? "";
  if (!/^Bearer\s+.+/i.test(auth) || !SUPABASE_URL || !ANON) return resp(req, 401, { error: "Faça login para usar a IA." });
  const userResp = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: { apikey: ANON, Authorization: auth } });
  if (!userResp.ok) return resp(req, 401, { error: "Faça login para usar a IA." });
  const user = await userResp.json();
  if (!user?.id) return resp(req, 401, { error: "Faça login para usar a IA." });

  const agora = Date.now();
  const recentes = (usos.get(user.id) ?? []).filter((t) => agora - t < 3600000);
  if (recentes.length >= 3) return resp(req, 429, { error: "Limite de 3 importações com IA por hora.", codigo: "LIMITE_IA" });
  recentes.push(agora); usos.set(user.id, recentes);

  let corpo: any = {};
  try { corpo = await req.json(); } catch { /* corpo inválido cai no erro abaixo */ }
  const texto = String(corpo?.texto ?? "").slice(0, LIMITE_TEXTO);
  const fonte = limpo(corpo?.fonte, 120);
  if (texto.trim().length < 100) return resp(req, 400, { error: "Texto do guia muito curto para analisar." });

  const prompt = [
    "Você extrai a ESTRUTURA de um sistema de RPG a partir do guia abaixo.",
    "Responda SOMENTE com JSON válido, sem markdown, neste formato:",
    '{"nome":"","descricao":"","dados":["d20"],"atributos":[{"nome":"","sigla":"","rolagem":"","ajuda":""}],',
    '"recursos":[{"nome":"","sigla":"","formula":"","calculado":false}],"pericias":[{"nome":"","atributo":""}],',
    '"campos":[{"nome":"","tipo":"texto|area|numero|select","opcoes":[],"secao":"Identidade e estilo|Poderes e técnicas|Evolução e estado|Registro","placeholder":"","ajuda":""}],"classes":[],"itens":[],"regras":[],"avisos":[]}',
    "Guia completo não é só atributo e perícia: detecte também origem, subclasse, especialidade, estilo, arquétipo, posição, aura, armas, habilidades, movimentos, técnicas, talentos, poderes, magias, motivação, fluxo, despertar, treinamentos, evolução, condições, sinergia/relações, aliados e metas quando existirem no guia. Escolha única vira select com opções nomeadas; lista repetível vira campo area (uma por linha).",
    "Recursos só com evidência forte (pontos/reserva/valor máximo no guia): título de seção X & Y não basta, e nome/dano/armamento/trauma/colapso não são recursos. Um nome, um campo: nada duplicado entre atributos, recursos, perícias e campos. Select só com opções reais nomeadas no guia, nunca instrução (escolha/crie...). Sem classes mas com arquétipos nomeados, arquétipos vão em classes.",
    "Regras: não copie trechos longos do guia; só nomes de atributos/perícias/classes/itens e fórmulas curtas.",
    "Não invente o que não estiver no texto; o que faltar, registre em avisos. Máximo: 40 atributos, 80 perícias, 40 classes, 80 itens.",
    "GUIA:",
    texto,
  ].join("\n");

  let iaResp: Response;
  try {
    iaResp = await fetch(AI_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${AI_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: AI_MODEL,
        temperature: 0.1,
        response_format: { type: "json_object" },
        messages: [{ role: "user", content: prompt }],
      }),
    });
  } catch {
    return resp(req, 502, { error: "A IA não respondeu agora.", codigo: "IA_FALHOU" });
  }
  if (!iaResp.ok) return resp(req, 502, { error: "A IA não respondeu agora.", codigo: "IA_FALHOU" });
  const dados = await iaResp.json().catch(() => null);
  const conteudo = dados?.choices?.[0]?.message?.content;
  let proposta: any = null;
  try { proposta = JSON.parse(String(conteudo ?? "").replace(/^```(?:json)?|```$/g, "").trim()); } catch { /* inválido */ }
  if (!proposta || typeof proposta !== "object")
    return resp(req, 502, { error: "A IA devolveu uma proposta inválida.", codigo: "IA_FALHOU" });
  return resp(req, 200, { proposta: sanitizar(proposta, fonte) });
});
