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
