const fs = require('fs');
const assert = require('assert');
const read = p => fs.readFileSync(p, 'utf8');
const tt = read('js/tabletop/tabletop.js');
const rt = read('js/realtime.js');
const mm = read('js/mapa-mobile/mapa-mobile.js');
const css = read('style.css');
const idx = read('index.html');
const sql = read('sql-mapa-normal-fog.sql');

// Ferramentas no mapa normal, fog so mestre
for (const f of ['mover', 'ping', 'regua', 'area']) assert(tt.includes(`data-vtt-ferramenta="${f}"`), 'ferramenta ' + f);
assert(tt.includes("mestreMapa ? '<button type=\"button\" data-vtt-ferramenta=\"fog\""), 'fog so mestre');
assert(tt.includes('definirFerramentaVTT') && tt.includes("nome === 'fog' && !ehMestreDaCampanhaAtual()"), 'fog barrado p/ player');
for (const forma of ['circulo', 'cone', 'linha']) assert(tt.includes(`data-vtt-area-forma="${forma}"`), 'area ' + forma);
assert(tt.includes('data-vtt-fog-modo="esconder"') && tt.includes('data-vtt-fog-modo="revelar"'), 'fog esconder/revelar');
assert(tt.includes('desfazerFogVTT') && tt.includes('limparFogVTT') && tt.includes('limparAreaVTT'), 'desfazer/limpar');

// Camadas e desenho
assert(tt.includes('id="vtt-fog-camada"') && tt.includes('id="vtt-sobreposicao-camada"'), 'camadas fog/area');
assert(tt.includes('destination-out'), 'revelar apaga fog');
assert(tt.includes('atualizarTokensSobFogVTT') && tt.includes("alfa > 128 ? 'hidden'"), 'player nao ve token sob fog');
assert(tt.includes('distanciaCasasVTT') && tt.includes('1,5 m'), 'regua em casas/metros');
assert(!tt.includes('MaMuSBoaRD-fog-pincel') && !tt.includes('setCustomObject'), 'sem fog-placa no Tabletop');

// Persistencia + fallback sem SQL
assert(sql.includes('add column if not exists fog jsonb'), 'sql fog');
assert(tt.includes("select('id,url_mapa,fog,visao_limitada')") && tt.includes("select('id,url_mapa')"), 'fallback sem coluna fog/visao');
assert(tt.includes("update({ fog: VTT_FERRAMENTAS.fogTracos })"), 'salva fog');
assert(tt.includes('sql-mapa-normal-fog.sql'), 'aviso honesto sem SQL');

// Realtime validado por campanha
for (const ev of ['vtt_area', 'vtt_regua', 'vtt_fog', 'vtt_fog_traco']) {
  assert(rt.includes(`event: '${ev}'`), 'realtime ' + ev);
}
assert(rt.includes("texto(data.nick, 24)"), 'ping com nick validado');
assert(tt.includes("transmitirVTT('vtt_ping'"), 'ping compartilhado');
assert(tt.includes('pontoMapaVTT(event.clientX'), 'ping em % do mapa');

// Zoom/pan local (pinca/roda), sem forcar visao alheia
assert(tt.includes("'pinca'") && tt.includes("addEventListener('wheel'"), 'pinca e roda');
assert(!tt.includes("event: 'vtt_zoom'"), 'zoom nao broadcast');
assert(tt.includes("VTT_FERRAMENTAS.ferramenta !== 'mover'"), 'token so arrasta em Mover');

// Mobile: barra e Mais alcancam area/fog do mapa normal
assert(mm.includes('definirFerramentaVTT(acao)'), 'mobile usa ferramenta VTT');
assert(mm.includes('data-mapa-mobile-acao="area"') && mm.includes('data-mapa-mobile-acao="fog"'), 'mobile area/fog no Mais');

// Visual tema, toque 44
assert(css.includes('.vtt-ferramentas button.ativo') && css.includes('min-height:44px'), 'css ferramentas');
assert(idx.includes('style.css?v=design-v73'), 'versao nova');
// Toolbar overlay recolhivel nao rouba area do mapa
assert(tt.includes('vtt-mapa-palco') && tt.includes('alternarToolbarVTT'), 'toolbar overlay recolhivel');
assert(tt.includes('vtt-ajustes') && tt.indexOf('Grelha') > tt.indexOf('vtt-ajustes'), 'zoom/grade/grelha/token em Ajustes');
assert(css.includes('.vtt-subferramentas[hidden]{display:none!important}'), 'opcoes so da ferramenta ativa');
assert(css.includes('.mapa-toolbar-vtt{position:absolute'), 'toolbar sobre o mapa');
assert(tt.includes("100dvh - 148px"), 'mapa desktop com altura maior');
// Clean igual ao vivo: icones, dados recolhiveis sobre o mapa
assert(tt.includes('<span>Mover</span>') && tt.includes('<span>Fog</span>'), 'icones ferramentas');
assert(tt.includes('montarDadosSobreMapa') && tt.includes('alternarDadosMapa') && tt.includes('resgatarDadosMapa'), 'dados sobre o mapa recolhiveis');
assert(css.includes('.vtt-mapa-palco .mapa-dados-barra{position:absolute'), 'dados flutuantes');
assert(css.includes('.vtt-mapa-palco .mapa-dados-barra.recolhida .btn-dado{display:none}'), 'dados recolhem');
console.log('mapa-normal-ferramentas: ok');
