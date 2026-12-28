/* Estresse 28/12/2026: notas numa consulta OR só, sem duplicar download. */
const fs=require('fs');const assert=require('assert');
const cofre=fs.readFileSync('js/notas/cofre.js','utf8');
const idx=fs.readFileSync('index.html','utf8');
assert.ok(cofre.includes(".or(`publica.eq.true,dono_id.eq.${uid},compartilhada.eq.true`)"),'OR publica/minhas/compartilhadas');
assert.ok(cofre.includes('const passo=1000'),'pagina 1000');
assert.ok(!cofre.includes("eq('publica',true).order('titulo'"),'sem consulta publica separada');
assert.ok(idx.includes('cofre.js?v=cofre-v25'),'cofre-v25 no index');
console.log('qa-estresse-notas ok');
/* Player 28/12 noite: skeleton eterno. Carregar tem timeout, retry e erro honesto. */
assert.ok(cofre.includes('comTimeout(c.auth.getSession(),8000'),'sessao local com timeout, sem getUser na rede');
assert.ok(cofre.includes("typeof c.auth.getSession==='function'"),'sessao local preferida no carregar');
assert.ok(cofre.includes("comTimeout(montar().range(de,de+passo-1),20000"),'query com timeout 20s');
assert.ok(cofre.includes('data-cofre-retry'),'erro com botao tentar de novo');
assert.ok(cofre.includes('return carregar(tentativa+1)'),'retentativa automatica uma vez');
assert.ok(!cofre.includes("from('notas_pessoais').select('*')"),'sem select * nas notas');
console.log('qa-notas-timeout ok');
