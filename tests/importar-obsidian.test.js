/* Importar Obsidian: cofre sintético de 1.307 notas, pasta e zip,
   dedupe, título repetido, ignorados, privacidade do payload. */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const zlib = require('zlib');

const raiz = path.join(__dirname, '..');
const codigo = fs.readFileSync(path.join(raiz, 'js/notas/cofre.js'), 'utf8');
const janela = {
  addEventListener() {},
  MAMUS_SUPABASE: null,
};
const ctx = vm.createContext({
  window: janela,
  document: { addEventListener() {}, getElementById: () => null, querySelectorAll: () => [] },
  localStorage: { getItem: () => null, setItem() {} },
  location: { hash: '' },
  console,
  Blob, Response, TextDecoder, DecompressionStream,
});
vm.runInContext(codigo, ctx);
const T = janela.__cofreTest;
let falhas = 0;
const ok = (cond, nome) => { console.log((cond ? '✅ ' : '❌ ') + nome); if (!cond) falhas++; };

// Cofre sintético: 807 bestiário + 500 resto = 1.307, como o real.
const arquivos = [];
for (let i = 0; i < 807; i++) {
  arquivos.push({
    caminho: `Luvas & Dragões/03_Bestiario/Regiao${i % 9}/Criatura ${i}.md`,
    texto: `# Criatura ${i}\n\nVive perto de [[Vila dos Caçadores]]. #bestiario\n\n![[criatura-${i}.png]]`,
  });
}
for (let i = 0; i < 500; i++) {
  arquivos.push({
    caminho: `Luvas & Dragões/02_Personagens/Personagem ${i}.md`,
    texto: `---\ntags:\n  - npc\n  - turma\n---\nQuem é: pessoa ${i}. Amigo de [[Personagem ${(i + 1) % 500}]].`,
  });
}
// Título repetido em pastas diferentes = notas diferentes.
arquivos.push({ caminho: 'Luvas & Dragões/01_Mundo/Indice.md', texto: 'índice do mundo' });
arquivos.push({ caminho: 'Luvas & Dragões/03_Bestiario/Indice.md', texto: 'índice do bestiário' });
// Ignorados: config, backup, imagem, lixeira.
arquivos.push({ caminho: 'Luvas & Dragões/.obsidian/app.json', texto: '{}' });
arquivos.push({ caminho: 'Luvas & Dragões/.obsidian/nota-escondida.md', texto: 'não entra' });
arquivos.push({ caminho: 'Luvas & Dragões/_Backup_IA/velha.md', texto: 'não entra' });
arquivos.push({ caminho: 'Luvas & Dragões/99_Anexos/foto.png', texto: 'binário' });
arquivos.push({ caminho: 'Luvas & Dragões/.trash/apagada.md', texto: 'não entra' });

const plano = T.planejarImportacao(arquivos, new Set());
ok(plano.prontas.length === 1309, `1.307 do cofre + 2 índices = ${plano.prontas.length} prontas`);
ok(plano.novas === 1309 && plano.atualizar === 0, 'primeira vez: tudo novo');
ok(plano.ignoradas === 5, `ignoradas: ${plano.ignoradas} (config/backup/imagem/lixeira)`);
ok(plano.imagens === 807, `imagens viram referência: ${plano.imagens}`);
ok(plano.prontas.every(n => !('publica' in n) && !('compartilhada' in n)),
  'payload sem publica/compartilhada: nasce privada e reimportar não muda visibilidade');
ok(plano.prontas[0].chave_importacao === 'obsidian:03_Bestiario/Regiao0/Criatura 0.md',
  'chave = caminho relativo sem a pasta-raiz');
ok(plano.prontas[0].categoria === '03_Bestiario/Regiao0', 'pasta vira categoria');
ok(plano.prontas[0].conteudo.includes('🖼️ [imagem: criatura-0.png]'), 'imagem embutida vira referência legível');
const personagem = plano.prontas.find(n => n.titulo === 'Personagem 0');
ok(personagem.tipo === 'npc' && personagem.conteudo.includes('#npc') && !personagem.conteudo.includes('---'),
  'frontmatter sai, tags viram #assunto, tipo npc pela pasta');
const indices = plano.prontas.filter(n => n.titulo === 'Indice');
ok(indices.length === 2 && indices[0].chave_importacao !== indices[1].chave_importacao,
  'título repetido em pastas diferentes não colide');

// Reimportar (pasta ou zip de dentro): nada duplica, tudo atualiza.
const chaves = new Set(plano.prontas.map(n => n.chave_importacao));
const deDentro = arquivos.map(a => ({ ...a, caminho: a.caminho.replace(/^Luvas & Dragões\//, '') }));
const plano2 = T.planejarImportacao(deDentro, chaves);
ok(plano2.novas === 0 && plano2.atualizar === 1309,
  `reimportar do zip sem raiz: ${plano2.atualizar} atualizam, 0 duplicam`);

// Zip de verdade (deflate) com .md + ignorado.
function montarZip(entradas) {
  const partes = [], central = [];
  let offset = 0;
  for (const e of entradas) {
    const nome = Buffer.from(e.nome, 'utf8');
    const dados = Buffer.from(e.texto, 'utf8');
    const comp = zlib.deflateRawSync(dados);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4);
    local.writeUInt16LE(8, 8); local.writeUInt32LE(comp.length, 18);
    local.writeUInt32LE(dados.length, 22); local.writeUInt16LE(nome.length, 26);
    partes.push(local, nome, comp);
    const cen = Buffer.alloc(46);
    cen.writeUInt32LE(0x02014b50, 0); cen.writeUInt16LE(20, 6);
    cen.writeUInt16LE(8, 10); cen.writeUInt32LE(comp.length, 20);
    cen.writeUInt32LE(dados.length, 24); cen.writeUInt16LE(nome.length, 28);
    cen.writeUInt32LE(offset, 42);
    central.push(cen, nome);
    offset += 30 + nome.length + comp.length;
  }
  const tamCentral = central.reduce((s, b) => s + b.length, 0);
  const fim = Buffer.alloc(22);
  fim.writeUInt32LE(0x06054b50, 0);
  fim.writeUInt16LE(entradas.length, 8); fim.writeUInt16LE(entradas.length, 10);
  fim.writeUInt32LE(tamCentral, 12); fim.writeUInt32LE(offset, 16);
  return Buffer.concat([...partes, ...central, fim]);
}

(async () => {
  const zip = montarZip([
    { nome: 'Cofre/02_Personagens/Kise.md', texto: 'Quem é: [[Mestre]]' },
    { nome: 'Cofre/.obsidian/app.json', texto: '{}' },
    { nome: 'Cofre/foto.png', texto: 'x' },
  ]);
  const lido = await T.lerZip(zip.buffer.slice(zip.byteOffset, zip.byteOffset + zip.byteLength));
  ok(lido.arquivos.length === 1 && lido.arquivos[0].texto.includes('[[Mestre]]') && lido.ignoradas === 2,
    'zip: lê .md deflate, ignora config e imagem');

  // SQL: chave, índice único dono+chave, sem afrouxar RLS.
  const sql = fs.readFileSync(path.join(raiz, 'sql-importar-obsidian.sql'), 'utf8');
  ok(sql.includes('chave_importacao') && sql.includes('(dono_id, chave_importacao)'),
    'SQL: chave_importacao com índice único por dono');
  ok(!/create policy|drop policy|publica\s*=\s*true/i.test(sql),
    'SQL: não mexe em policy nem torna nada público');
  ok(sql.trimEnd().endsWith('commit;'), 'SQL termina em commit;');

  // Interface: botão, pasta, zip, prévia, progresso, mapa com teto.
  ok(codigo.includes('Importar meu Obsidian') && codigo.includes('webkitdirectory'),
    'UI: botão importar + escolher pasta');
  ok(codigo.includes('accept=".zip') && codigo.includes('Importar ${plano.prontas.length} notas'),
    'UI: zip + prévia com botão Importar N notas');
  ok(codigo.includes('Tentar de novo as') && codigo.includes('onConflict'),
    'lotes com continuar sem duplicar');
  ok(codigo.includes('MAPA_MAX_NOS=300') && codigo.includes('Ver só assuntos'),
    'mapa com teto e aviso simples');

  // Cofre do player: 82 notas em pastas + config + anexos.
  const cofre82=[];
  const pastas=['Campanha','Cultos','Mobs','Personagens - NPCs','Sistema'];
  for(let i=0;i<82;i++) cofre82.push({caminho:`RPG-MOONFALL/${pastas[i%5]}/Nota ${i}.md`,texto:`# Nota ${i}\n\nTexto [[Nota ${(i+1)%82}]].`});
  cofre82.push({caminho:'RPG-MOONFALL/.obsidian/app.json',texto:'{}'});
  cofre82.push({caminho:'RPG-MOONFALL/.obsidian/plugins/x/main.js',texto:'x'});
  cofre82.push({caminho:'RPG-MOONFALL/Campanha/mapa.canvas',texto:'{}'});
  cofre82.push({caminho:'RPG-MOONFALL/Campanha/foto.png',texto:'x'});
  cofre82.push({caminho:'RPG-MOONFALL/Sistema/extra.markdown',texto:'nota markdown'});
  const plano82=T.planejarImportacao(cofre82,new Set());
  ok(plano82.prontas.length===83,`cofre 82+1 markdown: ${plano82.prontas.length} prontas`);
  ok(plano82.detalhe.config===2&&plano82.detalhe.naoNota===2,
    `diagnóstico ignorados: config=${plano82.detalhe.config} naoNota=${plano82.detalhe.naoNota}`);
  ok(new Set(plano82.prontas.map(n=>n.chave_importacao)).size===83,'82 chaves únicas, sem dedupe errado');

  // Erro real traduzido, sem esconder código.
  const eRls=T.descreverErroImportacao({code:'42501',message:'new row violates row-level security policy'});
  ok(eRls.codigo==='42501'&&/membro aceito/.test(eRls.mensagem),'erro RLS vira explicação de membro');
  const eIdx=T.descreverErroImportacao({code:'42P10',message:'no unique index matching ON CONFLICT'});
  ok(/SQL do importador/.test(eIdx.mensagem),'erro índice vira aviso de SQL');
  ok(codigo.includes('Tentar de novo as')&&codigo.includes('falhas.push'),
    'lote que falha tenta nota a nota e lista falhas');
  ok(codigo.includes("ev.target.value=''"),'reselect mesma pasta dispara de novo');
  ok(codigo.includes('não é membro aceito'),'pré-checagem de membro antes de importar');
  const sqlPlayer=fs.readFileSync(path.join(raiz,'sql-importar-obsidian-player.sql'),'utf8');
  ok(sqlPlayer.includes('(dono_id, campanha_id, chave_importacao)')&&sqlPlayer.includes('eh_membro_da_campanha'),
    'SQL player: índice upsert + policy membro');
  ok(sqlPlayer.trimEnd().endsWith('commit;'),'SQL player termina em commit;');

  console.log(falhas ? `\n${falhas} falha(s)` : '\nTudo certo.');
  process.exit(falhas ? 1 : 0);
})();
