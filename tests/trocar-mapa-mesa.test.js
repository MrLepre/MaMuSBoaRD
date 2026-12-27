/* Mapas fixos na galeria de Luvas & Dragões + trocar mapa do centro. */
const fs = require('fs'); const path = require('path');
const raiz = path.join(__dirname, '..');
const tts = fs.readFileSync(path.join(raiz, 'js/tts/tts.js'), 'utf8');
const dados = [1,2,3,4].map(n => fs.readFileSync(path.join(raiz, `js/tts/mapas-fixos-luvas-${n}.js`), 'utf8')).join('\n');
const lua = fs.readFileSync(path.join(raiz, 'tabletop/mamusboard-mesa-ao-vivo.lua'), 'utf8');
const sql = fs.readFileSync(path.join(raiz, 'sql-tts-trocar-mapa.sql'), 'utf8');
const idx = fs.readFileSync(path.join(raiz, 'index.html'), 'utf8');
let falhas = 0; const ok = (c,n)=>{ console.log((c?'✅ ':'❌ ')+n); if(!c) falhas++; };

// 8 mapas nomeados individualmente, álbum e campanha certa
const nomes = ['Mapa — Vila dos Caçadores','Mapa — Aurelia (Valenhall)',
  'Mapa — Sylvan-Thalass (Elvanor)','Mapa — Capital de Thôrdun',
  'Mapa — Xal’Zantar (Zantal’Gor)','Mapa — Krag-Mûr (Magh’Tar)',
  'Mapa — Thal-Vara (Feralis)','Mapa — Sharr’Keth (Nym’Sharra)'];
ok(nomes.every(n => dados.includes(n)), '8 mapas fixos nomeados individualmente');
ok((dados.match(/mapa-fixo:/g) || []).length === 8, 'chave de dedupe por mapa');
ok(tts.includes("nomeCampanhaAtual() === 'Luvas & Dragões'"), 'guardar fixos só na campanha Luvas & Dragões');
ok(tts.includes("pasta: 'Mapas fixos'") && tts.includes("chave_importacao: mapa.chave"), 'álbum Mapas fixos sem duplicar');
ok(tts.includes("eq('campanha_id', id)"), 'galeria escopada à campanha ativa');

// Botão, prévia, confirmação e status honesto
ok(tts.includes('🗺️ Trocar mapa da mesa'), 'botão claro no Mapa ao vivo');
ok(tts.includes('✅ Usar este mapa na mesa'), 'prévia com confirmação');
ok(tts.includes("sb.rpc('tts_trocar_mapa'"), 'comando vai pela RPC estreita');
ok(tts.includes('aguardando o Tabletop trocar'), 'status aguardando confirmação');
ok(tts.includes("data?.status === 'executado'") && tts.includes('✅ Mapa trocado no Tabletop'), 'sucesso só após Tabletop confirmar');
ok(tts.includes('Só o mestre troca o mapa da mesa'), 'player não troca');

// Recorte central sem deformar: mesma proporção vai inteira,
// proporção diferente corta o centro na proporção da mesa.
function recorte(li, ai, lm, am) {
  const alvo = lm / am, atual = li / ai;
  if (Math.abs(atual - alvo) / alvo < 0.01) return {x:0,y:0,largura:li,altura:ai,inteiro:true};
  if (atual > alvo) { const l = Math.round(ai * alvo); return {x:Math.round((li-l)/2),y:0,largura:l,altura:ai,inteiro:false}; }
  const a = Math.round(li / alvo); return {x:0,y:Math.round((ai-a)/2),largura:li,altura:a,inteiro:false};
}
ok(recorte(2048,1152,32,18).inteiro, 'mapa 16:9 em centro 16:9 vai inteiro');
const quadrado = recorte(1000,1000,32,18);
ok(quadrado.largura === 1000 && quadrado.altura === 563 && quadrado.y === 219, 'imagem quadrada recorta centro 16:9 sem deformar');
const largo = recorte(2400,1000,32,18);
ok(largo.largura === 1778 && largo.x === 311, 'imagem larga recorta laterais no centro');
const retrato = recorte(2048,1152,11.2,18);
ok(retrato.largura === 717 && retrato.altura === 1152 && retrato.x === 666,
  'Vila 16:9 em centro retrato recorta centro retrato, nao estica');
const alta = recorte(900,1600,32,18);
ok(alta.largura === 900 && alta.altura === 506 && alta.y === 547,
  'imagem alta em centro paisagem recorta centro sem deformar');
const quadradoCentro = recorte(2048,1152,18,18);
ok(quadradoCentro.largura === 1152 && quadradoCentro.altura === 1152 && quadradoCentro.x === 448,
  'imagem larga em centro quadrado recorta centro quadrado');
ok(tts.includes('recorteCentralMapa') && tts.includes('sem deformar'), 'recorte central no site');
ok(tts.includes('carregarImagemMapaParaRecorte') && tts.includes('.download(img.storage_path)'),
  'galeria baixa pelo storage para recortar, sem fallback CORS');
ok(!tts.includes('if (/^https:\\/\\//i.test(img._url) && !imagemGaleriaPrivada(img)) return img._url;'),
  'sem fallback que manda imagem inteira e estica');
ok(tts.includes('A mesa ainda não sincronizou o tamanho do centro'),
  'sem dimensoes do centro nao troca no chute');
ok(tts.includes('tts-mapa-${img.id}-${proporcao}-${Date.now()}.jpg'),
  'URL nova a cada troca, sem textura velha em cache');
ok(tts.includes('Cover-crop') && tts.includes('recorteFundo.x'),
  'site desenha fundo com cover-crop, nunca estica');

// SQL: só mestre, imagem da mesma campanha, tipo novo
ok(sql.includes("'trocar_mapa'"), 'tipo trocar_mapa na fila');
ok(sql.includes('eh_mestre_da_campanha(p_campanha)'), 'só mestre troca no banco');
ok(sql.includes('g.campanha_id = p_campanha'), 'imagem de outra campanha recusada');
ok(sql.includes('grant execute on function public.tts_trocar_mapa') && sql.includes('to authenticated'), 'RPC só autenticado');

// Lua: mantém transformacao/escala, preserva o resto, sem moeda
ok(lua.includes('comando.tipo == "trocar_mapa"'), 'Lua executa trocar_mapa');
ok(lua.includes('objeto.setCustomObject(custom)'), 'troca imagem do tabuleiro central');
ok(lua.includes('objeto.reload()'), 'reload apos setCustomObject: textura aparece sem rewind');
ok(lua.includes('objeto = novoObjeto') && lua.includes('fundoGuid = objeto.guid'), 'referencia nova do tabuleiro apos reload');
ok(lua.includes('loading_custom') && lua.includes('Wait.condition'), 'confirma so apos imagem carregar');
ok(lua.includes('demorou demais para carregar'), 'timeout nao finge sucesso');
ok(lua.includes('objeto.locked = true') && lua.includes('objeto.locked = travadoAntes'), 'tabuleiro travado durante reload e estado restaurado');
ok(lua.includes('objeto.setPosition(posAntes)') && lua.includes('objeto.setRotation(rotAntes)'), 'posição e rotação preservadas');
ok(!lua.includes('escala.x * largAntes / largDepois') && !lua.includes('escala.z * altAntes / altDepois'),
  'sem correcao separada X/Z que esticava o mapa');
ok(lua.includes('escala uniforme 3.1/3.1/3.1') && lua.includes('rotacao Y 180'),
  'transform oficial do Custom Board registrado no Lua');
ok(lua.includes('local posAntes = {x = posBruta.x') && lua.includes('local escalaAntes = {x = escalaBruta.x'),
  'transform copiado por valor antes do reload');
ok(lua.includes('objeto.setScale(escalaAntes)'),
  'escala oficial restaurada exata, sem trocar x/z');
ok(lua.includes('Troca de mapa: centro %.2fx%.2f'),
  'console mostra dimensoes, posicao, rotacao e escala finais');
ok(lua.includes('mostrarPingTabletop') && lua.includes('desenharAreaTabletop') && lua.includes('apagarPlacasFogPincel()'), 'ping, área e limpeza do fog pincel preservados');
ok(!lua.includes('MaMuSBoaRD-fog-pincel")\n  local objeto = spawnObject'), 'sem placa/moeda nova');
ok(lua.includes('CAMPANHA_ID = "COLE-O-ID-DA-CAMPANHA"'), 'placeholders, sem código real');
ok(idx.includes('tts.js?v=tts-v32'), 'versão nova servida');
console.log(falhas ? `\n${falhas} falha(s)` : '\nTudo certo.');
process.exit(falhas ? 1 : 0);

// RLS: master global e mestre local (papel mestre) trocam; player nao.
const sqlRls = fs.readFileSync(path.join(raiz, 'sql-tts-trocar-mapa-rls.sql'), 'utf8');
ok(sqlRls.includes('eh_master_global()') && sqlRls.includes("m.papel = 'mestre'"),
  'eh_mestre cobre master global e mestre local');
ok(sqlRls.includes('on storage.objects for insert') && sqlRls.includes("bucket_id = 'galeria'"),
  'storage galeria so mestre da campanha do caminho');
ok(sqlRls.includes('on public.galeria_imagens for insert') &&
   sqlRls.includes('eh_campanha_ativa(campanha_id)'),
  'galeria insert so mestre em campanha ativa');
ok(sqlRls.includes('g.campanha_id = p_campanha'), 'outra campanha recusada na RPC');
ok(tts.includes('mensagemErroMapa') && tts.includes('O banco recusou por permissão nesta campanha'),
  'erro RLS vira portugues simples');
ok(tts.includes("console.error('[MaMuSBoaRD] trocar mapa:'"), 'detalhe do erro fica no console');
