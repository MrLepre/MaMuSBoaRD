# Identidade visual — Távola Viva (design-v3)

A mesa de campanha à noite, não um painel SaaS.

## Assinatura
Reconhecível em screenshot sem logo: grade de battlemap quase invisível no
canvas, constelação de pontos das notas, losango (face do dado) marcando
assunto/campanha ativa e título Cinzel grande sobre régua fina na cor da
campanha. Composição editorial assimétrica: hero 7/4, campanha ativa
deslocada, índice de linhas em vez de parede de cards.

## Recusa
Box-in-box, gradiente genérico, emoji como ícone principal, sombra em
tudo, card igual sem hierarquia, badge-pill decorativo.

## Cor
Nenhuma cor fixa nova. Tudo deriva de `--cam-*`/`--ds-*`, alimentadas pelo
tema do sistema/campanha; trocar campanha muda a UI inteira. Preto/branco
só dentro de `color-mix`.

## Tipo e movimento
Cinzel 900 no título, EB Garamond na frase de respiro, UI do sistema
legível, metadado em caixa alta com tracking e números tabulares.
Motion épico e calmo: 140–380ms, transform/opacity, `prefers-reduced-motion`
desliga entrada e giro de ícone.

## Antes/depois
Antes (design-v2): canvas contínuo correto, mas genérico — sem motivo
próprio, título e metadado no mesmo ritmo de qualquer app escuro.
Depois: motivo mapa/constelação/dado, hierarquia dramática contida,
ícone SVG principal com giro de losango no hover, secundário do Mais
dessaturado, primário como selo e secundário como texto com régua.

## Auditoria e três direções (refino design-v4)

Print da Campanha + telas inicial/Jogar/Notas/Galeria/Perfil/Mais/login:
o problema não era só caixa. Era ritmo de dashboard: tudo no mesmo peso,
emoji fazendo papel de ícone, eyebrow decorativo repetido, ação secundária
competindo com a principal e nenhum motivo que só o MaMuSBoaRD teria.

1. **Atlas de Elarion** — pergaminho, mapa-múndi, selos dos reinos.
   Forte no mundo dele, mas prende o produto a uma campanha e envelhece
   mal em sistema sci-fi/cyberpunk. Recusada como base; fica o mapa.
2. **Grimório** — página de livro, capitular, margem anotada.
   Bonita em Notas, lenta em Jogar/mapa e vira fantasia genérica rápido.
   Recusada como base; fica a frase em Garamond e o índice numerado.
3. **Távola Viva** — mesa à noite: grade do battlemap, constelação das
   notas, losango do dado, régua na cor da campanha. Funciona em qualquer
   sistema porque a cor e o nome da campanha são o conteúdo. **Escolhida.**

Autocrítica brutal da v3: grade em tudo vira papel quadriculado, losango
repetido vira bullet de template e camada CSS sozinha não muda hierarquia.
Refino v4: grade só como atmosfera fraca, campanha ganha índice editorial
01/02 no lugar do castelo emoji, título/eyebrow/botão principal sem emoji,
seções numeradas por contador, espinha vertical da campanha e respiro
maior entre assuntos. Se tirar logo e cor, ainda se reconhece pelo índice,
pela régua e pelo losango — não pelo enfeite.
