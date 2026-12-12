// Servidor de feeds do Ávido (Cloudflare Worker)
// 1) Busca feeds RSS, páginas de artigos e a pesquisa de feeds para o app,
//    porque a maioria dos sites não deixa o navegador ler essas coisas direto.
// 2) Guarda a sincronização entre aparelhos (rota /sync), num banco D1 ligado com o nome DB.
// Só responde a pedidos vindos dos endereços do Ávido.
// Se houver um segredo chamado CHAVE nas configurações do Worker, só atende quem mandar essa chave:
// assim o servidor fica só para os seus aparelhos.

const ORIGENS_PERMITIDAS = [
  'https://avidoradioapp.online',
  'https://www.avidoradioapp.online',
  'https://ruanisvi.github.io',
  'https://localhost', // APK do Ávido (é o endereço interno da página dentro do app)
];

const TAMANHO_MAXIMO = 5 * 1024 * 1024;       // 5 MB por feed ou página
const TAMANHO_MAXIMO_SYNC = 1500 * 1024;      // 1,5 MB por sincronização (o banco aceita até 2 MB)

export default {
  async fetch(request, env) {
    const origem = request.headers.get('Origin') || '';
    const permitida = ORIGENS_PERMITIDAS.includes(origem);
    const cors = {
      'Access-Control-Allow-Origin': permitida ? origem : ORIGENS_PERMITIDAS[0],
      'Access-Control-Allow-Methods': 'GET, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, X-Avido-Sync, X-Avido-Chave',
      'Access-Control-Max-Age': '86400',
      'Access-Control-Expose-Headers': 'X-Avido-Servidor',
      'Vary': 'Origin',
    };

    if (request.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (!permitida) return new Response('Origem não permitida', { status: 403, headers: cors });

    if (env && env.CHAVE) {
      const url = new URL(request.url);
      const enviada = request.headers.get('X-Avido-Chave') || url.searchParams.get('k') || '';
      if (!(await mesmaChave(enviada, env.CHAVE))) {
        return new Response(JSON.stringify({ erro: 'chave' }), { status: 401, headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8' } });
      }
    }

    if (new URL(request.url).pathname === '/sync') return sincronizar(request, env, cors);
    if (request.method !== 'GET') return new Response('Método não permitido', { status: 405, headers: cors });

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
          'X-Avido-Servidor': '3',
        },
      });
    } catch (erro) {
      return new Response('Não consegui acessar esse endereço', { status: 502, headers: cors });
    }
  },
};

/* ---------- Sincronização entre aparelhos ----------
   O app manda o código de sincronização no cabeçalho X-Avido-Sync. O banco nunca guarda o código,
   só uma impressão dele (SHA-256), então quem olhar o banco não descobre o código.
   Cada gravação tem um número de versão: se outro aparelho gravou antes, o servidor responde 409
   com a versão nova, e o app junta as duas antes de tentar de novo. Assim nada se perde. */
let tabelaPronta = false;

async function sincronizar(request, env, cors) {
  const json = (dados, status = 200) => new Response(JSON.stringify(dados), {
    status, headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Avido-Servidor': '3' },
  });
  if (!env || !env.DB) return json({ erro: 'sem-banco' }, 501);

  const codigo = (request.headers.get('X-Avido-Sync') || '').trim();
  if (!/^[a-z0-9-]{24,80}$/.test(codigo)) return json({ erro: 'codigo' }, 400);
  const id = await impressao(codigo);

  if (!tabelaPronta) {
    await env.DB.prepare('CREATE TABLE IF NOT EXISTS sync (id TEXT PRIMARY KEY, ver INTEGER NOT NULL, doc TEXT NOT NULL, atualizado INTEGER NOT NULL)').run();
    tabelaPronta = true;
  }

  if (request.method === 'GET') {
    const linha = await env.DB.prepare('SELECT ver, doc FROM sync WHERE id = ?').bind(id).first();
    if (!linha) return json({ erro: 'nao-existe' }, 404);
    return json({ ver: linha.ver, doc: JSON.parse(linha.doc) });
  }

  if (request.method === 'DELETE') {
    await env.DB.prepare('DELETE FROM sync WHERE id = ?').bind(id).run();
    return json({ ok: true });
  }

  if (request.method === 'PUT') {
    const texto = await request.text();
    if (texto.length > TAMANHO_MAXIMO_SYNC) return json({ erro: 'grande-demais' }, 413);
    let pedido;
    try { pedido = JSON.parse(texto); } catch (e) { return json({ erro: 'formato' }, 400); }
    if (!pedido || typeof pedido.doc !== 'object' || !Number.isInteger(pedido.base)) return json({ erro: 'formato' }, 400);
    const doc = JSON.stringify(pedido.doc), agora = Date.now();

    let mudou;
    if (pedido.base === 0) {
      // Primeira gravação: só cria se ainda não existir
      const r = await env.DB.prepare('INSERT OR IGNORE INTO sync (id, ver, doc, atualizado) VALUES (?, 1, ?, ?)').bind(id, doc, agora).run();
      mudou = r.meta.changes > 0;
    } else {
      const r = await env.DB.prepare('UPDATE sync SET ver = ver + 1, doc = ?, atualizado = ? WHERE id = ? AND ver = ?').bind(doc, agora, id, pedido.base).run();
      mudou = r.meta.changes > 0;
    }
    if (mudou) return json({ ver: pedido.base + 1 });

    // Outro aparelho gravou antes (ou o código foi apagado): devolve o que está lá para o app juntar
    const linha = await env.DB.prepare('SELECT ver, doc FROM sync WHERE id = ?').bind(id).first();
    if (!linha) return json({ erro: 'nao-existe' }, 404);
    return json({ ver: linha.ver, doc: JSON.parse(linha.doc) }, 409);
  }

  return json({ erro: 'metodo' }, 405);
}

// Compara as impressões das duas chaves, para a resposta não revelar quantas letras estavam certas
async function mesmaChave(a, b) {
  return (await impressao('chave:' + a)) === (await impressao('chave:' + b));
}

async function impressao(texto) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('avido-sync:' + texto));
  return [...new Uint8Array(bytes)].map(b => b.toString(16).padStart(2, '0')).join('');
}
