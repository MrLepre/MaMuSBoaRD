/* Estresse 28/12/2026: notas numa consulta OR só, sem duplicar download. */
const fs=require('fs');const assert=require('assert');
const cofre=fs.readFileSync('js/notas/cofre.js','utf8');
const idx=fs.readFileSync('index.html','utf8');
assert.ok(cofre.includes(".or(`publica.eq.true,dono_id.eq.${uid},compartilhada.eq.true`)"),'OR publica/minhas/compartilhadas');
assert.ok(cofre.includes('const passo=1000'),'pagina 1000');
assert.ok(!cofre.includes("eq('publica',true).order('titulo'"),'sem consulta publica separada');
assert.ok(idx.includes('cofre.js?v=cofre-v24'),'cofre-v24 no index');
console.log('qa-estresse-notas ok');
