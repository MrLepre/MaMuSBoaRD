-- MaMuSBoaRD x Tabletop Simulator — script da mesa ao vivo
-- 1) No MaMuSBoaRD, campanha como mestre, Mapa Tatico, gere o codigo.
-- 2) No TTS: Modding > Scripting, cole no Global, troque os valores.
-- 3) Salve e rode. A cada 3 segundos a mesa vai para o site.

CAMPANHA_ID = "COLE-O-ID-DA-CAMPANHA"
CODIGO = "COLE-O-CODIGO-GERADO"

local SUPABASE_URL = "https://rolrbrtpqbchyxmjmvzr.supabase.co"
local CHAVE_PUBLICA = "sb_publishable_mJmFjELKk4O1HCTzoKxDdw_EWaiv4j1"
local INTERVALO = 3

local function escapar(texto)
  return tostring(texto or "")
    :gsub("\\", "\\\\")
    :gsub('"', '\\"')
    :gsub("\n", " ")
    :gsub("\r", " ")
end

local function coletarObjetos()
  local partes = {}
  for _, objeto in ipairs(getAllObjects()) do
    local nome = objeto.getName()
    if nome ~= nil and nome ~= "" then
      local pos = objeto.getPosition()
      local rot = objeto.getRotation()
      table.insert(partes, string.format(
        '{"guid":"%s","nome":"%s","x":%.3f,"z":%.3f,"rot":%.1f}',
        escapar(objeto.guid), escapar(nome), pos.x, pos.z, rot.y))
      if #partes >= 300 then break end
    end
  end
  return "[" .. table.concat(partes, ",") .. "]"
end

local function enviar()
  if CAMPANHA_ID == "COLE-O-ID-DA-CAMPANHA" then
    print("[MaMuSBoaRD] Configure CAMPANHA_ID e CODIGO no script.")
    return
  end
  local corpo = string.format(
    '{"p_campanha":"%s","p_codigo":"%s","p_objetos":%s}',
    CAMPANHA_ID, CODIGO, coletarObjetos())
  WebRequest.custom(
    SUPABASE_URL .. "/rest/v1/rpc/tts_publicar_estado",
    "POST",
    true,
    corpo,
    {
      apikey = CHAVE_PUBLICA,
      Authorization = "Bearer " .. CHAVE_PUBLICA,
      ["Content-Type"] = "application/json"
    },
    function(resposta)
      if resposta.is_error or resposta.response_code >= 400 then
        print("[MaMuSBoaRD] Falha ao enviar a mesa: " ..
          tostring(resposta.response_code) .. " " .. tostring(resposta.text))
      end
    end)
end

function onLoad()
  print("[MaMuSBoaRD] Mesa ao vivo ligada. Enviando a cada " .. INTERVALO .. "s.")
  Wait.time(enviar, INTERVALO, -1)
end
