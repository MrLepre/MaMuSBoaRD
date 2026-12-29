const fs=require('fs'),assert=require('assert');
const read=p=>fs.readFileSync(p,'utf8');
const tt=read('js/tabletop/tabletop.js'),wt=read('js/systems-modules/world-trigger.js'),
rt=read('js/realtime.js'),idx=read('index.html'),css=read('style.css');
// publicar mapa: erro nunca silencioso
for(const s of ['definirStatusPublicarMapa','prepararArquivoMapa','gravacao.error','nenhuma linha alterada','_carregarMapaSeq','mostrarArquivoMapaEscolhido'])
  assert(tt.includes(s),'publicar mapa: '+s);
assert(idx.includes('id="status-publicar-mapa"')&&idx.includes('id="btn-publicar-mapa"'),'status/botao no painel');
assert(tt.includes("createImageBitmap")&&tt.includes('12 * 1024 * 1024'),'compressao >12MB');
// triggers do arsenal cadastrado viram uso no mapa
for(const n of ['kogetsu','scorpion','raygust','asteroid','hound','viper','meteor','lightning','egret','ibis','shield','spider','lead bullet','thruster','bail out'])
  assert(wt.includes(`'${n}'`),'uso trigger '+n);
assert(wt.includes('armarUsoTriggerWT')&&wt.includes("tipo:'wt_efeito'"),'arma e persiste efeito');
assert(tt.includes('vtt-efeitos-camada')&&tt.includes("t.tipo !== 'wt_efeito'"),'camada efeitos, fora dos tokens');
assert(rt.includes("'wt_efeito'")&&rt.includes("'wt_efeito_remover'"),'realtime efeitos');
assert(css.includes('.wt-efeito-linha')&&css.includes('.status-publicar-mapa.erro'),'css efeitos/status');
// duplicate mapas_pkey: campanha nova nao colide com mapa legado de outra
assert(tt.includes('salvarMapaCampanha')&&tt.includes('mapas_pkey')&&tt.includes('id: idUnico'),'retry id unico duplicate');
assert(!tt.includes(".insert({ url_mapa: publicUrl, campanha_id: campanhaId }).select('id,url_mapa').maybeSingle();\n    if (gravacao.error)"),'insert cru fora do helper');
assert(tt.includes('2147483646')&&!tt.includes('Math.floor(Date.now() / 1000) * 1000'),'id fallback dentro da faixa integer');
assert(idx.includes('design-v68'),'versao');
console.log('mapa-publicar-wt-triggers ok');
