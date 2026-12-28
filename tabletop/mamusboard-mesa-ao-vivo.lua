-- MaMuSBoaRD x Tabletop Simulator — script da mesa ao vivo
-- 1) No MaMuSBoaRD, como mestre: Mapa > Conectar Tabletop > gerar.
-- 2) Copie ou baixe o arquivo pronto (ja vem preenchido, nao edite).
-- 3) No TTS: Modding > Scripting > Global > apague o antigo > cole
--    tudo > Save & Play. A mesa vai para o site a cada 2 segundos e os
--    comandos do site (mover token, area de efeito etc.) sao buscados
--    a cada 1 segundo. Area de efeito desenhada no site (circulo,
--    cone, linha de area) aparece aqui como contorno sobre o mapa.
--    Ping feito no site aparece aqui como aneis pulsantes na cor de
--    quem pingou, por alguns segundos, sem objeto nativo.
--    Trocar mapa pelo site troca a imagem do tabuleiro central e
--    recarrega o objeto na hora (sem rewind), mantendo exatamente
--    posicao, rotacao e escala detectadas. Na mesa do Marcelo o
--    Custom Board oficial esta em posicao (0.213, 1.575, 2.72),
--    rotacao Y 180 e escala uniforme 3.1/3.1/3.1: nunca corrigir
--    escala X e Z separadas, porque isso deforma a imagem.
--    Fog por pincel foi removido a pedido do mestre: este script
--    apaga as placas MaMuSBoaRD-fog-pincel ja criadas ao carregar,
--    sem tocar no asset de nevoa do mestre. Script antigo nao conhece esses
--    comandos, entao atualize o Global inteiro ao trocar de versao,
--    mantendo CAMPANHA_ID e CODIGO.

CAMPANHA_ID = "COLE-O-ID-DA-CAMPANHA"
CODIGO = "COLE-O-CODIGO-GERADO"
-- Sentinelas concatenadas de proposito: o preenchimento automatico do
-- site troca SO as duas atribuicoes acima. Se as comparacoes abaixo
-- usassem o placeholder inteiro, uma troca global transformaria
-- CAMPANHA_ID == placeholder em CAMPANHA_ID == proprio ID, e o script
-- nasceria eternamente "desconectado".
local PLACEHOLDER_CAMPANHA = "COLE-O-" .. "ID-DA-CAMPANHA"
local PLACEHOLDER_CODIGO = "COLE-O-" .. "CODIGO-GERADO"
VERSAO_LUA = 35 -- o site usa isto para avisar se o arquivo esta antigo

local SUPABASE_URL = "https://rolrbrtpqbchyxmjmvzr.supabase.co"
local CHAVE_PUBLICA = "sb_publishable_mJmJfELKk4O1HCTzoKxDdw_EWaiv4j1"
local INTERVALO = 2 -- publicacao do estado da mesa
local INTERVALO_COMANDOS = 1 -- busca de comandos do site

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
local fundoObjeto = nil
local ancoraAreaGuid = nil -- ancora da area de efeito (definida abaixo)
local fundoInfo = nil
local ultimoFundoUrl = nil

local function tamanhoDoObjeto(objeto)
  -- Visual (renderizadores) primeiro: asset de nuvem 3D pode ter
  -- colisor bem diferente do desenho; o que cobre o mapa e o visual.
  for _, metodo in ipairs({"getVisualBoundsNormalized", "getBoundsNormalized"}) do
    local ok, bounds = pcall(function() return objeto[metodo](objeto) end)
    if ok and type(bounds) == "table" and type(bounds.size) == "table" then
      local l = tonumber(bounds.size.x) or 0
      local e = tonumber(bounds.size.y) or 0
      local a = tonumber(bounds.size.z) or 0
      if l > 0 and a > 0 then return l, e, a end
    end
  end
  return 0, 0, 0
end

-- Fog of war, duas fontes:
-- 1) Oficial do TTS: zona type "Fog" (oculta: "FogOfWar"), com
--    getFogOfWarReveal() dizendo quem revela e o alcance.
-- 2) Asset de nevoa: objeto de nuvem que o mestre coloca sobre o mapa
--    (NAO e o fog oficial). Regra de deteccao, nesta ordem:
--    a) nome/descricao contendo fog/nevoa/cloud/nuvem/smoke/fumaca/
--       mist/neblina e tamanho >= 2x2 (miniatura chamada "Mist" nao entra);
--    b) sem nome de nevoa: objeto grande e fino com imagem
--       (>= 6x4, espessura <= 35% do menor lado), com o centro sobre o
--       tabuleiro detectado e que nao seja o proprio tabuleiro.
--    Opt-out: nome/descricao com "sem nevoa", "nao nevoa", "no fog"
--    ou "not fog" nunca vira nevoa (ex.: tile grande de cenario).
--    O console lista cada objeto tratado como nevoa e o motivo.
local nevoas = {}
local nevoaGuids = {}
local reveladores = {}
local ultimaAssinaturaNevoa = nil

local PALAVRAS_NEVOA = {"fog", "nevoa", "névoa", "cloud", "nuvem",
  "smoke", "fumaca", "fumaça", "mist", "neblina"}
local PALAVRAS_SEM_NEVOA = {"sem nevoa", "sem névoa", "nao nevoa",
  "não nevoa", "no fog", "not fog", "sem fog"}

local function textoDoObjeto(objeto)
  local nome = objeto.getName() or ""
  local ok, desc = pcall(function() return objeto.getDescription() end)
  if not ok or desc == nil then desc = "" end
  return nome, desc, string.lower(nome .. " " .. desc)
end

-- Placas do fog por pincel removido: reconhecidas so para apagar as
-- ja criadas e para nunca entrarem como token/asset de nevoa.
local NOME_PLACA_FOG = "MaMuSBoaRD-fog-pincel"
local function ehPlacaFogPincel(objeto)
  local nome = objeto.getName() or ""
  return string.sub(nome, 1, #NOME_PLACA_FOG) == NOME_PLACA_FOG
end

local function contemAlguma(texto, palavras)
  for _, p in ipairs(palavras) do
    if string.find(texto, p, 1, true) then return true end
  end
  return false
end

-- Retorna o motivo ("nome"/"tamanho") se o objeto e asset de nevoa.
local function motivoAssetNevoa(objeto)
  if objeto.guid == fundoGuid then return nil end
  if ehPlacaFogPincel(objeto) then return nil end
  local _, _, texto = textoDoObjeto(objeto)
  if contemAlguma(texto, PALAVRAS_SEM_NEVOA) then return nil end
  local l, espessura, a = tamanhoDoObjeto(objeto)
  if contemAlguma(texto, PALAVRAS_NEVOA) then
    if l >= 2 and a >= 2 then return "nome", l, a end
    return nil
  end
  if fundoInfo == nil then return nil end
  if imagemDoObjeto(objeto) == "" then return nil end
  if l < 6 or a < 4 then return nil end
  if espessura > math.max(1.5, math.min(l, a) * 0.35) then return nil end
  local pos = objeto.getPosition()
  local rad = (fundoInfo.rot or 0) * math.pi / 180
  local dx, dz = pos.x - fundoInfo.x, pos.z - fundoInfo.z
  local lx = dx * math.cos(rad) - dz * math.sin(rad)
  local lz = dx * math.sin(rad) + dz * math.cos(rad)
  if math.abs(lx) > fundoInfo.largura / 2
    or math.abs(lz) > fundoInfo.altura / 2 then
    return nil
  end
  return "tamanho", l, a
end

local function ehZona(objeto)
  local t = objeto.type
  return t == "Fog" or t == "FogOfWar" or t == "Hand" or t == "Scripting"
end

local function coletarNevoa()
  nevoas = {}
  nevoaGuids = {}
  reveladores = {}
  local descricoes = {}
  for _, objeto in ipairs(getAllObjects()) do
    if objeto.type == "Fog" or objeto.type == "FogOfWar" then
      local pos = objeto.getPosition()
      local rot = objeto.getRotation()
      local escala = objeto.getScale()
      local l, a = math.abs(escala.x or 0), math.abs(escala.z or 0)
      if l > 0 and a > 0 then
        table.insert(nevoas, {x = pos.x, z = pos.z, largura = l, altura = a,
          rot = rot.y, asset = false, imagem = ""})
        nevoaGuids[objeto.guid] = true
        table.insert(descricoes, objeto.guid .. ":oficial")
      end
    elseif not ehZona(objeto) then
      local motivo, l, a = motivoAssetNevoa(objeto)
      if motivo then
        local pos = objeto.getPosition()
        local rot = objeto.getRotation()
        table.insert(nevoas, {x = pos.x, z = pos.z, largura = l, altura = a,
          rot = rot.y, asset = true, imagem = imagemDoObjeto(objeto)})
        nevoaGuids[objeto.guid] = true
        local nome = textoDoObjeto(objeto)
        table.insert(descricoes, string.format(
          '%s:asset/%s "%s" tipo=%s %.1fx%.1f',
          objeto.guid, motivo, nome, tostring(objeto.type), l, a))
      end
    end
    if not nevoaGuids[objeto.guid] and not ehPlacaFogPincel(objeto) then
      local ok, rev = pcall(function() return objeto.getFogOfWarReveal() end)
      if ok and type(rev) == "table" and rev.reveal then
        local pos = objeto.getPosition()
        table.insert(reveladores, {x = pos.x, z = pos.z, alcance = tonumber(rev.range) or 5})
      end
    end
  end
  local assinatura = table.concat(descricoes, ";") .. "|" .. #reveladores
  if assinatura ~= ultimaAssinaturaNevoa then
    print("[MaMuSBoaRD] Nevoa (fog of war): " .. #nevoas ..
      " area(s) | reveladores: " .. #reveladores)
    for _, d in ipairs(descricoes) do
      print("[MaMuSBoaRD]   nevoa -> " .. d)
    end
    if #nevoas == 0 then
      print("[MaMuSBoaRD]   nenhuma. Asset de nuvem nao detectado? " ..
        "Renomeie o objeto incluindo 'nevoa' ou 'fog'.")
    end
    ultimaAssinaturaNevoa = assinatura
  end
end

local function pontoNaNevoa(x, z)
  for _, n in ipairs(nevoas) do
    local rad = (n.rot or 0) * math.pi / 180
    local dx, dz = x - n.x, z - n.z
    local lx = dx * math.cos(rad) - dz * math.sin(rad)
    local lz = dx * math.sin(rad) + dz * math.cos(rad)
    if math.abs(lx) <= n.largura / 2 and math.abs(lz) <= n.altura / 2 then
      return true
    end
  end
  return false
end

local function pontoRevelado(x, z)
  for _, r in ipairs(reveladores) do
    local dx, dz = x - r.x, z - r.z
    if dx * dx + dz * dz <= r.alcance * r.alcance then return true end
  end
  return false
end

local function nevoaJson()
  local partes = {}
  for _, n in ipairs(nevoas) do
    table.insert(partes, string.format(
      '{"x":%.3f,"z":%.3f,"largura":%.3f,"altura":%.3f,"rot":%.1f,"asset":%s,"imagem":"%s"}',
      n.x, n.z, n.largura, n.altura, n.rot or 0,
      n.asset and "true" or "false", escapar(n.imagem or "")))
  end
  local revs = {}
  for _, r in ipairs(reveladores) do
    table.insert(revs, string.format('{"x":%.3f,"z":%.3f,"alcance":%.3f}',
      r.x, r.z, r.alcance))
  end
  return '"nevoa":[' .. table.concat(partes, ",") ..
    '],"reveladores":[' .. table.concat(revs, ",") .. ']'
end

-- O mapa costuma ser um tabuleiro/tile grande SOBRE a mesa (sem nome),
-- nao a mesa em si. Entao o fundo e o maior objeto fino com imagem.
-- Roda ANTES da nevoa: a deteccao de asset usa a area do tabuleiro e
-- nunca trata o proprio tabuleiro como nuvem.
local function detectarFundo()
  local candidatos = {}
  if Tables ~= nil and Tables.getTableObject ~= nil then
    local ok, obj = pcall(function() return Tables.getTableObject() end)
    if ok and obj ~= nil then table.insert(candidatos, obj) end
  end
  for _, objeto in ipairs(getAllObjects()) do
    table.insert(candidatos, objeto)
  end
  local melhor, melhorUrl, melhorArea, melhorL, melhorA, melhorEsp = nil, "", 0, 0, 0, 0
  for _, objeto in ipairs(candidatos) do
    local url = imagemDoObjeto(objeto)
    local _, _, texto = textoDoObjeto(objeto)
    -- Nuvem nomeada nunca e o fundo, mesmo se for o maior objeto.
    if url ~= "" and not contemAlguma(texto, PALAVRAS_NEVOA)
      and not ehPlacaFogPincel(objeto)
      and not string.find(texto, "mamusboard-area", 1, true) then
      local l, espessura, a = tamanhoDoObjeto(objeto)
      local area = l * a
      -- fundo de verdade: grande e fino (tabuleiro, tile, mesa custom)
      if area > melhorArea and l >= 8 and a >= 8 and espessura <= 3 then
        melhor, melhorUrl, melhorArea, melhorL, melhorA, melhorEsp = objeto, url, area, l, a, espessura
      end
    end
  end
  if melhor == nil then
    fundoGuid = nil
    fundoObjeto = nil
    fundoInfo = nil
    if ultimoFundoUrl ~= "" then
      print("[MaMuSBoaRD] Nenhum fundo encontrado (nenhum tabuleiro grande com imagem).")
      ultimoFundoUrl = ""
    end
    return
  end
  fundoGuid = melhor.guid
  fundoObjeto = melhor
  if ultimoFundoUrl ~= melhorUrl then
    print("[MaMuSBoaRD] Fundo da mesa: " .. melhorUrl)
    ultimoFundoUrl = melhorUrl
  end
  local pos = melhor.getPosition()
  local rot = melhor.getRotation()
  fundoInfo = {url = melhorUrl, x = pos.x, z = pos.z, y = pos.y,
    espessura = melhorEsp, largura = melhorL, altura = melhorA, rot = rot.y}
end

-- Area de efeito vinda do site: contorno desenhado com vector lines
-- do Global, em coordenadas do mundo, acima do tabuleiro. Nao e token, nao
-- entra na lista de objetos, nao revela nevoa. Uma area ativa por vez:
-- desenhar outra substitui; limpar_area remove.
local areaAtual = nil -- {id,modo,ilx,ilz,flx,flz,nick}
local linhasAreaAtual = nil
local MEIO_ANGULO_CONE = math.atan(0.5) -- largura no fim = comprimento

local function alturaArea()
  if fundoInfo ~= nil then
    return (fundoInfo.y or 1) + (fundoInfo.espessura or 0) / 2 + 0.9
  end
  return 2.0
end

-- Ping do site no Tabletop: aneis em vector lines (sem objeto nativo,
-- nada vira moeda), na cor de quem pingou, acima do mapa e da nevoa.
-- Convive com a area ativa: o desenho final soma as duas coisas.
-- Maximo 6 pings vivos; cada um dura ~3,5s pulsando e some sozinho.
local pingsAtivos = {} -- {x,z,cor={r,g,b},nick,idade}
local pulsoPingAgendado = false

local function corHexParaRgb(hex)
  local r, g, b = tostring(hex or ""):match("^#(%x%x)(%x%x)(%x%x)$")
  if r == nil then return {1, 0.84, 0.31} end
  return {tonumber(r, 16) / 255, tonumber(g, 16) / 255, tonumber(b, 16) / 255}
end

local function linhasDosPings()
  local linhas = {}
  local y = alturaArea() + 0.25
  for _, ping in ipairs(pingsAtivos) do
    -- Pulso: anel externo cresce e volta; anel interno fixo marca o ponto.
    local fase = (ping.idade % 1.0)
    local raioExterno = 0.45 + fase * 1.15
    for _, anel in ipairs({{raioExterno, 0.16}, {0.42, 0.22}}) do
      local pontos = {}
      for i = 0, 40 do
        local a = 2 * math.pi * i / 40
        table.insert(pontos, {ping.x + math.cos(a) * anel[1], y,
          ping.z + math.sin(a) * anel[1]})
      end
      table.insert(linhas, {points = pontos, color = ping.cor,
        thickness = anel[2], rotation = {0, 0, 0}})
    end
    -- Cruz no centro para o ponto exato nao se perder no anel.
    table.insert(linhas, {points = {{ping.x - 0.35, y, ping.z},
      {ping.x + 0.35, y, ping.z}}, color = ping.cor,
      thickness = 0.14, rotation = {0, 0, 0}})
    table.insert(linhas, {points = {{ping.x, y, ping.z - 0.35},
      {ping.x, y, ping.z + 0.35}}, color = ping.cor,
      thickness = 0.14, rotation = {0, 0, 0}})
  end
  return linhas
end

local function redesenharLinhas()
  local linhas = {}
  if linhasAreaAtual ~= nil then
    for _, linha in ipairs(linhasAreaAtual) do table.insert(linhas, linha) end
  end
  for _, linha in ipairs(linhasDosPings()) do table.insert(linhas, linha) end
  pcall(function() Global.setVectorLines(linhas) end)
end

local function agendarPulsoPing()
  if pulsoPingAgendado then return end
  pulsoPingAgendado = true
  Wait.time(function()
    pulsoPingAgendado = false
    local vivos = {}
    for _, ping in ipairs(pingsAtivos) do
      ping.idade = ping.idade + 0.25
      if ping.idade < 3.5 then table.insert(vivos, ping) end
    end
    pingsAtivos = vivos
    redesenharLinhas()
    if #pingsAtivos > 0 then agendarPulsoPing() end
  end, 0.25)
end

local function mostrarPingTabletop(d)
  local x, z = tonumber(d.x), tonumber(d.z)
  if x == nil or z == nil then return false, "coordenada invalida" end
  local nick = tostring(d.nick or "Jogador")
  table.insert(pingsAtivos, {x = x, z = z,
    cor = corHexParaRgb(d.cor), nick = nick, idade = 0})
  while #pingsAtivos > 6 do table.remove(pingsAtivos, 1) end
  redesenharLinhas()
  agendarPulsoPing()
  broadcastToAll("📍 " .. nick .. " pingou no mapa", corHexParaRgb(d.cor))
  print("[MaMuSBoaRD] Ping de " .. nick .. " em " ..
    string.format("%.1f,%.1f", x, z) .. " (" .. #pingsAtivos .. " vivo(s))")
  return true, "ping desenhado"
end

local function apagarAncoraArea()
  if ancoraAreaGuid ~= nil then
    local antiga = getObjectFromGUID(ancoraAreaGuid)
    if antiga ~= nil then destroyObject(antiga) end
    ancoraAreaGuid = nil
  end
  for _, objeto in ipairs(getAllObjects()) do
    if objeto.getName() == "MaMuSBoaRD-area" then destroyObject(objeto) end
  end
end

local function pontosArco(ox, y, oz, raio, angulo, meiaAbertura, segmentos)
  local pontos = {}
  for i = 0, segmentos do
    local a = angulo - meiaAbertura + (2 * meiaAbertura) * i / segmentos
    table.insert(pontos, {ox + math.cos(a) * raio, y, oz + math.sin(a) * raio})
  end
  return pontos
end

local function desenharAreaTabletop(d, comandoId)
  local ox, oz = tonumber(d.ox) or 0, tonumber(d.oz) or 0
  local fx, fz = tonumber(d.fx) or 0, tonumber(d.fz) or 0
  local dx, dz = fx - ox, fz - oz
  local alcance = math.sqrt(dx * dx + dz * dz)
  if alcance < 0.1 then return false, "alcance invalido" end
  local angulo = math.atan2(dz, dx)
  local y = alturaArea()
  local corBorda = {0.83, 0.69, 0.22}
  local corMiolo = {0.76, 0.12, 0.20}
  local linhas = {}
  local function linha(pontos, cor, espessura)
    table.insert(linhas, {points = pontos, color = cor, thickness = espessura, rotation = {0, 0, 0}})
  end
  if d.modo == "circulo" then
    linha(pontosArco(ox, y, oz, alcance, 0, math.pi, 64), corBorda, 0.35)
    linha(pontosArco(ox, y, oz, alcance * 0.66, 0, math.pi, 40), corMiolo, 0.12)
    linha(pontosArco(ox, y, oz, alcance * 0.33, 0, math.pi, 32), corMiolo, 0.12)
  elseif d.modo == "cone" then
    local contorno = {{ox, y, oz}}
    for _, p in ipairs(pontosArco(ox, y, oz, alcance, angulo, MEIO_ANGULO_CONE, 24)) do
      table.insert(contorno, p)
    end
    table.insert(contorno, {ox, y, oz})
    linha(contorno, corBorda, 0.35)
    linha(pontosArco(ox, y, oz, alcance * 0.66, angulo, MEIO_ANGULO_CONE, 18), corMiolo, 0.12)
    linha(pontosArco(ox, y, oz, alcance * 0.33, angulo, MEIO_ANGULO_CONE, 12), corMiolo, 0.12)
  elseif d.modo == "faixa" then
    local ux, uz = dx / alcance, dz / alcance
    local px, pz = -uz * 0.5, ux * 0.5
    linha({
      {ox + px, y, oz + pz}, {fx + px, y, fz + pz},
      {fx - px, y, fz - pz}, {ox - px, y, oz - pz}, {ox + px, y, oz + pz}
    }, corBorda, 0.35)
  else
    return false, "modo de area desconhecido"
  end
  linha({{ox, y, oz}, {fx, y, fz}}, corBorda, 0.12)
  apagarAncoraArea()
  -- Global desenha em coordenadas do mundo: sem ancora invisivel que
  -- possa nascer sob o tabuleiro ou dentro da nevoa e sumir.
  linhasAreaAtual = linhas
  local ok, erro = pcall(redesenharLinhas)
  if not ok then return false, "nao consegui desenhar a area: " .. tostring(erro) end
  local okLer, lidas = pcall(function() return Global.getVectorLines() end)
  print("[MaMuSBoaRD] Area: " .. #linhas .. " linha(s) enviadas, " ..
    (okLer and type(lidas) == "table" and #lidas or -1) ..
    " linha(s) no mundo, centro " .. string.format("%.1f,%.1f", ox, oz) ..
    " raio/alcance " .. string.format("%.1f", alcance) .. " altura " ..
    string.format("%.2f", y))
  areaAtual = {
    id = comandoId, modo = d.modo,
    ilx = tonumber(d.ilx) or 0, ilz = tonumber(d.ilz) or 0,
    flx = tonumber(d.flx) or 0, flz = tonumber(d.flz) or 0,
    nick = tostring(d.nick or "")
  }
  print("[MaMuSBoaRD] Area de efeito (" .. tostring(d.modo) ..
    ") desenhada no Tabletop.")
  return true, "area desenhada"
end

local function limparAreaTabletop()
  linhasAreaAtual = nil
  redesenharLinhas() -- limpa so a area; ping vivo continua
  apagarAncoraArea()
  areaAtual = nil
  print("[MaMuSBoaRD] Area de efeito limpa.")
end

local function areaJson()
  if areaAtual == nil then return nil end
  return string.format(
    '"area":{"id":"%s","modo":"%s","inicio":{"lx":%.3f,"lz":%.3f},"fim":{"lx":%.3f,"lz":%.3f},"nick":"%s"}',
    escapar(areaAtual.id or ""), escapar(areaAtual.modo or ""),
    areaAtual.ilx, areaAtual.ilz, areaAtual.flx, areaAtual.flz,
    escapar(areaAtual.nick or ""))
end

local function apagarPlacasFogPincel()
  local placas = {}
  for _, objeto in ipairs(getAllObjects()) do
    if ehPlacaFogPincel(objeto) then table.insert(placas, objeto) end
  end
  for _, placa in ipairs(placas) do destroyObject(placa) end
  if #placas > 0 then
    print("[MaMuSBoaRD] Fog por pincel removido: " .. #placas ..
      " placa(s) apagada(s) do Tabletop.")
  end
  return #placas
end

local function fundoJson()
  local area = areaJson()
  if fundoInfo == nil then
    local partes = {}
    if #nevoas > 0 then table.insert(partes, nevoaJson()) end
    if area ~= nil then table.insert(partes, area) end
    table.insert(partes, 1, '"versao_lua":' .. VERSAO_LUA)
    return "{" .. table.concat(partes, ",") .. "}"
  end
  local base = string.format(
    '"versao_lua":' .. VERSAO_LUA .. ',"url":"%s","x":%.3f,"z":%.3f,"largura":%.3f,"altura":%.3f,"rot":%.1f,%s',
    escapar(fundoInfo.url), fundoInfo.x, fundoInfo.z,
    fundoInfo.largura, fundoInfo.altura, fundoInfo.rot, nevoaJson())
  if area ~= nil then base = base .. "," .. area end
  return "{" .. base .. "}"
end

local function coletarObjetos()
  local partes = {}
  for _, objeto in ipairs(getAllObjects()) do
    if objeto.guid ~= fundoGuid and not ehZona(objeto)
      and objeto.guid ~= ancoraAreaGuid
      and not ehPlacaFogPincel(objeto)
      and not nevoaGuids[objeto.guid] then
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
        local ignora = objeto.ignore_fog_of_war == true
        local oculto = (not ignora) and pontoNaNevoa(pos.x, pos.z)
          and not pontoRevelado(pos.x, pos.z)
        table.insert(partes, string.format(
          '{"guid":"%s","nome":"%s","x":%.3f,"z":%.3f,"rot":%.1f,"imagem":"%s","largura":%.3f,"oculto":%s,"ignoraNevoa":%s}',
          escapar(objeto.guid), escapar(nome), pos.x, pos.z, rot.y,
          escapar(imagem), l, oculto and "true" or "false",
          ignora and "true" or "false"))
        if #partes >= 300 then break end
      end
    end
  end
  return "[" .. table.concat(partes, ",") .. "]"
end

local enviando = 0 -- contador: so a requisicao mais nova destrava
local codigoInvalidoAvisado = false
local ciclosAguardandoCodigo = 0
local function enviar()
  if CAMPANHA_ID == PLACEHOLDER_CAMPANHA or CODIGO == PLACEHOLDER_CODIGO then
    if not codigoInvalidoAvisado then
      codigoInvalidoAvisado = true
      print("[MaMuSBoaRD] Desconectado: configure CAMPANHA_ID e CODIGO no script e de Save & Play.")
    end
    return
  end
  -- Codigo invalido: tenta de novo so a cada ~15s, sem spam no console.
  -- Quando o mestre colar o codigo certo e der Save & Play, reconecta.
  if ciclosAguardandoCodigo > 0 then
    ciclosAguardandoCodigo = ciclosAguardandoCodigo - 1
    return
  end
  if enviando > 0 then return end -- nao empilha nem deixa estado velho passar na frente
  enviando = enviando + 1
  local meuEnvio = enviando
  Wait.time(function() if enviando == meuEnvio then enviando = 0 end end, 4) -- trava de seguranca
  if linhasAreaAtual ~= nil or #pingsAtivos > 0 then
    redesenharLinhas()
  end
  detectarFundo()
  coletarNevoa()
  local fundo = fundoJson()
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
      if enviando == meuEnvio then enviando = 0 end
      if not resposta.is_error and resposta.response_code < 400
        and codigoInvalidoAvisado then
        codigoInvalidoAvisado = false
        print("[MaMuSBoaRD] Reconectado: mesa publicada no site.")
      end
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
              local texto = tostring(r2.text or "")
              if string.find(texto, "digo de conex", 1, true) then
                ciclosAguardandoCodigo = 7 -- enviar roda ~2s: nova tentativa em ~15s
                if not codigoInvalidoAvisado then
                  codigoInvalidoAvisado = true
                  print("[MaMuSBoaRD] Desconectado: codigo de conexao invalido. No site, gere um codigo novo, cole CAMPANHA_ID e CODIGO neste script e de Save & Play.")
                end
              else
                print("[MaMuSBoaRD] Falha ao enviar a mesa: " ..
                  tostring(r2.response_code) .. " " .. texto)
              end
            else
              if codigoInvalidoAvisado then
                codigoInvalidoAvisado = false
                print("[MaMuSBoaRD] Reconectado: mesa publicada no site.")
              end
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


-- Trocar mapa do centro: troca so a imagem do tabuleiro detectado,
-- mantendo posicao, rotacao e escala. O site ja recorta o centro da
-- imagem na proporcao do tabuleiro, entao nao deforma.
-- IMPORTANTE (API oficial do TTS): setCustomObject em objeto ja
-- existente NAO atualiza o visual sozinho; e obrigatorio chamar
-- reload() depois, senao a textura nova so aparece apos rewind ou
-- recarregar a mesa. reload() apaga e renasce o objeto no mesmo
-- lugar e devolve a referencia nova (a antiga fica invalida), entao
-- guardamos a transformacao antes, travamos o tabuleiro novo durante
-- o carregamento para nao derrubar tokens, esperamos loading_custom
-- terminar e so entao confirmamos sucesso ao site. Tokens, fog do
-- asset, area e ping ficam onde estavam; nada de rewind.
local function trocarMapaTabletop(d, concluirTroca)
  local url = tostring(d.url or "")
  if not string.match(url, "^https://") then
    concluirTroca(false, "url do mapa invalida")
    return
  end
  detectarFundo()
  local objeto = fundoObjeto
  if objeto == nil or fundoInfo == nil then
    concluirTroca(false, "nenhum tabuleiro central com imagem encontrado")
    return
  end
  -- Copias por valor: reload() renasce o objeto e nao pode alterar
  -- o transform oficial guardado (na mesa atual, escala uniforme
  -- 3.1/3.1/3.1 e rotacao Y 180).
  local posBruta = objeto.getPosition()
  local rotBruta = objeto.getRotation()
  local escalaBruta = objeto.getScale()
  local posAntes = {x = posBruta.x, y = posBruta.y, z = posBruta.z}
  local rotAntes = {x = rotBruta.x, y = rotBruta.y, z = rotBruta.z}
  local escalaAntes = {x = escalaBruta.x, y = escalaBruta.y, z = escalaBruta.z}
  local travadoAntes = objeto.locked == true
  local largAntes, _, altAntes = tamanhoDoObjeto(objeto)
  local nome = tostring(d.nome or "Mapa da mesa")
  local okCustom, custom = pcall(function() return objeto.getCustomObject() end)
  if not okCustom or type(custom) ~= "table" then custom = {} end
  custom.image = url
  if custom.image_secondary ~= nil then custom.image_secondary = url end
  if custom.diffuse ~= nil then custom.diffuse = url end
  local ok, erro = pcall(function() objeto.setCustomObject(custom) end)
  if not ok then
    concluirTroca(false, "nao consegui trocar a imagem do tabuleiro: " .. tostring(erro))
    return
  end
  -- Forca a textura nova a aparecer agora, sem rewind.
  local okReload, novoObjeto = pcall(function() return objeto.reload() end)
  if not okReload or novoObjeto == nil then
    concluirTroca(false, "nao consegui recarregar o tabuleiro com o mapa novo: " ..
      tostring(novoObjeto))
    return
  end
  objeto = novoObjeto
  fundoObjeto = objeto
  fundoGuid = objeto.guid
  local function restaurarTransformacao()
    pcall(function()
      objeto.setPosition(posAntes)
      objeto.setRotation(rotAntes)
      objeto.setScale(escalaAntes)
    end)
  end
  pcall(function() objeto.locked = true end)
  restaurarTransformacao()
  -- reload() deleta e renasce: a referencia devolvida pode morrer de
  -- novo durante o carregamento. Em vez de declarar que sumiu,
  -- readquire o tabuleiro renascido pelo guid, pela imagem nova ou
  -- pela posicao oficial do centro.
  local guidAntes = objeto.guid
  local function readquirirTabuleiro()
    local okVivo, destruido = pcall(function() return objeto.isDestroyed() end)
    if objeto ~= nil and not (okVivo and destruido) then return objeto end
    local porGuid = getObjectFromGUID(guidAntes)
    if porGuid ~= nil then objeto = porGuid; fundoObjeto = objeto; fundoGuid = objeto.guid; return objeto end
    local melhor, melhorDist = nil, 999
    for _, candidato in ipairs(getAllObjects()) do
      if imagemDoObjeto(candidato) == url then
        local pos = candidato.getPosition()
        local dist = math.abs(pos.x - posAntes.x) + math.abs(pos.z - posAntes.z)
        if dist < melhorDist then melhor, melhorDist = candidato, dist end
      end
    end
    if melhor ~= nil and melhorDist < 5 then
      objeto = melhor; fundoObjeto = objeto; fundoGuid = objeto.guid
      pcall(function() objeto.locked = true end)
      restaurarTransformacao()
      return objeto
    end
    return nil
  end
  local concluido = false
  local function finalizar(carregou, motivo)
    if concluido then return end
    concluido = true
    -- Espera curta para os bounds do objeto renascido assentarem,
    -- restaura o transform oficial exato e so entao confirma.
    -- SEM correcao separada de escala X/Z: ela forçava o footprint
    -- antigo sobre imagem de outra proporcao e esticava o mapa.
    -- Quem garante cobrir o centro sem deformar e o recorte do site
    -- na proporcao do tabuleiro; aqui a escala fica uniforme/intacta.
    Wait.time(function()
      if readquirirTabuleiro() == nil then
        print("[MaMuSBoaRD] Mapa nao confirmou carregamento: tabuleiro nao reapareceu apos reload")
        concluirTroca(false, "o tabuleiro nao reapareceu apos recarregar o mapa")
        return
      end
      restaurarTransformacao()
      local largDepois, _, altDepois = tamanhoDoObjeto(objeto)
      local escalaFinal = objeto.getScale()
      pcall(function() objeto.locked = travadoAntes end)
      detectarFundo()
      coletarNevoa()
      redesenharLinhas()
      print(string.format(
        "[MaMuSBoaRD] Troca de mapa: centro %.2fx%.2f -> %.2fx%.2f, " ..
        "posicao %.3f/%.3f/%.3f, rotacao %.1f/%.1f/%.1f, escala %.3f/%.3f/%.3f",
        largAntes, altAntes, largDepois, altDepois,
        posAntes.x, posAntes.y, posAntes.z,
        rotAntes.x, rotAntes.y, rotAntes.z,
        escalaFinal.x, escalaFinal.y, escalaFinal.z))
      if carregou then
        broadcastToAll("🗺️ Mapa da mesa: " .. nome, {1, 0.85, 0.4})
        concluirTroca(true, "mapa trocado: " .. nome)
      else
        print("[MaMuSBoaRD] Mapa nao confirmou carregamento: " .. tostring(motivo))
        concluirTroca(false, motivo)
      end
      Wait.time(enviar, 0.7)
    end, 0.5)
  end
  -- Espera a imagem nova baixar/carregar de verdade antes de dizer
  -- que trocou. loading_custom/spawning sao os sinais oficiais.
  Wait.time(function()
    Wait.condition(
      function()
        if readquirirTabuleiro() == nil then
          finalizar(false, "o tabuleiro nao reapareceu apos recarregar o mapa")
        else
          finalizar(true)
        end
      end,
      function()
        local atual = readquirirTabuleiro()
        if atual == nil then return false end
        return atual.loading_custom ~= true and atual.spawning ~= true
          and imagemDoObjeto(atual) == url
      end,
      25,
      function()
        finalizar(false, "o Tabletop demorou demais para carregar a imagem do mapa")
      end)
  end, 0.3)
end

local function executar(comando)
  local d = comando.dados or {}
  if comando.tipo == "anunciar" and type(d.fog_pincel) == "table" then
    -- Comando antigo do fog por pincel removido: so apaga placas.
    apagarPlacasFogPincel()
    concluir(comando.id, true, "fog pincel removido")
  elseif comando.tipo == "anunciar" then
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
        Wait.time(enviar, 0.7)
      end
    })
    if objeto and d.imagem and d.imagem ~= "" then
      objeto.setCustomObject({image = d.imagem, thickness = 0.1, merge_distance = 15})
    end
  elseif comando.tipo == "mover_objeto" then
    local objeto = getObjectFromGUID(tostring(d.guid or ""))
    if objeto then
      local atual = objeto.getPosition()
      objeto.setPositionSmooth({x = tonumber(d.x) or atual.x, y = atual.y + 0.5, z = tonumber(d.z) or atual.z}, false, false)
      print("[MaMuSBoaRD] Token movido pelo site: " .. tostring(objeto.getName()))
      concluir(comando.id, true, "movido")
      Wait.time(enviar, 0.7) -- confirma a posicao nova no site sem esperar o ciclo
    else
      concluir(comando.id, false, "objeto nao encontrado")
    end
  elseif comando.tipo == "area_efeito" then
    local ok, resultado = desenharAreaTabletop(d, comando.id)
    concluir(comando.id, ok, resultado)
    if ok then Wait.time(enviar, 0.7) end -- eco da area volta rapido ao site
  elseif comando.tipo == "ping_mesa" then
    local ok, resultado = mostrarPingTabletop(d)
    concluir(comando.id, ok, resultado)
  elseif comando.tipo == "trocar_mapa" then
    trocarMapaTabletop(d, function(ok, resultado)
      concluir(comando.id, ok, resultado)
    end)
  elseif comando.tipo == "limpar_area" then
    limparAreaTabletop()
    concluir(comando.id, true, "area limpa")
    Wait.time(enviar, 0.7)
  else
    concluir(comando.id, false, "tipo desconhecido")
  end
end

local buscandoComandos = 0
local function buscarComandos()
  if CAMPANHA_ID == PLACEHOLDER_CAMPANHA or CODIGO == PLACEHOLDER_CODIGO then return end
  if buscandoComandos > 0 then return end
  buscandoComandos = buscandoComandos + 1
  local minhaBusca = buscandoComandos
  Wait.time(function() if buscandoComandos == minhaBusca then buscandoComandos = 0 end end, 4)
  rpc("tts_buscar_comandos", string.format(
    '{"p_campanha":"%s","p_codigo":"%s"}', CAMPANHA_ID, CODIGO),
    function(resposta)
      if buscandoComandos == minhaBusca then buscandoComandos = 0 end
      if resposta.is_error or resposta.response_code >= 400 then return end
      local ok, comandos = pcall(function() return JSON.decode(resposta.text) end)
      if not ok or type(comandos) ~= "table" then return end
      for _, comando in ipairs(comandos) do executar(comando) end
    end)
end

function onLoad()
  apagarAncoraArea()
  apagarPlacasFogPincel()
  print("[MaMuSBoaRD] Mesa ao vivo ligada. Estado a cada " .. INTERVALO ..
    "s, comandos do site a cada " .. INTERVALO_COMANDOS .. "s.")
  Wait.time(enviar, INTERVALO, -1)
  Wait.time(buscarComandos, INTERVALO_COMANDOS, -1)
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
