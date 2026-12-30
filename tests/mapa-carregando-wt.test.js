const fs=require('fs'),assert=require('assert'),vm=require('vm');
const wt=fs.readFileSync('js/systems-modules/world-trigger.js','utf8');
const tt=fs.readFileSync('js/tabletop/tabletop.js','utf8');
const idx=fs.readFileSync('index.html','utf8');
// NPC antigo salvo sem triggers_ativos nao derruba o painel/mapa
const ctx={console,window:{},document:{getElementById:()=>null,querySelectorAll:()=>[],addEventListener:()=>{}},
  localStorage:{getItem:()=>JSON.stringify({squadNpcs:[{indice:0,bagwormAtivo:true},{indice:1},{indice:2}]}),setItem:()=>{}},
  MAMUS_STATE:{system:{current:{nome:'World Trigger'}},character:{current:null}},
  obterCampanhaIdAtual:()=>'camp-1',escaparHTML:s=>String(s??''),mostrarPopup:()=>{}};
vm.createContext(ctx);
vm.runInContext(wt+`
carregarEstadoWorldTrigger();
const npcs=obterSquadNPCsWorldTrigger();
if(npcs.length!==3) throw new Error('npcs '+npcs.length);
for(const n of npcs){ if(!Array.isArray(n.triggers_ativos)) throw new Error('triggers_ativos nao e array'); }
if(npcTemTriggerWT(npcs[0],'bagworm')!==false) throw new Error('bagworm sem trigger');
const html=renderizarSquadNPCsNoMapaWT();
if(!html.includes('NPC 1')) throw new Error('painel npc nao renderizou');
salvarEstadoWorldTrigger();
`,ctx);
// clique movimento: funcao definida e ativa ferramenta mover
const ctx2={console,URL,setTimeout,document:{getElementById:()=>null,querySelectorAll:()=>[],addEventListener:()=>{}},window:{},
  VTT_FERRAMENTAS:{ferramenta:'ping'},ehMestreDaCampanhaAtual:()=>true,
  alternarToolbarVTT:()=>{}};
ctx2.window=ctx2; vm.createContext(ctx2);
const trecho=tt.slice(tt.indexOf('function urlMapaValida'),tt.indexOf('let _carregarMapaSeq'));
const definir=tt.slice(tt.indexOf('function definirFerramentaVTT'),tt.indexOf('function definirFormaAreaVTT'));
vm.runInContext(definir+trecho+`
if(alternarMovimentoMapa()!=='mover') throw new Error('movimento nao ativou mover');
if(urlMapaValida('file:///C:/mapa.png')) throw new Error('file aceita');
if(urlMapaValida('blob:https://x/1')) throw new Error('blob aceita');
if(!urlMapaValida('https://rolrbrtpqbchyxmjmvzr.supabase.co/storage/v1/object/public/galeria/mapa.png')) throw new Error('https storage recusada');
`,ctx2);
// timeout consulta/imagem e erro com retry, sem skeleton eterno
for(const s of ['comTimeoutMapa','15000','erroCarregarImagemMapa','Tentar de novo','endereço inválido'])
  assert(tt.includes(s),'mapa carregando: '+s);
assert(!wt.includes('n.triggers_ativos.some'),'some sem default');
assert(idx.includes('design-v77'),'versao v69');
console.log('mapa-carregando-wt ok');
