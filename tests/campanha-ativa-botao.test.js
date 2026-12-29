const fs=require('fs');const assert=require('assert');
const app=fs.readFileSync('app.js','utf8');
assert(app.includes("acao = 'abrirCampanhaAtual'; textoBotao = 'Abrir campanha'"),'campanha ativa tem botão Abrir');
assert(app.indexOf('else if (membroConhecido)') < app.indexOf('else if (pedido)'),'membro antes de pedido pendente');
assert(!app.includes("current?.id === campanha.id ? '' :"),'botão não é omitido na campanha ativa');
assert(app.includes("textoBotao = 'Solicitar entrada'"),'não-membro mantém solicitar');
console.log('campanha-ativa-botao ok');
