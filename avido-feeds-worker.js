// Servidor de feeds do Ávido (Cloudflare Worker)
// Busca feeds RSS, páginas de artigos e a pesquisa de feeds para o app,
// porque a maioria dos sites não deixa o navegador ler essas coisas direto.
// Só responde a pedidos vindos dos endereços do Ávido.

const ORIGENS_PERMITIDAS = [
  'https://avidoradioapp.online',
  'https://www.avidoradioapp.online',
  'https://ruanisvi.github.io',
];

const TAMANHO_MAXIMO = 5 * 1024 * 1024; // 5 MB

export default {
  async fetch(request) {
    const origem = request.headers.get('Origin') || '';
    const permitida = ORIGENS_PERMITIDAS.includes(origem);
    const cors = {
      'Access-Control-Allow-Origin': permitida ? origem : ORIGENS_PERMITIDAS[0],
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Max-Age': '86400',
      'Access-Control-Expose-Headers': 'X-Avido-Servidor',
      'Vary': 'Origin',
    };

    if (request.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (request.method !== 'GET') return new Response('Método não permitido', { status: 405, headers: cors });
    if (!permitida) return new Response('Origem não permitida', { status: 403, headers: cors });

    const alvo = new URL(request.url).searchParams.get('url');
    if (!alvo || !/^https?:\/\//i.test(alvo)) {
      return new Response('Informe o endereço em ?url=', { status: 400, headers: cors });
    }

    // Alguns sites (The Verge, por exemplo) recusam leitores com nome desconhecido.
    // Então o servidor se apresenta primeiro como um navegador comum e, se for recusado,
    // tenta de novo como leitor de feeds conhecido. Cada tentativa desiste em 15 segundos.
    const IDENTIDADES = [
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      'Feedly/1.0 (+https://feedly.com/poller.html; 1 subscribers; like FeedFetcher-Google)',
    ];
    try {
      let resposta = null;
      for (const ua of IDENTIDADES) {
        const ctl = new AbortController();
        const tempo = setTimeout(() => ctl.abort(), 15000);
        try {
          resposta = await fetch(alvo, {
            headers: {
              'User-Agent': ua,
              'Accept': 'application/rss+xml, application/atom+xml, application/xml, text/xml, text/html, application/json;q=0.9, */*;q=0.8',
              'Accept-Language': 'pt-BR,pt;q=0.9,en;q=0.7',
            },
            redirect: 'follow',
            signal: ctl.signal,
            cf: { cacheTtl: 300, cacheEverything: true }, // guarda por 5 minutos: abre mais rápido da próxima vez
          });
        } catch (e) {
          resposta = null;
        } finally {
          clearTimeout(tempo);
        }
        if (resposta && resposta.status < 400) break; // deu certo: não precisa tentar a outra identidade
      }
      if (!resposta) throw new Error('sem resposta');

      const corpo = await resposta.arrayBuffer();
      if (corpo.byteLength > TAMANHO_MAXIMO) {
        return new Response('Conteúdo grande demais', { status: 413, headers: cors });
      }

      return new Response(corpo, {
        status: resposta.status,
        headers: {
          ...cors,
          'Content-Type': resposta.headers.get('Content-Type') || 'text/plain; charset=utf-8',
          'Cache-Control': 'public, max-age=300',
          'X-Avido-Servidor': '2',
        },
      });
    } catch (erro) {
      return new Response('Não consegui acessar esse endereço', { status: 502, headers: cors });
    }
  },
};
