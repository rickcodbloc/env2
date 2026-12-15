(() => {
    'use strict';

    const embedded = document.documentElement.classList.contains('manual-embedded');

    // Tema do app (v100): acompanha mudanças feitas em outra aba e a troca claro/escuro do sistema.
    if (typeof window.applyManualAppearance === 'function') {
        window.addEventListener('storage', event => {
            if (event.key === null || event.key === 'myAppTheme' || event.key === 'myColorMode') window.applyManualAppearance();
        });
        const systemScheme = window.matchMedia?.('(prefers-color-scheme: dark)');
        if (systemScheme?.addEventListener) systemScheme.addEventListener('change', window.applyManualAppearance);
        else if (systemScheme?.addListener) systemScheme.addListener(window.applyManualAppearance);
    }

    if (location.protocol === 'file:') document.querySelector('.back-link').href = '../index.html';

    // 2027.17 · No navegador, quando o cabeçalho sai da tela, uma cópia dele aparece como faixa fina no topo.
    // Tocar na faixa (fora de Voltar ao app) volta ao início. No app instalado o manual abre sem cabeçalho e a
    // barra do app já faz isso; sem IntersectionObserver, o manual fica como antes.
    const siteHeader = document.querySelector('.site-header');
    if (!embedded && siteHeader && 'IntersectionObserver' in window) {
        const compactBar = document.createElement('div');
        compactBar.className = 'compact-bar';
        compactBar.inert = true;
        compactBar.append(siteHeader.querySelector('.header-row').cloneNode(true));
        document.body.append(compactBar);
        document.documentElement.classList.add('has-compact-bar');
        // A faixa aparece quando o cabeçalho passa por baixo dela (margem do tamanho da faixa).
        new IntersectionObserver(([entry]) => {
            const show = !entry.isIntersecting;
            compactBar.classList.toggle('is-visible', show);
            compactBar.inert = !show;
        }, { rootMargin: '-44px 0px 0px 0px' }).observe(siteHeader);
        compactBar.addEventListener('click', event => {
            if (event.target.closest('a')) return;
            const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
            window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
        });
    }

    const removeAccents = value => value.toLocaleLowerCase('pt-BR')
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '');

    const wordsToIgnore = new Set([
        'a', 'ao', 'aos', 'as', 'com', 'da', 'das', 'de', 'do', 'dos', 'e', 'em',
        'eu', 'me', 'meu', 'meus', 'minha', 'minhas', 'na', 'nas', 'no', 'nos',
        'o', 'os', 'para', 'pelas', 'pelo', 'por', 'qual', 'quais', 'que', 'se',
        'um', 'uma', 'uns', 'umas', 'como', 'onde', 'posso', 'faco', 'fazer', 'quero',
        'quando', 'acontece', 'devo', 'preciso', 'havera', 'haver', 'tem', 'tenho', 'vai', 'ter'
    ]);
    const genericActions = new Set(['lancar', 'lanco', 'registrar', 'registro', 'cadastrar', 'adicionar']);

    const words = value => removeAccents(value).match(/[a-z0-9]+/g) ?? [];
    const entries = [...document.querySelectorAll('[data-entry]')].map(element => {
        const title = element.querySelector('h3').textContent.trim();
        const topic = element.closest('.topic').querySelector('.topic-title').textContent.trim();
        const answer = element.querySelector('[data-answer]').textContent.trim();
        return {
            id: element.id,
            topic,
            title,
            answer,
            titleWords: new Set(words(title)),
            searchWords: new Set(words(element.dataset.keywords ?? '')),
            excerptWords: new Set(words(answer)),
            detailWords: new Set(words(element.textContent))
        };
    });

    function matchesToken(collection, term) {
        if (collection.has(term)) return true;
        if (term.length < 4) return false;
        for (const word of collection) {
            if (word.startsWith(term)) return true;
            if (word.length >= 4 && term === word + 's') return true;
        }
        return false;
    }

    function rankEntry(entry, terms, minimumMatches) {
        let score = 0;
        let matched = 0;
        for (const term of terms) {
            const weight = matchesToken(entry.titleWords, term) ? 8 :
                matchesToken(entry.searchWords, term) ? 5 :
                matchesToken(entry.excerptWords, term) ? 4 :
                matchesToken(entry.detailWords, term) ? 1 : 0;
            if (weight) matched++;
            score += weight;
        }
        return matched >= minimumMatches && score >= 3 ? score + matched * 2 : 0;
    }

    const searchToggle = document.getElementById('search-toggle');
    const searchForm = document.getElementById('search-panel');
    const query = document.getElementById('search-query');
    const searchResults = document.getElementById('search-results');
    const searchStatus = document.getElementById('search-status');
    const clearSearch = document.getElementById('clear-search');
    const topics = document.getElementById('topics');
    const maxResults = 7;

    function findResults(terms) {
        const rank = minimum => entries
            .map(entry => ({ entry, score: rankEntry(entry, terms, minimum) }))
            .filter(match => match.score > 0).sort((a, b) => b.score - a.score);
        const results = rank(Math.ceil(terms.length * .55));
        // Aceita uma correspondência forte quando a pergunta traz palavras desconhecidas.
        if (!results.length && terms.length > 1) {
            return rank(1).filter(match => match.score >= 7);
        }
        return results;
    }

    function updateSearch() {
        const value = query.value.trim();
        const queryWords = [...new Set(words(value).filter(word => !wordsToIgnore.has(word)))];
        const specificWords = queryWords.filter(word => !genericActions.has(word));
        const terms = specificWords.length ? specificWords : queryWords;
        const searching = value.length >= 2;
        const ranked = searching && terms.length ? findResults(terms) : [];

        clearSearch.hidden = query.value.length === 0;
        topics.hidden = searching;
        searchResults.replaceChildren();
        searchResults.hidden = ranked.length === 0;
        if (!searching) {
            searchStatus.textContent = value ? 'Digite pelo menos 2 letras.' : '';
            return;
        }
        if (!ranked.length) {
            searchStatus.textContent = 'Nenhum resultado. Tente uma palavra como “reembolso”, “parcela” ou “backup”.';
            return;
        }

        const fragment = document.createDocumentFragment();
        for (const { entry } of ranked.slice(0, maxResults)) {
            const item = document.createElement('li');
            const link = document.createElement('a');
            link.href = '#' + entry.id;
            const topic = document.createElement('span');
            topic.className = 'result-topic';
            topic.textContent = entry.topic;
            const title = document.createElement('span');
            title.className = 'result-title';
            title.textContent = entry.title;
            const description = document.createElement('span');
            description.className = 'result-description';
            description.textContent = entry.answer;
            link.append(topic, title, description);
            item.append(link);
            fragment.append(item);
        }
        searchResults.append(fragment);
        const shown = Math.min(maxResults, ranked.length);
        searchStatus.textContent = ranked.length === 1 ? '1 resultado' :
            ranked.length > maxResults ? shown + ' de ' + ranked.length + ' resultados' :
                ranked.length + ' resultados';
    }

    function setSearchExpanded(expanded) {
        searchForm.hidden = !expanded;
        searchToggle.setAttribute('aria-expanded', String(expanded));
        searchToggle.setAttribute('aria-label', expanded ? 'Fechar busca' : 'Buscar no manual');
        searchToggle.title = expanded ? 'Fechar busca' : 'Buscar no manual';
        if (expanded) {
            query.focus();
        } else {
            query.value = '';
            updateSearch();
        }
    }

    function openTopic(topic) {
        for (const other of topics.querySelectorAll('.topic[open]')) {
            if (other !== topic) other.open = false;
        }
        topic.open = true;
    }

    for (const topic of topics.querySelectorAll('.topic')) {
        const summary = topic.querySelector('summary');
        summary.addEventListener('click', event => {
            if (event.defaultPrevented) return;
            event.preventDefault();
            if (topic.open) {
                topic.open = false;
                return;
            }
            // Recolher um assunto acima remove altura da página. Compensa só esse deslocamento.
            const topBefore = summary.getBoundingClientRect().top;
            openTopic(topic);
            const shift = summary.getBoundingClientRect().top - topBefore;
            if (shift) window.scrollBy(0, shift);
        });
        const collapse = document.createElement('button');
        collapse.type = 'button';
        collapse.className = 'collapse-topic';
        collapse.textContent = 'Recolher assunto';
        collapse.addEventListener('click', () => {
            topic.open = false;
            summary.focus({ preventScroll: true });
            summary.scrollIntoView({ block: 'nearest' });
        });
        topic.querySelector('.topic-body').append(collapse);
    }

    searchToggle.hidden = false;
    searchToggle.addEventListener('click', () => setSearchExpanded(searchForm.hidden));
    query.addEventListener('input', updateSearch);
    searchForm.addEventListener('submit', event => {
        event.preventDefault();
        searchResults.querySelector('a')?.click();
    });
    searchForm.addEventListener('keydown', event => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        setSearchExpanded(false);
        searchToggle.focus();
    });
    clearSearch.addEventListener('click', () => {
        query.value = '';
        updateSearch();
        query.focus();
    });

    // A busca e endereços com fragmento abrem o assunto antes de revelar a tarefa.
    function revealTarget(hash) {
        let id;
        try { id = decodeURIComponent(hash.slice(1)); }
        catch { return; }
        const target = document.getElementById(id);
        if (!target || !topics.contains(target)) return;
        setSearchExpanded(false);
        const topic = target.closest('.topic');
        if (topic) openTopic(topic);
        const heading = target.querySelector('h3') || target.querySelector('summary');
        if (heading) {
            if (heading.matches('h3')) heading.tabIndex = -1;
            heading.focus({ preventScroll: true });
        }
        target.scrollIntoView({ block: 'start' });
    }

    searchResults.addEventListener('click', event => {
        const link = event.target.closest('a');
        if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        const hash = link.hash;
        // Na PWA, a busca do manual não acrescenta entradas ao histórico da janela.
        if (!embedded) {
            try { history.pushState(null, '', hash); }
            catch { location.hash = hash; }
        }
        revealTarget(hash);
    });
    // 2027.30: na PWA, os links do texto para outro assunto do manual também não acrescentam entradas ao
    // histórico da janela. A entrada ficava depois de fechar o manual, e o gesto de voltar na borda do iPhone
    // trazia a mesma tela do app.
    if (embedded) {
        document.addEventListener('click', event => {
            const link = event.target.closest('a[href^="#"]');
            if (!link || event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
            let target;
            try { target = document.getElementById(decodeURIComponent(link.hash.slice(1))); }
            catch { return; }
            if (!target || !topics.contains(target)) return;
            event.preventDefault();
            revealTarget(link.hash);
        });
    }
    window.addEventListener('hashchange', () => revealTarget(location.hash));
    if (location.hash) revealTarget(location.hash);

    for (const image of document.querySelectorAll('.capture img')) {
        const capture = image.closest('.capture');
        const notice = capture.nextElementSibling;
        const topic = image.closest('.topic');
        const revealImage = () => {
            if (!image.naturalWidth) return;
            capture.hidden = false;
            notice.hidden = true;
        };

        const loadImage = () => {
            if (!topic.open || !capture.hidden) return;
            if (image.complete && !image.naturalWidth) image.src = capture.href;
            image.loading = 'eager';
        };

        image.addEventListener('load', revealImage);
        if (image.complete) revealImage();
        topic.addEventListener('toggle', loadImage);
        window.addEventListener('online', loadImage);
        loadImage();
    }

    const viewer = document.getElementById('capture-viewer');
    if (typeof viewer.showModal !== 'function') return;
    const previewImage = viewer.querySelector('img');
    const surface = viewer.querySelector('.viewer-surface');
    const caption = viewer.querySelector('.viewer-caption');
    const zoom = document.getElementById('zoom-image');
    const close = document.getElementById('close-viewer');
    let opener = null;

    function setZoom(expanded) {
        surface.classList.toggle('zoomed', expanded);
        zoom.setAttribute('aria-pressed', String(expanded));
        zoom.textContent = expanded ? 'Ajustar' : 'Ampliar';
        surface.scrollTop = 0;
        surface.scrollLeft = 0;
    }

    document.addEventListener('click', event => {
        const link = event.target.closest('a.capture');
        if (!link || event.defaultPrevented || event.ctrlKey || event.metaKey ||
            event.shiftKey || event.altKey) return;
        event.preventDefault();
        opener = link;
        const image = link.querySelector('img');
        previewImage.src = link.href;
        previewImage.alt = image.alt;
        surface.style.setProperty('--image-width', image.naturalWidth + 'px');
        caption.textContent = image.alt;
        setZoom(false);
        viewer.showModal();
        close.focus();
    });
    zoom.addEventListener('click', () => setZoom(!surface.classList.contains('zoomed')));
    close.addEventListener('click', () => viewer.close());
    viewer.addEventListener('close', () => {
        setZoom(false);
        if (opener?.isConnected) opener.focus({ preventScroll: true });
    });
    viewer.addEventListener('click', event => {
        if (event.target !== viewer) return;
        const rect = viewer.getBoundingClientRect();
        if (event.clientX < rect.left || event.clientX > rect.right ||
            event.clientY < rect.top || event.clientY > rect.bottom) viewer.close();
    });
})();
