/* =========================================================
   Ávido — Cartão de clima (Open-Meteo)
   Uso: <div id="clima"></div> na tela inicial e
   <script src="clima.js"></script> antes de </body>.
   O app chama window.climaRender() a cada redesenho.
   Não precisa de chave de API.
   ========================================================= */
(function () {
  // A tela inicial do Ávido é redesenhada várias vezes; o app chama window.climaRender()
  // a cada redesenho e o cartão volta com o último estado, sem baixar de novo.
  let ALVO = null, ultimaTela = null;
  function mostrar(fn) { ultimaTela = fn; ALVO = document.getElementById('clima'); if (ALVO) fn(); }

  const CHAVE_LOCAL = 'avido_clima_local';   // cidade/coords escolhidas
  const CHAVE_CACHE = 'avido_clima_cache';   // último clima baixado
  const VALIDADE_MS = 15 * 60 * 1000;        // 15 minutos (a Open-Meteo atualiza nesse ritmo)

  // ---------- estilos (vidro, no padrão do app) ----------
  const css = `
  #clima .clima-card{display:flex;align-items:center;gap:14px;margin:0 0 18px;
    padding:14px 18px;border-radius:22px;cursor:pointer;
    background:var(--glass);border:1px solid var(--glass-line);box-shadow:var(--glass-shadow);
    backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);
    color:var(--text);font:inherit;width:100%;text-align:left;box-sizing:border-box}
  #clima .clima-icone{font-size:34px;line-height:1}
  #clima .clima-temp{font:700 28px var(--font-display)}
  #clima .clima-info{display:flex;flex-direction:column;flex:1;min-width:0}
  #clima .clima-cidade{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  #clima .clima-sub{color:var(--muted);font-size:.9em}
  #clima .clima-form{display:flex;gap:8px;margin-top:8px}
  #clima .clima-form input{flex:1;min-width:0;padding:10px 14px;border-radius:14px;
    border:1px solid var(--glass-line);background:var(--chip);color:var(--text);font:inherit}
  #clima .clima-opcoes{display:flex;flex-direction:column;margin-top:6px}
  #clima .clima-opcao{display:flex;flex-direction:column;gap:2px;padding:10px 4px;border:0;
    border-top:1px solid var(--glass-line);background:none;color:var(--text);font:inherit;text-align:left;cursor:pointer}
  #clima .clima-opcao:first-child{border-top:0}
  #clima .clima-aviso{padding:8px 4px}
  #clima .clima-form button{padding:10px 14px;border-radius:14px;border:0;
    background:var(--chip);color:var(--text);font:inherit;cursor:pointer}`;
  const style = document.createElement('style');
  style.textContent = css;
  document.head.appendChild(style);
  let iniciado = false;

  // ---------- códigos de tempo da Open-Meteo ----------
  function descrever(codigo, dia) {
    const t = {
      0: [dia ? '☀️' : '🌙', 'Céu limpo'],
      1: [dia ? '🌤️' : '🌙', 'Poucas nuvens'],
      2: ['⛅', 'Parcialmente nublado'],
      3: ['☁️', 'Nublado'],
      45: ['🌫️', 'Neblina'], 48: ['🌫️', 'Neblina'],
      51: ['🌦️', 'Garoa'], 53: ['🌦️', 'Garoa'], 55: ['🌦️', 'Garoa forte'],
      61: ['🌧️', 'Chuva fraca'], 63: ['🌧️', 'Chuva'], 65: ['🌧️', 'Chuva forte'],
      80: ['🌦️', 'Pancadas de chuva'], 81: ['🌧️', 'Pancadas de chuva'], 82: ['⛈️', 'Temporal'],
      95: ['⛈️', 'Trovoadas'], 96: ['⛈️', 'Trovoadas com granizo'], 99: ['⛈️', 'Trovoadas com granizo']
    };
    return t[codigo] || ['🌡️', 'Tempo instável'];
  }

  // ---------- armazenamento seguro ----------
  const ler = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
  const gravar = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

  // ---------- telas do cartão ----------
  function telaInicial() { mostrar(() => {
    ALVO.innerHTML = `
      <button class="clima-card" id="clima-ativar">
        <span class="clima-icone">🌤️</span>
        <span class="clima-info">
          <span class="clima-cidade">Ver o clima da sua região</span>
          <span class="clima-sub">Toque para usar sua localização</span>
        </span>
      </button>`;
    document.getElementById('clima-ativar').onclick = usarGPS;
  }); }

  // Busca de cidade com sugestões enquanto digita (cidades com o mesmo nome aparecem com estado e país)
  const esc = (t) => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const busca = { msg: '', texto: '', opcoes: [], aviso: '' };
  let espera = null, pedido = 0, focado = false;

  function telaDigitarCidade(msg) {
    busca.msg = msg || 'Digite sua cidade'; busca.texto = ''; busca.opcoes = []; busca.aviso = '';
    focado = true;
    mostrar(desenharBusca);
  }

  function listaHTML() {
    if (busca.aviso) return `<span class="clima-sub clima-aviso">${esc(busca.aviso)}</span>`;
    return busca.opcoes.map((c, i) => `
      <button type="button" class="clima-opcao" data-i="${i}">
        <strong>${esc(c.name)}</strong>
        <span class="clima-sub">${esc([c.admin1, c.country].filter(Boolean).join(', '))}</span>
      </button>`).join('');
  }

  function desenharBusca() {
    const temLocal = !!ler(CHAVE_LOCAL);
    ALVO.innerHTML = `
      <div class="clima-card" style="flex-direction:column;align-items:stretch;cursor:default">
        <span class="clima-sub">${esc(busca.msg)}</span>
        <form class="clima-form" id="clima-form">
          <input id="clima-cidade" placeholder="Ex.: Ribeirão Preto" autocomplete="off" enterkeyhint="search" value="${esc(busca.texto)}">
          ${temLocal ? '<button type="button" class="clima-cancelar" id="clima-cancelar">Cancelar</button>' : ''}
        </form>
        <div class="clima-opcoes" id="clima-opcoes">${listaHTML()}</div>
      </div>`;
    const campo = document.getElementById('clima-cidade');
    campo.onfocus = () => { focado = true; };
    campo.onblur = () => { setTimeout(() => { if (campo.isConnected) focado = false; }); }; // sumiu num redesenho: continua digitando
    if (focado) { campo.focus(); campo.setSelectionRange(campo.value.length, campo.value.length); } // o app redesenhou a tela enquanto digitava
    campo.oninput = () => {
      busca.texto = campo.value;
      clearTimeout(espera);
      const nome = campo.value.trim();
      if (nome.length < 2) { busca.opcoes = []; busca.aviso = ''; return atualizarLista(); }
      espera = setTimeout(() => buscarCidade(nome), 350);
    };
    document.getElementById('clima-form').onsubmit = (e) => {
      e.preventDefault();
      clearTimeout(espera);
      if (busca.opcoes.length === 1) return escolher(0);
      const nome = campo.value.trim();
      if (nome) buscarCidade(nome);
    };
    const cancelar = document.getElementById('clima-cancelar');
    if (cancelar) cancelar.onclick = () => { const l = ler(CHAVE_LOCAL); if (l) carregarClima(l); };
    ligarOpcoes();
  }

  function atualizarLista() {
    const caixa = document.getElementById('clima-opcoes');
    if (!caixa) return;
    caixa.innerHTML = listaHTML();
    ligarOpcoes();
  }

  function ligarOpcoes() {
    document.querySelectorAll('#clima .clima-opcao').forEach(b => { b.onclick = () => escolher(+b.dataset.i); });
  }

  function escolher(i) {
    const c = busca.opcoes[i];
    if (!c) return;
    salvarLocal({ lat: c.latitude, lon: c.longitude, cidade: c.name });
  }

  function telaClima(d) { mostrar(() => {
    const [icone, texto] = descrever(d.codigo, d.dia);
    ALVO.innerHTML = `
      <button class="clima-card" id="clima-trocar" title="Toque para trocar a cidade">
        <span class="clima-icone">${icone}</span>
        <span class="clima-temp">${Math.round(d.temp)}°</span>
        <span class="clima-info">
          <span class="clima-cidade">${d.cidade}</span>
          <span class="clima-sub">${texto} · ${Math.round(d.min)}° / ${Math.round(d.max)}°</span>
        </span>
      </button>`;
    document.getElementById('clima-trocar').onclick = () => telaDigitarCidade('Trocar cidade');
  }); }

  // ---------- localização ----------
  function usarGPS() {
    if (!navigator.geolocation) return telaDigitarCidade();
    navigator.geolocation.getCurrentPosition(async (pos) => {
      const lat = pos.coords.latitude, lon = pos.coords.longitude;
      let cidade = 'Sua localização';
      try { // nome da cidade (serviço gratuito, sem chave)
        const r = await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=pt`);
        const j = await r.json();
        cidade = j.city || j.locality || cidade;
      } catch {}
      salvarLocal({ lat, lon, cidade });
    }, () => telaDigitarCidade('Sem acesso à localização. Digite sua cidade:'),
    { timeout: 10000, maximumAge: 3600000 });
  }

  async function buscarCidade(nome) {
    const meu = ++pedido;
    try {
      const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(nome)}&count=8&language=pt`);
      const j = await r.json();
      if (meu !== pedido) return; // chegou uma busca mais nova
      busca.opcoes = j.results || [];
      busca.aviso = busca.opcoes.length ? '' : 'Nenhuma cidade encontrada com esse nome.';
    } catch {
      if (meu !== pedido) return;
      busca.opcoes = []; busca.aviso = 'Sem conexão. Tente de novo.';
    }
    atualizarLista();
  }

  function salvarLocal(local) {
    gravar(CHAVE_LOCAL, local);
    gravar(CHAVE_CACHE, null); // força atualizar
    carregarClima(local);
  }

  // ---------- clima ----------
  async function carregarClima(local) {
    const cache = ler(CHAVE_CACHE);
    if (cache && cache.cidade === local.cidade && Date.now() - cache.hora < VALIDADE_MS) {
      return telaClima(cache);
    }
    try {
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${local.lat}&longitude=${local.lon}`
        + `&current=temperature_2m,weather_code,is_day&daily=temperature_2m_max,temperature_2m_min`
        + `&timezone=auto&forecast_days=1`;
      const j = await (await fetch(url)).json();
      const d = {
        cidade: local.cidade,
        temp: j.current.temperature_2m,
        codigo: j.current.weather_code,
        dia: j.current.is_day === 1,
        max: j.daily.temperature_2m_max[0],
        min: j.daily.temperature_2m_min[0],
        hora: Date.now()
      };
      gravar(CHAVE_CACHE, d);
      telaClima(d);
    } catch {
      if (cache) telaClima(cache); else mostrar(() => { ALVO.innerHTML = ''; });
    }
  }

  // ---------- início ----------
  window.climaRender = function () {
    if (!document.getElementById('clima')) return;
    const local = ler(CHAVE_LOCAL);
    if (!iniciado) { iniciado = true; return local ? carregarClima(local) : telaInicial(); }
    const cache = ler(CHAVE_CACHE);
    if (local && (!cache || Date.now() - cache.hora >= VALIDADE_MS)) return carregarClima(local);
    if (ultimaTela) mostrar(ultimaTela);
  };
  window.climaRender();
})();
