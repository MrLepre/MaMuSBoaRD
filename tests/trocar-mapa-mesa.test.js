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
ok(tts.includes('recorteCentralMapa') && tts.includes('sem deformar'), 'recorte central no site');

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
ok(lua.includes('escala.x * largAntes / largDepois') && lua.includes('escala.z * altAntes / altDepois'), 'escala corrigida para cobrir o mesmo centro');
ok(lua.includes('mostrarPingTabletop') && lua.includes('desenharAreaTabletop') && lua.includes('apagarPlacasFogPincel()'), 'ping, área e limpeza do fog pincel preservados');
ok(!lua.includes('MaMuSBoaRD-fog-pincel")\n  local objeto = spawnObject'), 'sem placa/moeda nova');
ok(lua.includes('CAMPANHA_ID = "COLE-O-ID-DA-CAMPANHA"'), 'placeholders, sem código real');
ok(idx.includes('tts.js?v=tts-v28'), 'versão nova servida');
console.log(falhas ? `\n${falhas} falha(s)` : '\nTudo certo.');
process.exit(falhas ? 1 : 0);
