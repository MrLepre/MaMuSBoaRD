-- MaMuSBoaRD x Tabletop Simulator — script da mesa ao vivo
-- 1) No MaMuSBoaRD, campanha como mestre, Mapa Tatico, gere o codigo.
-- 2) No TTS: Modding > Scripting, cole no Global, troque os valores.
-- 3) Salve e rode. A mesa vai para o site a cada 2 segundos e os
--    comandos do site (mover token, area de efeito etc.) sao buscados
--    a cada 1 segundo. Area de efeito desenhada no site (circulo,
--    cone, linha de area) aparece aqui como contorno sobre o mapa.
--    Fog pintado com o pincel no site (ferramenta Nevoa do mestre)
--    aparece aqui como placas de nuvem travadas sobre o mapa;
--    revelar/desfazer/limpar no site reflete aqui, sem tocar no
--    asset de nevoa do mestre. Script antigo nao conhece esses
--    comandos, entao atualize o Global inteiro ao trocar de versao,
--    mantendo CAMPANHA_ID e CODIGO.

CAMPANHA_ID = "COLE-O-ID-DA-CAMPANHA"
CODIGO = "COLE-O-CODIGO-GERADO"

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

-- Placas do fog pintado no site: nome reconhecivel, fora de tokens,
-- fora da deteccao de asset de nevoa e fora do fundo. A descricao
-- tambem leva "sem nevoa" como opt-out extra da deteccao por nome.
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
    fundoInfo = nil
    if ultimoFundoUrl ~= "" then
      print("[MaMuSBoaRD] Nenhum fundo encontrado (nenhum tabuleiro grande com imagem).")
      ultimoFundoUrl = ""
    end
    return
  end
  fundoGuid = melhor.guid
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
  local ok, erro = pcall(function() Global.setVectorLines(linhas) end)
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
  pcall(function() Global.setVectorLines({}) end)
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

-- Fog pintado no site espelhado aqui: cada regiao "esconder" vira
-- placas circulares de nuvem (disco nativo Checker_White tingido
-- de azul-acinzentado translucido, sem depender de imagem externa)
-- travadas e nao
-- interagiveis sobre o mapa. Tracos vem em coordenadas locais do
-- tabuleiro, na ordem pintada: esconder adiciona discos, revelar
-- remove os discos da regiao. Sincronizacao idempotente por versao:
-- comando repetido ou velho nao redesenha nem duplica placa.
-- Limites de performance: ate 60 discos por traco e 220 no total;
-- traco longo aumenta o espacamento entre discos em vez de virar
-- centenas de objetos.
local MAX_DISCOS_TRACO = 60
local MAX_DISCOS_FOG = 220
local fogPincelVersao = -1 -- versao aplicada; -1 = nenhuma nesta sessao
local fogPincelPlacas = 0

local function alturaFogPincel()
  if fundoInfo ~= nil then
    return (fundoInfo.y or 1) + (fundoInfo.espessura or 0) / 2 + 0.55
  end
  return 1.6
end

local function localParaMundoFog(lx, lz)
  if fundoInfo == nil then return lx, lz end
  local rad = (fundoInfo.rot or 0) * math.pi / 180
  local cos, sen = math.cos(rad), math.sin(rad)
  return fundoInfo.x + lx * cos + lz * sen,
    fundoInfo.z - lx * sen + lz * cos
end

-- Amostra o traco em centros de disco com espacamento ~raio (discos
-- se sobrepoem e cobrem a faixa pintada), respeitando o teto.
local function centrosDoTraco(traco)
  local pontos = traco.p or {}
  local raio = tonumber(traco.r) or 1
  if raio < 0.15 then raio = 0.15 end
  if raio > 4 then raio = 4 end
  local centros = {}
  if #pontos == 0 then return centros, raio end
  local comprimento = 0
  for i = 2, #pontos do
    local dx = (tonumber(pontos[i][1]) or 0) - (tonumber(pontos[i - 1][1]) or 0)
    local dz = (tonumber(pontos[i][2]) or 0) - (tonumber(pontos[i - 1][2]) or 0)
    comprimento = comprimento + math.sqrt(dx * dx + dz * dz)
  end
  local passo = math.max(raio, comprimento / MAX_DISCOS_TRACO)
  local acumulado = passo -- primeiro ponto sempre entra
  for i = 1, #pontos do
    local x = tonumber(pontos[i][1]) or 0
    local z = tonumber(pontos[i][2]) or 0
    if i > 1 then
      local dx = x - (tonumber(pontos[i - 1][1]) or 0)
      local dz = z - (tonumber(pontos[i - 1][2]) or 0)
      acumulado = acumulado + math.sqrt(dx * dx + dz * dz)
    end
    if acumulado >= passo or i == #pontos then
      table.insert(centros, {x = x, z = z})
      acumulado = 0
      if #centros >= MAX_DISCOS_TRACO then break end
    end
  end
  return centros, raio
end

local function apagarPlacasFogPincel()
  local placas = {}
  for _, objeto in ipairs(getAllObjects()) do
    if ehPlacaFogPincel(objeto) then table.insert(placas, objeto) end
  end
  for _, placa in ipairs(placas) do destroyObject(placa) end
end

local function aplicarFogPincel(d)
  local versao = tonumber(d.versao)
  if versao == nil then return false, "fog pincel sem versao" end
  if versao <= fogPincelVersao then
    print("[MaMuSBoaRD] Fog pincel v" .. versao ..
      " ignorado: v" .. fogPincelVersao .. " ja aplicada (" ..
      fogPincelPlacas .. " placa(s)).")
    return true, "fog pincel v" .. versao .. " ja aplicado"
  end
  detectarFundo()
  local discos = {}
  for _, traco in ipairs(d.tracos or {}) do
    local centros, raio = centrosDoTraco(traco)
    if traco.m == "r" then
      -- Revelar fura so as placas pintadas, nunca o asset do mestre.
      local restantes = {}
      for _, disco in ipairs(discos) do
        local furado = false
        for _, c in ipairs(centros) do
          local dx, dz = disco.x - c.x, disco.z - c.z
          local alcance = raio + disco.r * 0.35
          if dx * dx + dz * dz <= alcance * alcance then
            furado = true
            break
          end
        end
        if not furado then table.insert(restantes, disco) end
      end
      discos = restantes
    else
      for _, c in ipairs(centros) do
        if #discos < MAX_DISCOS_FOG then
          table.insert(discos, {x = c.x, z = c.z, r = raio})
        end
      end
    end
  end
  apagarPlacasFogPincel()
  local y = alturaFogPincel()
  local rotY = fundoInfo ~= nil and (fundoInfo.rot or 0) or 0
  local criadas = 0
  for _, disco in ipairs(discos) do
    local wx, wz = localParaMundoFog(disco.x, disco.z)
    local diametro = disco.r * 2 * 1.15
    local ok, placa = pcall(function()
      return spawnObject({
        type = "Checker_White",
        position = {x = wx, y = y, z = wz},
        rotation = {x = 0, y = rotY, z = 0},
        scale = {x = diametro, y = 0.6, z = diametro},
        callback_function = function(spawned)
          spawned.setName(NOME_PLACA_FOG)
          spawned.setDescription("sem nevoa - fog pintado no MaMuSBoaRD v" .. versao)
          spawned.interactable = false
          pcall(function() spawned.setColorTint({0.72, 0.79, 0.88, 0.88}) end)
          pcall(function() spawned.setLock(true) end)
        end
      })
    end)
    if ok and placa ~= nil then
      criadas = criadas + 1
    end
  end
  fogPincelVersao = versao
  fogPincelPlacas = criadas
  print("[MaMuSBoaRD] Fog pincel v" .. versao .. ": " .. criadas ..
    " placa(s) de nuvem no Tabletop.")
  return true, "fog pincel v" .. versao .. " placas " .. criadas
end

local function fogPincelJson()
  if fogPincelVersao < 0 then return nil end
  return string.format('"fog_pincel":{"versao":%d,"placas":%d}',
    fogPincelVersao, fogPincelPlacas)
end

local function fundoJson()
  local area = areaJson()
  local fogPincel = fogPincelJson()
  if fundoInfo == nil then
    local partes = {}
    if #nevoas > 0 then table.insert(partes, nevoaJson()) end
    if area ~= nil then table.insert(partes, area) end
    if fogPincel ~= nil then table.insert(partes, fogPincel) end
    if #partes == 0 then return "{}" end
    return "{" .. table.concat(partes, ",") .. "}"
  end
  local base = string.format(
    '"url":"%s","x":%.3f,"z":%.3f,"largura":%.3f,"altura":%.3f,"rot":%.1f,%s',
    escapar(fundoInfo.url), fundoInfo.x, fundoInfo.z,
    fundoInfo.largura, fundoInfo.altura, fundoInfo.rot, nevoaJson())
  if area ~= nil then base = base .. "," .. area end
  if fogPincel ~= nil then base = base .. "," .. fogPincel end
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
local function enviar()
  if CAMPANHA_ID == "COLE-O-ID-DA-CAMPANHA" then
    print("[MaMuSBoaRD] Configure CAMPANHA_ID e CODIGO no script.")
    return
  end
  if enviando > 0 then return end -- nao empilha nem deixa estado velho passar na frente
  enviando = enviando + 1
  local meuEnvio = enviando
  Wait.time(function() if enviando == meuEnvio then enviando = 0 end end, 4) -- trava de seguranca
  if linhasAreaAtual ~= nil then
    pcall(function() Global.setVectorLines(linhasAreaAtual) end)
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
  if comando.tipo == "anunciar" and type(d.fog_pincel) == "table" then
    -- Fog pintado do site: nao anuncia nada, so redesenha as placas
    -- e devolve o eco da versao aplicada no proximo estado.
    local ok, resultado = aplicarFogPincel(d.fog_pincel)
    if not ok then
      print("[MaMuSBoaRD] Erro no fog pincel: " .. tostring(resultado))
    end
    concluir(comando.id, ok, resultado)
    if ok then Wait.time(enviar, 0.7) end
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
  if CAMPANHA_ID == "COLE-O-ID-DA-CAMPANHA" then return end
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
