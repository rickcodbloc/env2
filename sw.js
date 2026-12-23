// v2027.60 (app 2027.60): Uso dos envelopes em barra fina, anel ou nenhum (Ajustes › Envelopes, em todos os aparelhos), que anda até o valor novo e aparece na Busca › Ajuda; nota no celular com o cabeçalho na cor dela, que sai ao rolar para baixo (no toque); grupos do Mês que se juntam já com os cantos retos; em Ajustes, desenhos da linha Envelopes maiores e uma altura só para Modo, Menu lateral, Exportar, Importar e Redefinir; no iPhone instalado, a faixa da hora acompanha a cor do topo, também quando uma janela ou o menu escurece a página, e o menu começa 10 px abaixo dela; Redefinir e restaurar não trazem de volta uma nota aberta, e Redefinir volta também o modo e as opções das telas; telas começam no topo; barra geral mais fina no Início e no envelope aberto; frases de data mais curtas e limite de 50 anos; quatro ícones novos. Dados e backup não mudam.
// Versões anteriores do cache: Documentos/Tecnico/Historico_Cache_Service_Worker.md, na pasta do projeto (fora do site e do cache do app).
const CACHE_NAME = 'envelopes-cache-v2027-60';
// A raiz do escopo é o endereço canônico, sem redirecionamento de index.html.
const APP_SHELL_URL = new URL('./', self.registration.scope).href;
const APP_SHELL_REQUEST = new Request(APP_SHELL_URL, { cache: 'reload', redirect: 'error' });
const LEGACY_START_URL = new URL('index.html', APP_SHELL_URL).href;

const MANUAL_PAGE_URL = new URL('manual/', APP_SHELL_URL).href;
const MANUAL_WEB_PATH = new URL(MANUAL_PAGE_URL).pathname;
const MANUAL_FILE_PATH = new URL('index.html', MANUAL_PAGE_URL).pathname;
const MANUAL_IMAGE_PATH = new URL('img/', MANUAL_PAGE_URL).pathname;
// Texto, estilos e busca do manual. São guardados na instalação, mas não a bloqueiam:
// se algum faltar, o aplicativo instala normalmente e o arquivo é buscado na próxima conexão.
// O endereço canônico da página é a pasta manual/, sem o redirecionamento de index.html.
const MANUAL_PAGE_REQUEST = new Request(MANUAL_PAGE_URL, { cache: 'reload', redirect: 'error' });
const MANUAL_ASSET_REQUESTS = new Map(['manual.css', 'manual.js'].map(file => {
  const url = new URL(file, MANUAL_PAGE_URL);
  return [url.pathname, new Request(url.href, { cache: 'reload', redirect: 'error' })];
}));
const MANUAL_CORE_REQUESTS = [MANUAL_PAGE_REQUEST, ...MANUAL_ASSET_REQUESTS.values()];

// Manual: usa a cópia da instalação; sem ela, busca na rede e guarda para o uso offline.
const fetchManualResource = async (cache, request) => {
  const saved = await cache.match(request);
  if (saved && !saved.redirected) return saved;
  const response = await fetch(request);
  if (response.ok && !response.redirected) await cache.put(request, response.clone()).catch(() => {});
  return response;
};

// As imagens ficam no cache conforme a consulta e são opcionais para o leitor.
const fetchManualImage = async (cache, request) => {
  const saved = await cache.match(request);
  if (saved && !saved.redirected) return saved;

  const response = await fetch(request, { cache: 'reload' });
  if (response.ok && !response.redirected && response.headers.get('Content-Type')?.startsWith('image/')) {
    await cache.put(request, response.clone()).catch(() => {});
  }
  return response;
};

const ASSETS_TO_CACHE = [
  // Atualiza o HTML também nas revisões que reutilizam o nome do cache.
  APP_SHELL_REQUEST,
  './manifest.json',
  './apple-touch-icon.png',
  './icon-192.png'
];

// Instalação: armazena os recursos essenciais do aplicativo e, em seguida, o manual.
// Os essenciais continuam obrigatórios; cada arquivo do manual é opcional e independente.
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(ASSETS_TO_CACHE);
    await Promise.all(MANUAL_CORE_REQUESTS.map(async request => {
      try {
        const response = await fetch(request);
        if (response.ok && !response.redirected) await cache.put(request, response);
      } catch (error) {
        // Sem conexão ou arquivo ausente: o manual será guardado quando for aberto online.
      }
    }));
    await self.skipWaiting();
  })());
});

// Ativação: remove somente versões antigas do cache deste projeto.
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(cacheNames => Promise.all(
        cacheNames.map(cache => {
          if (
            cache.startsWith('envelopes-cache-') &&
            cache !== CACHE_NAME
          ) {
            return caches.delete(cache);
          }
        })
      ))
      .then(() => self.clients.claim())
  );
});

// Interceptação: consulta somente o cache deste aplicativo.
// Usa o cache quando disponível e a rede como alternativa; se uma navegação falhar offline,
// entrega o HTML da raiz em cache para manter a SPA acessível.
self.addEventListener('fetch', event => {
  const request = event.request;

  // Não intercepta requisições que não sejam GET.
  if (request.method !== 'GET') return;

  // Não interfere em requisições para outros domínios.
  const requestUrl = new URL(request.url);
  if (requestUrl.origin !== self.location.origin) return;

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      // Instalações anteriores podem continuar abrindo index.html. Entrega o HTML
      // da raiz diretamente, sem devolver ao Safari uma resposta redirecionada.
      if (request.mode === 'navigate' && (
        requestUrl.pathname === new URL(APP_SHELL_URL).pathname ||
        requestUrl.pathname === new URL(LEGACY_START_URL).pathname
      )) {
        const appShell = await cache.match(APP_SHELL_URL);
        if (appShell && !appShell.redirected) return appShell;
        return fetch(APP_SHELL_REQUEST);
      }

      const manualNavigation = request.mode === 'navigate'
        && (requestUrl.pathname === MANUAL_WEB_PATH || requestUrl.pathname === MANUAL_FILE_PATH);
      if (manualNavigation) return fetchManualResource(cache, MANUAL_PAGE_REQUEST);
      const manualAsset = MANUAL_ASSET_REQUESTS.get(requestUrl.pathname);
      if (manualAsset) return fetchManualResource(cache, manualAsset);
      if (requestUrl.pathname.startsWith(MANUAL_IMAGE_PATH)) {
        return fetchManualImage(cache, request);
      }

      const cachedResponse = await cache.match(request);
      if (cachedResponse && (request.mode !== 'navigate' || !cachedResponse.redirected)) {
        return cachedResponse;
      }

      try {
        return await fetch(request);
      } catch (error) {
        if (request.mode === 'navigate') {
          const appShell = await cache.match(APP_SHELL_URL);

          if (appShell && !appShell.redirected) return appShell;
        }

        throw error;
      }
    })()
  );
});
