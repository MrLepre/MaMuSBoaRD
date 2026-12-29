const fs=require('fs');const assert=require('assert');
const css=fs.readFileSync('style.css','utf8'),js=fs.readFileSync('js/social/social.js','utf8'),html=fs.readFileSync('index.html','utf8');
assert(css.includes('.modal-perfil-publico{z-index:1700}'),'modal acima do header');
assert(css.includes('#perfil-publico-conteudo{max-height:calc(100dvh - 32px);overflow-y:auto'),'scroll interno');
assert(css.includes('width:min(560px,calc(100vw - 32px))'),'largura segura');
assert((js.match(/scrollTop=0/g)||[]).length>=4,'reset scroll ao abrir e renderizar');
assert(js.includes("focus({preventScroll:true})"),'foco sem rolar');
assert(html.includes('design-v61'));
console.log('modal-perfil-publico ok');
