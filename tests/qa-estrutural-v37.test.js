const fs=require('fs'),assert=require('assert');
const css=fs.readFileSync('style.css','utf8'),html=fs.readFileSync('index.html','utf8');
const app=fs.readFileSync('app.js','utf8'),onb=fs.readFileSync('js/onboarding/onboarding.js','utf8');
const tts=fs.readFileSync('js/tts/tts.js','utf8'),chars=fs.readFileSync('js/characters/characters.js','utf8');
const sw=fs.readFileSync('service-worker.js','utf8');
const v37=css.slice(css.indexOf('design-v37'));
/* Checklist Tabletop sem oscilar: grace 45s + latch de sessao. */
assert(onb.includes('idade < 45000')&&onb.includes('mamus_tabletop_ok_'),'grace+latch tabletop');
assert(onb.includes('Tabletop já conectou nesta sessão'),'passo nao volta a aguardando');
assert(tts.includes('estavaConectado && segundos < 45'),'histerese conectado');
assert(tts.includes('global.__mamusMesaInfo = conexaoInfo'),'info mesa exposta');
/* Convite: so copia com data conta; legado sem data ignorado. */
assert(onb.includes('function conviteCopiadoEm')&&onb.includes('String(Date.now())'),'convite com timestamp');
assert(!onb.includes("mamus_convidou_' + d.atual.id) === '1'"),'legado sem data nao marca copiado');
assert(onb.includes('Link de convite copiado em'),'rotulo honesto com data');
/* Historico de rolagens carrega do banco, erro != vazio. */
assert(app.includes('async function carregarHistoricoRolagens')&&app.includes("from('tts_rolagens')"),'historico do banco');
assert(app.includes("if (nomeAba === 'rolagens') { carregarHistoricoRolagens(); }"),'carrega ao abrir aba');
assert(app.includes('Não consegui carregar o histórico agora'),'erro honesto historico');
assert(tts.includes('Não consegui carregar as rolagens compartilhadas'),'erro honesto tts rolagens');
/* Personagem: skeleton durante carga, sem falso vazio. */
assert(chars.includes('MAMUS_STATE.character.loading = true')&&chars.includes('loading = false'),'flag loading ficha');
assert(app.includes('Carregando seu personagem'),'skeleton personagem');
/* Sessao encerrada explicita, iniciar cria nova. */
assert(app.includes('Iniciar nova sessão')&&app.includes('não reabre esta'),'iniciar nova explicito');
assert(app.includes('Iniciar primeira sessão'),'primeira sessao explicita');
assert(app.includes("status==='encerrada'")&&app.includes('última encerrada continua')===false||app.includes('ultima encerrada'),'encerrada persiste');
/* Largura desktop: grade usa medida inteira, vazio sem teto. */
assert(v37.includes('.cofre-vazio{max-width:none}')&&v37.includes('#diario-sem-sessao{max-width:none}'),'vazio sem coluna estreita');
assert(v37.includes('#cofre-lista.cofre-lista{grid-template-columns:repeat(2'),'notas 2 colunas desktop');
assert(v37.includes('#lista-sessoes-campanha{grid-template-columns:repeat(2'),'sessoes 2 colunas');
assert(v37.includes('#lista-diario-historico{grid-template-columns:repeat(2'),'diario 2 colunas');
assert(!/:(#[0-9a-fA-F]{3,8})\b/.test(v37.replace(/\/\*[\s\S]*?\*\//g,'')),'sem cor fixa v37');
assert(html.includes('style.css?v=design-v60')&&html.includes('onboarding.js?v=onboarding-v6')&&html.includes('tts.js?v=tts-v41')&&sw.includes('mamus-cache-v131'),'cache bust v37');
console.log('qa-estrutural-v37 ok');
