<div align="center">

<img src="logo-cervo.svg" alt="Logo do Ávido: cabeça de cervo branca em um círculo azul-marinho" width="140" height="140">

# Ávido

**Rádio, podcasts e notícias num só app.**
Sem cadastro, sem anúncios e sem coletar seus dados.

[**Abrir a versão web**](https://avidoradioapp.online) · [**Baixar para Android**](https://github.com/RuanIsvi/avido-web/releases/latest)

</div>

---

## ✨ O que o Ávido faz

| | |
|---|---|
| 🏠 **Início** | Saudação com seu nome, rádios e episódios recentes, downloads e artigos lidos |
| 📻 **Rádio** | As mais ouvidas do Brasil e busca por milhares de emissoras do mundo |
| 🎙️ **Podcast** | Busca, categorias e episódios que continuam de onde você parou |
| 🎧 **Player em tela cheia** | Capa grande, fundo com as cores da capa, velocidade e timer para desligar |
| ⬇️ **Downloads** | Episódios baixados para ouvir sem internet |
| 📰 **Feed** | Notícias por categoria, fontes em círculos e modo de leitura claro ou escuro |
| 🔎 **Busca de feeds** | Encontre sites por tema, nome ou endereço, ou importe seu arquivo OPML |
| 🔒 **Backup** | Em arquivo ou no seu próprio repositório do GitHub |
| 📺 **Chromecast** | Transmita rádios e episódios para a TV (versão web, no Chrome) |

Também tem tema claro, escuro ou automático, áudio em segundo plano com controles na tela de bloqueio e gestos para deslizar entre as abas.

## 📲 Como usar

- **No navegador:** acesse [avidoradioapp.online](https://avidoradioapp.online). No Chrome do Android, toque em **⋮ → Adicionar à tela inicial** para usar como app.
- **No Android:** baixe o arquivo `.apk` na [página de versões](https://github.com/RuanIsvi/avido-web/releases/latest) e abra para instalar.

A versão Android lê os feeds direto dos sites, então costuma carregar as notícias mais rápido.

## 🔒 Privacidade

O Ávido não tem servidor próprio e não recebe nenhuma informação sua. Favoritos, feeds, histórico e downloads ficam guardados só no seu aparelho. O único envio de dados acontece se você ativar o backup no GitHub, e ele vai para o **seu** repositório.

Para buscar e tocar conteúdo, o app se conecta a serviços públicos como Radio Browser, Apple Podcasts e Feedly. Os detalhes estão em **Perfil → Privacidade**, dentro do app.

## 🛠️ Feito com

- HTML, CSS e JavaScript, num único arquivo, sem frameworks
- [Radio Browser](https://www.radio-browser.info/) para as rádios
- Apple Podcasts para a busca de podcasts
- [Capacitor](https://capacitorjs.com/) para gerar a versão Android
- GitHub Pages para hospedar a versão web

O arquivo `avido-feeds-worker.js` é um servidor opcional para Cloudflare Workers, que deixa a leitura de feeds mais rápida na versão web.

---

<div align="center">

Criado por **Ruan Isvi** com ajuda de IA 💙

</div>
