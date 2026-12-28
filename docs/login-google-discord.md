# Login Google e Discord — ativação

O front já chama Supabase Auth (`signInWithOAuth` para entrar/criar e
`linkIdentity` para vincular à conta logada). Nenhum segredo fica no site.
Enquanto o provedor não estiver ativado, a tela mostra erro honesto e o
login por nick/e-mail continua funcionando.

URLs deste projeto:

- Site: `https://mrlepre.github.io/MaMuSBoaRD/`
- Callback que Google/Discord devem aceitar (callback do Supabase):
  `https://rolrbrtpqbchyxmjmvzr.supabase.co/auth/v1/callback`

## 1. Supabase

1. Authentication → URL Configuration:
   - Site URL: `https://mrlepre.github.io/MaMuSBoaRD/`
   - Redirect URLs: adicionar `https://mrlepre.github.io/MaMuSBoaRD/**`
     (cobre retorno OAuth e link de convite).
2. Authentication → Providers: ativar Google e Discord e colar Client ID
   e Client Secret de cada um **só nesse painel**. Nunca mandar segredo
   por chat, e-mail ou commit.
3. Authentication → Settings/Advanced: ativar **Manual Linking**
   (vincular Google/Discord a uma conta existente pelo Perfil).

## 2. Google

1. Google Cloud Console → APIs & Services → Credentials → Create OAuth
   client ID → Web application.
2. Authorized JavaScript origin: `https://mrlepre.github.io`
3. Authorized redirect URI: a URL de callback do Supabase acima.
4. Copiar Client ID/Secret para Authentication → Providers → Google no
   Supabase. Se a tela de consentimento estiver em teste, adicionar os
   e-mails de teste ou publicar o app.

## 3. Discord

1. Discord Developer Portal → New Application → OAuth2.
2. Redirects: adicionar a URL de callback do Supabase acima.
3. Copiar Client ID/Secret para Authentication → Providers → Discord no
   Supabase.

## Conferência depois de ativar

- Deslogado: aceitar Termos/Privacidade e entrar com Google e com Discord;
  conta/perfil devem nascer com nome e foto do provedor.
- Logado numa conta antiga: Perfil → Contas vinculadas → Vincular
  Google/Discord; sair e entrar pelo provedor deve cair na mesma conta,
  com campanhas e notas intactas.
- Conta do provedor já usada em outro usuário não vincula: o site avisa.
