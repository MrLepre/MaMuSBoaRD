const fs=require('fs'),assert=require('assert'),vm=require('vm');
const wt=fs.readFileSync('js/systems-modules/world-trigger.js','utf8');
const css=fs.readFileSync('style.css','utf8');
const idx=fs.readFileSync('index.html','utf8');
let recolhido='1';
const ctx={console,window:{},document:{getElementById:()=>null,querySelectorAll:()=>[],addEventListener:()=>{}},
  localStorage:{getItem:k=>k==='wt-painel-recolhido'?recolhido:null,setItem:(k,v)=>{recolhido=v;}},
  MAMUS_STATE:{system:{current:{nome:'World Trigger'}},character:{current:null}},
  obterCampanhaIdAtual:()=>'camp-1',escaparHTML:s=>String(s??''),mostrarPopup:()=>{},
  ehMestreDaCampanhaAtual:()=>false};
vm.createContext(ctx);
vm.runInContext(wt+`
worldTriggerEstado.triggersAtivos=[];
const html=renderizarPainelWorldTrigger();
if(!html.includes('wt-mesa-painel recolhido')) throw new Error('recolhido nao aplicado');
if(!html.includes('aria-expanded="false"')) throw new Error('aria recolhido');
if(!html.includes('wt-mesa-corpo')) throw new Error('corpo painel');
if(!html.includes('Sem Trigger equipado')) throw new Error('aviso discreto');
if(html.includes('wt-sem-triggers"> Nenhum')) throw new Error('aviso gigante antigo');
if(!html.includes('Salvar squad')||!html.includes('Scan')||!html.includes('Analysis')||!html.includes('wt-fov-range')) throw new Error('controles');
worldTriggerEstado.triggersAtivos=['Kogetsu'];
const html2=renderizarPainelWorldTrigger();
if(!html2.includes("usarTriggerWorldTrigger('Kogetsu')")) throw new Error('uso trigger quebrou');
`,ctx);
for(const sel of ['.wt-squad-roster-grid','.wt-npc-card','.wt-npc-info','.wt-npc-actions','.wt-mesa-painel.recolhido .wt-mesa-corpo','@media(max-width:900px)'])
  assert(css.includes(sel),'css '+sel);
assert(idx.includes('style.css?v=design-v71')&&idx.includes('world-trigger.js?v=marco8-modules-v3'),'versoes');
console.log('painel-wt-compacto ok');
