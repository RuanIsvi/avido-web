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
      'Vary': 'Origin',
    };

    if (request.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (request.method !== 'GET') return new Response('Método não permitido', { status: 405, headers: cors });
    if (!permitida) return new Response('Origem não permitida', { status: 403, headers: cors });

    const alvo = new URL(request.url).searchParams.get('url');
    if (!alvo || !/^https?:\/\//i.test(alvo)) {
      return new Response('Informe o endereço em ?url=', { status: 400, headers: cors });
    }

    try {
      const resposta = await fetch(alvo, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; AvidoRSS/1.0; +https://avidoradioapp.online)',
          'Accept': 'application/rss+xml, application/atom+xml, application/xml, text/xml, text/html, application/json;q=0.9, */*;q=0.8',
          'Accept-Language': 'pt-BR,pt;q=0.9,en;q=0.7',
        },
        redirect: 'follow',
        cf: { cacheTtl: 300, cacheEverything: true }, // guarda por 5 minutos: abre mais rápido da próxima vez
      });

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
        },
      });
    } catch (erro) {
      return new Response('Não consegui acessar esse endereço', { status: 502, headers: cors });
    }
  },
};
