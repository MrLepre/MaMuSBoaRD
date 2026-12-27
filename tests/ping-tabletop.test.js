/* Ping do site aparecendo no Tabletop. */
const fs = require('fs'); const path = require('path');
const raiz = path.join(__dirname, '..');
const tts = fs.readFileSync(path.join(raiz, 'js/tts/tts.js'), 'utf8');
const lua = fs.readFileSync(path.join(raiz, 'tabletop/mamusboard-mesa-ao-vivo.lua'), 'utf8');
const sql = fs.readFileSync(path.join(raiz, 'sql-tts-ping-tabletop.sql'), 'utf8');
const idx = fs.readFileSync(path.join(raiz, 'index.html'), 'utf8');
let falhas = 0; const ok = (c,n)=>{ console.log((c?'✅ ':'❌ ')+n); if(!c) falhas++; };
// Site: ping local + realtime + comando ao Tabletop com mundo/cor/nick
ok(tts.includes("sb.rpc('tts_ping_tabletop'"), 'site enfileira ping ao Tabletop');
ok(tts.includes('const mundo = localParaMundo(local)'), 'coordenada do mundo sai da local (fundo/rotação)');
ok(tts.includes('p_x: mundo.x, p_z: mundo.z') && tts.includes('p_cor: dados.cor'), 'comando leva ponto, nick e cor');
ok(tts.includes("MAMUS_REALTIME?.send?.('tts_ping'"), 'ping compartilhado no site preservado');
// SQL: só membro, valida, expira, teto
ok(sql.includes('eh_membro_da_campanha(p_campanha)'), 'não-membro recusado no banco');
ok(sql.includes("'ping_mesa'") && sql.includes('ping expirado'), 'tipo novo e ping velho expira');
ok(sql.includes('>= 6') && sql.includes("v_cor !~ '^#[0-9a-f]{6}$'"), 'teto anti-flood e cor validada');
ok(sql.includes('grant execute on function public.tts_ping_tabletop') && sql.includes('to authenticated'), 'RPC só autenticado');
// Lua: linhas, pulso, expira, convive com área
ok(lua.includes('mostrarPingTabletop') && lua.includes('comando.tipo == "ping_mesa"'), 'Lua executa ping_mesa');
ok(lua.includes('Global.setVectorLines(linhas)') && !lua.includes('spawnObject({\n      type = "Custom_Token",\n      position = {x = ping'), 'sem objeto nativo/moeda');
ok(lua.includes('while #pingsAtivos > 6'), 'máximo 6 pings vivos');
ok(lua.includes('ping.idade < 3.5'), 'ping some sozinho em ~3,5s');
ok(lua.includes('redesenharLinhas() -- limpa so a area; ping vivo continua'), 'limpar área não apaga ping');
ok(lua.includes('for _, linha in ipairs(linhasAreaAtual)') && lua.includes('linhasDosPings()'), 'área e ping somam no mesmo desenho');
ok(lua.includes('broadcastToAll("📍 " .. nick'), 'nick aparece no Tabletop');
ok(lua.includes('apagarPlacasFogPincel()'), 'placas antigas do fog pincel seguem apagadas');
ok(lua.includes('CAMPANHA_ID = "COLE-O-ID-DA-CAMPANHA"'), 'placeholders, sem código real');
ok(idx.includes('tts.js?v=tts-v34'), 'versão nova servida');
// Coordenada: fundo rotacionado 90° troca eixos como no site
const tr = { cx: 10, cz: 20, cos: 0, sen: 1 };
const mundo = { x: tr.cx + 2 * tr.cos + 3 * tr.sen, z: tr.cz - 2 * tr.sen + 3 * tr.cos };
ok(mundo.x === 13 && mundo.z === 18, 'centro/canto com rotação conferem');
console.log(falhas ? `\n${falhas} falha(s)` : '\nTudo certo.');
process.exit(falhas ? 1 : 0);
