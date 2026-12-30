const fs = require('fs'); const assert = require('assert'); const vm = require('vm'); const zlib = require('zlib');

const janela = {};
const contexto = { window: janela, console, TextDecoder, DecompressionStream };
vm.runInNewContext(fs.readFileSync('js/systems/importador-guia.js', 'utf8'), contexto);
vm.runInNewContext(fs.readFileSync('js/systems/modelos-padroes.js', 'utf8'), contexto);
vm.runInNewContext(fs.readFileSync('js/systems/importador-ficha-pdf.js', 'utf8'), contexto);
const imp = janela.MAMUS_IMPORTADOR_GUIA;
const modelos = janela.MAMUS_MODELOS_PADROES;
const ficha = janela.MAMUS_IMPORTADOR_FICHA_PDF;
assert(imp?.aplicarProposta, 'aplicarProposta exportado para modelos/ficha');
assert(modelos && ficha, 'modulos expostos');

/* PDF editavel sintetico: text, checkbox, radio com kids, select com /Opt,
 * campos em serie, pushbutton, assinatura e campos dentro de ObjStm
 * comprimido (como os PDFs modernos). */
function pdfSintetico() {
  const objetos = [];
  const obj = (n, corpo) => objetos.push(`${n} 0 obj\n${corpo}\nendobj\n`);
  obj(1, '<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields [3 0 R 4 0 R 5 0 R 6 0 R 7 0 R 8 0 R 9 0 R 10 0 R 11 0 R 12 0 R 17 0 R 18 0 R 19 0 R 21 0 R 22 0 R] >> >>');
  obj(2, '<< /Type /Pages /Kids [] /Count 0 >>');
  obj(3, '<< /FT /Tx /T (CharacterName) /V (Aventureiro) >>');
  obj(4, '<< /FT /Tx /T (STR) /V (16) >>');
  obj(5, '<< /FT /Tx /T (STRmod) /V (+3) >>');
  obj(6, '<< /FT /Tx /T (DEX) /V (14) >>');
  obj(7, '<< /FT /Tx /T (Acrobatics) /V (5) >>');
  obj(8, '<< /FT /Tx /T (Stealth) /V (7) >>');
  obj(9, '<< /FT /Tx /T (HPCurrent) /V (32) >>');
  obj(10, '<< /FT /Tx /T (ClassLevel) /V (Guerreiro 5) >>');
  obj(11, '<< /FT /Ch /T (Alignment) /Opt [(Leal e Bom) (Neutro) (Caotico e Mau)] /V (Neutro) >>');
  obj(12, '<< /FT /Btn /T (Inspiration) /V /Yes >>');
  obj(13, '<< /Type /Annot /Subtype /Widget /Parent 17 0 R /AS /Pequeno >>');
  obj(14, '<< /Type /Annot /Subtype /Widget /Parent 17 0 R /AS /Medio >>');
  obj(15, '<< /Type /Annot /Subtype /Widget /Parent 17 0 R /AS /Grande >>');
  obj(17, '<< /FT /Btn /Ff 32768 /T (Tamanho) /Kids [13 0 R 14 0 R 15 0 R] /V /Medio >>');
  obj(18, '<< /FT /Tx /Ff 4096 /T (Equipment) >>');
  obj(19, '<< /FT /Btn /T (Check Box 11) >>');
  obj(21, '<< /FT /Btn /Ff 65536 /T (Enviar) >>');
  obj(22, '<< /FT /Sig /T (Assinatura) >>');
  for (let i = 1; i <= 4; i++) obj(30 + i, `<< /FT /Tx /T (Spell Name ${i}) >>`);
  // ObjStm com Sanidade e Ocultismo comprimidos
  const corpos = ['<< /FT /Tx /T (Sanidade) /V (55) >>', '<< /FT /Tx /T (Ocultismo) /V (40) >>'];
  let desloc = 0; const cabecalho = [];
  corpos.forEach((c, i) => { cabecalho.push(`${40 + i} ${desloc}`); desloc += c.length + 1; });
  const cab = cabecalho.join(' ') + ' ';
  const conteudo = cab + corpos.join('\n');
  const comprimido = zlib.deflateSync(Buffer.from(conteudo, 'latin1'));
  objetos.push(`50 0 obj\n<< /Type /ObjStm /N 2 /First ${cab.length} /Filter /FlateDecode /Length ${comprimido.length} >>\nstream\n`);
  const info = '60 0 obj\n<< /Title (Ficha de Teste RPG) >>\nendobj\n';
  return Buffer.concat([
    Buffer.from('%PDF-1.7\n' + objetos.join(''), 'latin1'),
    comprimido,
    Buffer.from('\nendstream\nendobj\n' + info + 'trailer << /Info 60 0 R >>\n%%EOF', 'latin1')
  ]);
}

(async () => {
  const { campos, titulo, ignorados } = await ficha.extrairCamposPdf(new Uint8Array(pdfSintetico()));
  assert.strictEqual(titulo, 'Ficha de Teste RPG', 'titulo do PDF');
  assert(campos.length >= 16, 'campos lidos: ' + campos.length);
  assert.strictEqual(ignorados.botao, 1, 'pushbutton fora');
  assert.strictEqual(ignorados.assinatura, 1, 'assinatura fora');
  const radio = campos.find((c) => c.nome === 'Tamanho');
  assert(radio && radio.opcoes.join(',') === 'Pequeno,Medio,Grande', 'opcoes do radio pelos kids: ' + JSON.stringify(radio));

  const proposta = imp.sanitizarProposta(ficha.propostaDeCampos(campos, titulo), 'ficha PDF');
  assert.strictEqual(proposta.nome, 'Ficha de Teste RPG', 'nome pelo titulo, nao pelo arquivo');
  assert.strictEqual(proposta.atributos.map((a) => a.nome).join(','), 'Força,Destreza', 'atributos mapeados');
  assert(proposta.pericias.some((p) => p.nome === 'Acrobacia') && proposta.pericias.some((p) => p.nome === 'Furtividade')
    && proposta.pericias.some((p) => p.nome === 'Ocultismo'), 'pericias mapeadas (inclui ObjStm)');
  assert(proposta.recursos.some((r) => r.nome === 'Pontos de vida') && proposta.recursos.some((r) => r.nome === 'Sanidade'), 'recursos fortes');
  const campo = (nome) => proposta.campos.find((c) => c.nome === nome);
  assert(campo('Classe')?.tipo === 'texto', 'classe texto');
  assert(campo('Alinhamento')?.tipo === 'select' && campo('Alinhamento').opcoes.length === 3, 'select com opcoes reais');
  assert(campo('Inspiration')?.tipo === 'checkbox' && campo('Inspiration').valor_padrao === '1', 'checkbox marcado nitido com padrao');
  assert(campo('Tamanho')?.tipo === 'select' && campo('Tamanho').opcoes.length === 3, 'radio vira select');
  assert(campo('Magias')?.tipo === 'area', 'campos em serie reunidos em lista');
  assert(campo('Equipamentos e itens')?.tipo === 'area', 'multiline vira area');
  assert(!campo('CharacterName') && !proposta.campos.some((c) => /check box/i.test(c.nome)), 'identidade fixa e caixinha sem nome fora');
  const idsValidos = new Set([...proposta.atributos, ...proposta.recursos, ...proposta.pericias, ...proposta.campos].map((c) => c.id));
  assert(proposta.secoes.every((s) => s.campos.every((id) => idsValidos.has(id))), 'secoes apontam para campos reais');

  const semCampos = await ficha.extrairCamposPdf(new Uint8Array(Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF', 'latin1')));
  assert.strictEqual(semCampos.campos.length, 0, 'PDF comum sem campos: zero, erro honesto na tela');

  /* Modelos padroes */
  assert.strictEqual(modelos.MODELOS.length, 4, 'quatro modelos');
  const dnd = imp.sanitizarProposta(modelos.propostaDoModelo(modelos.MODELOS.find((m) => m.id === 'dnd5e')), 'modelo');
  assert.strictEqual(dnd.atributos.length, 6, 'D&D 6 atributos');
  assert.strictEqual(dnd.pericias.length, 18, 'D&D 18 pericias');
  assert(dnd.campos.find((c) => c.nome === 'Classe')?.opcoes.length === 12, 'D&D classe select 12');
  assert(dnd.campos.filter((c) => c.tipo === 'checkbox').length >= 6, 'D&D salvaguardas checkbox');
  assert(/não oficial/i.test(dnd.descricao), 'modelo rotulado nao oficial');
  const ordem = imp.sanitizarProposta(modelos.propostaDoModelo(modelos.MODELOS.find((m) => m.id === 'ordem-paranormal')), 'modelo');
  assert.strictEqual(ordem.atributos.length, 5, 'Ordem 5 atributos');
  assert.strictEqual(ordem.recursos.map((r) => r.nome).join(','), 'Pontos de vida,Pontos de esforço,Sanidade', 'Ordem PV/PE/SAN');
  assert(ordem.campos.find((c) => c.nome === 'Classe')?.opcoes.join(',') === 'Combatente,Especialista,Ocultista', 'Ordem classes');
  for (const m of modelos.MODELOS) {
    const p = imp.sanitizarProposta(modelos.propostaDoModelo(m), 'modelo');
    const ids = new Set([...p.atributos, ...p.recursos, ...p.pericias, ...p.campos].map((c) => c.id));
    assert(p.secoes.every((s) => s.campos.every((id) => ids.has(id))), m.id + ' secoes validas');
    assert(p.atributos.length >= 5 && p.recursos.length >= 2, m.id + ' estrutura completa');
  }

  const index = fs.readFileSync('index.html', 'utf8');
  const auth = fs.readFileSync('js/auth/auth.js', 'utf8');
  const css = fs.readFileSync('style.css', 'utf8');
  const sw = fs.readFileSync('service-worker.js', 'utf8');
  assert(index.includes('btn-modelos-padroes') && index.includes('painel-modelos-padroes')
    && index.includes('btn-importar-ficha-pdf') && index.includes('painel-importar-ficha-pdf')
    && index.includes('ficha-pdf-arquivo') && index.includes('for="ficha-pdf-direitos"')
    && index.includes('modelos-padroes.js?v=modelos-padroes-v2')
    && index.includes('importador-ficha-pdf.js?v=ficha-pdf-v2'), 'UI modelos + ficha PDF');
  assert(auth.includes('btn-modelos-padroes') && auth.includes('btn-importar-ficha-pdf'), 'botoes so logado');
  assert(css.includes('.lista-modelos-padroes') && css.includes('@media(max-width:700px){.lista-modelos-padroes'), 'css modelos mobile');
  assert(sw.includes('modelos-padroes.js') && sw.includes('importador-ficha-pdf.js'), 'shell offline com modulos novos');
  console.log('modelos-ficha-pdf ok');
})().catch((e) => { console.error(e); process.exit(1); });
