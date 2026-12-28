/* Blindagem de propriedade 28/12/2026: licenca, termos, privacidade,
   autoria, robots, sem source map, allowlist do Pages. */
const fs = require('fs');
const assert = require('assert');
const ler = p => fs.readFileSync(p, 'utf8');

const licenca = ler('LICENSE');
assert.ok(licenca.includes('Todos os direitos reservados'), 'licenca proprietaria');
assert.ok(licenca.includes('9.609/1998'), 'lei do software citada');
assert.ok(licenca.includes('supabase-LICENSE.txt'), 'terceiros mantem licenca');

const termos = ler('termos.html');
assert.ok(termos.includes('Termos de Uso'), 'termos existe');
assert.ok(termos.includes('engenharia reversa'), 'termos proibe copia/reversa');
assert.ok(termos.includes('© 2026 Marcelo Rodrigues'), 'copyright nos termos');

const privacidade = ler('privacidade.html');
assert.ok(privacidade.includes('Política de Privacidade'), 'privacidade existe');
assert.ok(privacidade.includes('13.709/2018'), 'LGPD citada');
assert.ok(privacidade.includes('Não vendemos dados'), 'sem venda de dados');

const autoria = ler('AUTORIA.md');
assert.ok(autoria.includes('registro de autoria'), 'autoria documentada');
assert.ok(autoria.includes('SIL Open Font License'), 'fontes auditadas');
assert.ok(autoria.includes('Nenhuma biblioteca GPL'), 'sem copyleft');

const robots = ler('robots.txt');
assert.ok(robots.includes('GPTBot'), 'robots barra treino IA');
assert.ok(robots.includes('Disallow: /MaMuSBoaRD/'), 'robots sem raspagem');

const index = ler('index.html');
assert.ok(index.includes('rodape-legal'), 'rodape legal no site');
assert.ok(index.includes('href="termos.html"'), 'link termos');
assert.ok(index.includes('href="privacidade.html"'), 'link privacidade');
assert.ok(index.includes('style.css?v=design-v52'), 'cache-bust design-v52');

// Sem source map publicado.
const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e =>
  e.isDirectory() && e.name !== '.git' && e.name !== 'node_modules'
    ? walk(d + '/' + e.name) : [d + '/' + e.name]);
const arquivos = walk('.');
assert.ok(!arquivos.some(a => a.endsWith('.map')), 'zero .map no repo');

// Allowlist do Pages publica as paginas legais e o robots.
const pages = ler('.github/workflows/pages.yml');
for (const f of ['termos.html', 'privacidade.html', 'robots.txt']) {
  assert.ok(pages.includes(f), 'allowlist inclui ' + f);
}

console.log('qa-propriedade ok');
