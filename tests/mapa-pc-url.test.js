/* Mapa da mesa pelo PC ou por URL. */
const fs=require('fs'),path=require('path');const raiz=path.join(__dirname,'..');
const tts=fs.readFileSync(path.join(raiz,'js/tts/tts.js'),'utf8');
const idx=fs.readFileSync(path.join(raiz,'index.html'),'utf8');
let f=0;const ok=(c,n)=>{console.log((c?'✅ ':'❌ ')+n);if(!c)f++;};
ok(tts.includes('🖼️ Galeria')&&tts.includes('📁 Do meu PC')&&tts.includes('🔗 Por URL'),'três caminhos claros');
ok(tts.includes('accept="image/png,image/jpeg,image/webp,image/gif"'),'PC aceita png/jpg/webp/gif');
ok(tts.includes('arquivo.size > 12 * 1024 * 1024'),'limite 12 MB claro');
ok(tts.includes('Este arquivo não é imagem'),'arquivo inválido recusado');
ok(tts.includes('tts-mapa-pc-nome')&&tts.includes('tts-mapa-url-nome'),'nome editável');
ok(tts.includes("pasta: 'Mapas'")&&tts.includes("eq('campanha_id', id)"),'guarda no álbum Mapas da campanha ativa');
ok(tts.includes("'mapa-pc:'")&&tts.includes("'mapa-url:'")&&tts.includes('já estava na galeria, sem duplicar'),'sem duplicar PC/URL');
ok(tts.includes('/^https?:$/')&&tts.includes('Só aceito link http ou https'),'URL valida http/https');
ok(tts.includes('link direto da imagem, não da página'),'URL inválida erro claro');
ok(tts.includes('bloqueia o recorte')&&tts.includes('Para não esticar, baixe a imagem'),
  'URL sem CORS e proporcao diferente bloqueada, nao estica');
ok(tts.includes('comprimirMapaParaJpeg')&&tts.includes('2048 / Math.max'),'compressão até 2048 sem destruir leitura');
ok(tts.includes('await usarMapaGaleriaTts()'),'guardar já usa na mesa, mesmo recorte/status');
ok(tts.includes("throw new Error('Só o mestre troca o mapa da mesa.')"),'player não troca');
ok(idx.includes('tts.js?v=tts-v32'),'versão nova servida');
console.log(f?`\n${f} falha(s)`:'\nTudo certo.');process.exit(f?1:0);
