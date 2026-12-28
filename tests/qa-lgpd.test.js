const fs=require('fs'); const assert=require('assert');
const auth=fs.readFileSync('js/auth/auth.js','utf8'), index=fs.readFileSync('index.html','utf8'), priv=fs.readFileSync('privacidade.html','utf8'), termos=fs.readFileSync('termos.html','utf8');
assert(auth.includes('auth-aceite-termos')&&!auth.includes('auth-aceite-termos" checked'));
assert(auth.includes('aceite_termos_versao'));
assert(index.includes('Exportar meus dados')&&index.includes('Excluir minha conta'));
assert(priv.includes('marcelorod.profissional@gmail.com')&&priv.includes('base legal')&&priv.includes('Não usamos analytics'));
assert(termos.includes('autorização do responsável'));
assert(fs.existsSync('supabase/functions/excluir-conta/index.ts'));
console.log('qa-lgpd ok');
