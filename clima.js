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
  const VALIDADE_MS = 30 * 60 * 1000;        // 30 minutos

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
  #clima .clima-form input{flex:1;padding:10px 14px;border-radius:14px;
    border:1px solid var(--glass-line);background:var(--chip);color:var(--text);font:inherit}
  #clima .clima-form button{padding:10px 14px;border-radius:14px;border:0;
    background:var(--accent);color:var(--accent-ink);font:inherit;cursor:pointer}`;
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

  function telaDigitarCidade(msg) { mostrar(() => {
    ALVO.innerHTML = `
      <div class="clima-card" style="flex-direction:column;align-items:stretch;cursor:default">
        <span class="clima-sub">${msg || 'Digite sua cidade'}</span>
        <form class="clima-form" id="clima-form">
          <input id="clima-cidade" placeholder="Ex.: Ribeirão Preto" autocomplete="off">
          <button type="submit">OK</button>
        </form>
      </div>`;
    document.getElementById('clima-form').onsubmit = async (e) => {
      e.preventDefault();
      const nome = document.getElementById('clima-cidade').value.trim();
      if (nome) await buscarCidade(nome);
    };
  }); }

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
    try {
      const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(nome)}&count=1&language=pt`);
      const j = await r.json();
      if (!j.results || !j.results.length) return telaDigitarCidade('Cidade não encontrada. Tente de novo:');
      const c = j.results[0];
      salvarLocal({ lat: c.latitude, lon: c.longitude, cidade: c.name });
    } catch { telaDigitarCidade('Sem conexão. Tente de novo:'); }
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
