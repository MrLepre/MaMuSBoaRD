const fs=require('fs'),assert=require('assert');
const css=fs.readFileSync('style.css','utf8'),html=fs.readFileSync('index.html','utf8'),
app=fs.readFileSync('app.js','utf8'),chars=fs.readFileSync('js/characters/characters.js','utf8'),
sys=fs.readFileSync('js/systems/systems.js','utf8'),cofre=fs.readFileSync('js/notas/cofre.js','utf8'),
ficha=fs.readFileSync('ficha-editor.html','utf8');
const v21=css.slice(css.indexOf('design-v21'));
assert(chars.includes('dados_ficha->>classe')&&chars.includes('buscarDadosFichaGrupo'),'fichas lista leve');
assert(!chars.includes("from('fichas').select('*').eq('campanha_id', campanhaId)"),'sem select estrela no grupo');
assert(chars.includes('__grupoCache'),'fichas cache campanha');
assert(app.includes("root.style.setProperty('--cam-gold', primaria)"),'accent unico primaria');
assert(!app.includes("root.style.setProperty('--cam-gold', secundaria)"),'secundaria nao manda no accent');
assert(html.includes('aviso-nav-sem-campanha')&&app.includes('aviso-nav-sem-campanha'),'explicacao sem campanha visivel');
assert(v21.includes('.sidebar-cabecalho-marca{display:none}'),'sem logo duplicada desktop');
assert(v21.includes('#btn-nav-mais.atual,.nav-item-principal.ativo'),'active unico');
assert(v21.includes('.card-sistema-acoes{margin-top:auto'),'sistemas acoes na base');
assert(sys.includes('skeleton-sistemas')&&cofre.includes('skeleton-grade'),'skeleton sistemas/galeria');
assert(app.includes('aria-label="Carregando seus registros"'),'skeleton diario');
assert(ficha.includes('.classe-opcao-camelot{')&&ficha.includes('.select-classe-camelot{display:none}'),'chips ficha separados');
assert(html.includes('design-v73')&&html.includes('nav-v22'),'cache bust v21');
console.log('qa-estrutural-v21 ok');
