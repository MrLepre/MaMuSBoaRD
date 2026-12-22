-- MaMuSBoaRD x Tabletop Simulator — script da mesa ao vivo
-- 1) No MaMuSBoaRD, campanha como mestre, Mapa Tatico, gere o codigo.
-- 2) No TTS: Modding > Scripting, cole no Global, troque os valores.
-- 3) Salve e rode. A cada 3 segundos a mesa vai para o site.

CAMPANHA_ID = "COLE-O-ID-DA-CAMPANHA"
CODIGO = "COLE-O-CODIGO-GERADO"

local SUPABASE_URL = "https://rolrbrtpqbchyxmjmvzr.supabase.co"
local CHAVE_PUBLICA = "sb_publishable_mJmJfELKk4O1HCTzoKxDdw_EWaiv4j1"
local INTERVALO = 3

local function escapar(texto)
  return tostring(texto or "")
    :gsub("\\", "\\\\")
    :gsub('"', '\\"')
    :gsub("\n", " ")
    :gsub("\r", " ")
end

local function imagemDoObjeto(objeto)
  local ok, custom = pcall(function() return objeto.getCustomObject() end)
  if ok and type(custom) == "table" then
    local url = custom.image or custom.image_secondary or custom.diffuse
    if type(url) == "string" and url ~= "" then return url end
  end
  return ""
end

local fundoGuid = nil
local ultimoFundoUrl = nil

local function tamanhoDoObjeto(objeto)
  local ok, bounds = pcall(function() return objeto.getBoundsNormalized() end)
  if ok and type(bounds) == "table" and type(bounds.size) == "table" then
    return tonumber(bounds.size.x) or 0, tonumber(bounds.size.y) or 0,
      tonumber(bounds.size.z) or 0
  end
  return 0, 0, 0
end

-- O mapa costuma ser um tabuleiro/tile grande SOBRE a mesa (sem nome),
-- nao a mesa em si. Entao o fundo e o maior objeto fino com imagem.
local function coletarFundo()
  local candidatos = {}
  if Tables ~= nil and Tables.getTableObject ~= nil then
    local ok, obj = pcall(function() return Tables.getTableObject() end)
    if ok and obj ~= nil then table.insert(candidatos, obj) end
  end
  for _, objeto in ipairs(getAllObjects()) do
    table.insert(candidatos, objeto)
  end
  local melhor, melhorUrl, melhorArea, melhorL, melhorA = nil, "", 0, 0, 0
  for _, objeto in ipairs(candidatos) do
    local url = imagemDoObjeto(objeto)
    if url ~= "" then
      local l, espessura, a = tamanhoDoObjeto(objeto)
      local area = l * a
      -- fundo de verdade: grande e fino (tabuleiro, tile, mesa custom)
      if area > melhorArea and l >= 8 and a >= 8 and espessura <= 3 then
        melhor, melhorUrl, melhorArea, melhorL, melhorA = objeto, url, area, l, a
      end
    end
  end
  if melhor == nil then
    fundoGuid = nil
    if ultimoFundoUrl ~= "" then
      print("[MaMuSBoaRD] Nenhum fundo encontrado (nenhum tabuleiro grande com imagem).")
      ultimoFundoUrl = ""
    end
    return "{}"
  end
  fundoGuid = melhor.guid
  if ultimoFundoUrl ~= melhorUrl then
    print("[MaMuSBoaRD] Fundo da mesa: " .. melhorUrl)
    ultimoFundoUrl = melhorUrl
  end
  local pos = melhor.getPosition()
  local rot = melhor.getRotation()
  return string.format(
    '{"url":"%s","x":%.3f,"z":%.3f,"largura":%.3f,"altura":%.3f,"rot":%.1f}',
    escapar(melhorUrl), pos.x, pos.z, melhorL, melhorA, rot.y)
end

local function coletarObjetos()
  local partes = {}
  for _, objeto in ipairs(getAllObjects()) do
    if objeto.guid ~= fundoGuid then
      local nome = objeto.getName()
      if nome == nil or nome == "" then
        local ok, desc = pcall(function() return objeto.getDescription() end)
        if ok and desc ~= nil and desc ~= "" then nome = desc end
      end
      local imagem = imagemDoObjeto(objeto)
      -- Miniatura 3D muitas vezes nao tem nome; se tem imagem, ela entra
      -- como token mesmo sem nome (o site associa pelo nome quando houver).
      if (nome ~= nil and nome ~= "") or imagem ~= "" then
        if nome == nil or nome == "" then nome = "Miniatura" end
        local pos = objeto.getPosition()
        local rot = objeto.getRotation()
        local l = tamanhoDoObjeto(objeto)
        table.insert(partes, string.format(
          '{"guid":"%s","nome":"%s","x":%.3f,"z":%.3f,"rot":%.1f,"imagem":"%s","largura":%.3f}',
          escapar(objeto.guid), escapar(nome), pos.x, pos.z, rot.y,
          escapar(imagem), l))
        if #partes >= 300 then break end
      end
    end
  end
  return "[" .. table.concat(partes, ",") .. "]"
end

local function enviar()
  if CAMPANHA_ID == "COLE-O-ID-DA-CAMPANHA" then
    print("[MaMuSBoaRD] Configure CAMPANHA_ID e CODIGO no script.")
    return
  end
  local fundo = coletarFundo()
  local objetos = coletarObjetos()
  local corpo = string.format(
    '{"p_campanha":"%s","p_codigo":"%s","p_objetos":%s,"p_fundo":%s}',
    CAMPANHA_ID, CODIGO, objetos, fundo)
  WebRequest.custom(
    SUPABASE_URL .. "/rest/v1/rpc/tts_publicar_estado",
    "POST", true, corpo,
    { apikey = CHAVE_PUBLICA, Authorization = "Bearer " .. CHAVE_PUBLICA,
      ["Content-Type"] = "application/json" },
    function(resposta)
      if resposta.is_error or resposta.response_code >= 400 then
        -- Fallback: banco ainda sem a coluna/RPC de fundo; envia so objetos.
        local corpoAntigo = string.format(
          '{"p_campanha":"%s","p_codigo":"%s","p_objetos":%s}',
          CAMPANHA_ID, CODIGO, objetos)
        WebRequest.custom(
          SUPABASE_URL .. "/rest/v1/rpc/tts_publicar_estado",
          "POST", true, corpoAntigo,
          { apikey = CHAVE_PUBLICA, Authorization = "Bearer " .. CHAVE_PUBLICA,
            ["Content-Type"] = "application/json" },
          function(r2)
            if r2.is_error or r2.response_code >= 400 then
              print("[MaMuSBoaRD] Falha ao enviar a mesa: " ..
                tostring(r2.response_code) .. " " .. tostring(r2.text))
            end
          end)
      end
    end)
end

-- Automacao: fila de comandos fechados vinda do MaMuSBoaRD.
local function rpc(nome, corpo, callback)
  WebRequest.custom(
    SUPABASE_URL .. "/rest/v1/rpc/" .. nome, "POST", true, corpo,
    { apikey = CHAVE_PUBLICA, Authorization = "Bearer " .. CHAVE_PUBLICA,
      ["Content-Type"] = "application/json" },
    callback)
end

local function concluir(id, ok, resultado)
  rpc("tts_concluir_comando", string.format(
    '{"p_campanha":"%s","p_codigo":"%s","p_comando":"%s","p_ok":%s,"p_resultado":"%s"}',
    CAMPANHA_ID, CODIGO, id, ok and "true" or "false", escapar(resultado)),
    function() end)
end

local function executar(comando)
  local d = comando.dados or {}
  if comando.tipo == "anunciar" then
    broadcastToAll(tostring(d.texto or ""), {1, 0.85, 0.4})
    concluir(comando.id, true, "anunciado")
  elseif comando.tipo == "spawn_token" then
    local objeto = spawnObject({
      type = "Custom_Token",
      position = {x = tonumber(d.x) or 0, y = 2, z = tonumber(d.z) or 0},
      scale = {x = tonumber(d.escala) or 1, y = 1, z = tonumber(d.escala) or 1},
      callback_function = function(spawned)
        spawned.setName(tostring(d.nome or "Token"))
        concluir(comando.id, true, spawned.guid)
      end
    })
    if objeto and d.imagem and d.imagem ~= "" then
      objeto.setCustomObject({image = d.imagem, thickness = 0.1, merge_distance = 15})
    end
  elseif comando.tipo == "mover_objeto" then
    local objeto = getObjectFromGUID(tostring(d.guid or ""))
    if objeto then
      objeto.setPositionSmooth({x = tonumber(d.x) or 0, y = 2, z = tonumber(d.z) or 0})
      concluir(comando.id, true, "movido")
    else
      concluir(comando.id, false, "objeto nao encontrado")
    end
  else
    concluir(comando.id, false, "tipo desconhecido")
  end
end

local function buscarComandos()
  if CAMPANHA_ID == "COLE-O-ID-DA-CAMPANHA" then return end
  rpc("tts_buscar_comandos", string.format(
    '{"p_campanha":"%s","p_codigo":"%s"}', CAMPANHA_ID, CODIGO),
    function(resposta)
      if resposta.is_error or resposta.response_code >= 400 then return end
      local ok, comandos = pcall(function() return JSON.decode(resposta.text) end)
      if not ok or type(comandos) ~= "table" then return end
      for _, comando in ipairs(comandos) do executar(comando) end
    end)
end

function onLoad()
  print("[MaMuSBoaRD] Mesa ao vivo ligada. Enviando a cada " .. INTERVALO .. "s.")
  Wait.time(enviar, INTERVALO, -1)
  Wait.time(buscarComandos, 5, -1)
end

-- Rolagens: dado girado no Tabletop aparece no MaMuSBoaRD com o nome.
function onObjectRandomize(objeto, corDoJogador)
  Wait.time(function()
    local valor = objeto.getValue()
    if valor == nil then return end
    local nome = "Jogador"
    local jogador = Player[corDoJogador]
    if jogador and jogador.steam_name and jogador.steam_name ~= "" then
      nome = jogador.steam_name
    end
    local descricao = objeto.getName()
    if descricao == nil or descricao == "" then descricao = "dado" end
    rpc("tts_publicar_rolagem", string.format(
      '{"p_campanha":"%s","p_codigo":"%s","p_nick":"%s","p_descricao":"%s","p_resultado":"%s"}',
      CAMPANHA_ID, CODIGO, escapar(nome), escapar(descricao), escapar(tostring(valor))),
      function() end)
    broadcastToAll("[MaMuSBoaRD] " .. nome .. " rolou " .. descricao .. ": " .. tostring(valor),
      {1, 0.85, 0.4})
  end, 1.5)
end
