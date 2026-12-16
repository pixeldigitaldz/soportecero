/**
 * SoporteCero - Main Client-Side Logic
 * Handles deferred AdSense loading, JSON-backed live search/filtering,
 * static pagination preservation, code copy actions, and WebMCP registration.
 */

const ENABLE_ADSENSE = false;

function initDeferredAdSense() {
  if (!ENABLE_ADSENSE || typeof window === 'undefined' || window.__adsenseLoaderInitialized) return;
  window.__adsenseLoaderInitialized = true;

  let loaded = false;
  function loadAdSense() {
    if (loaded) return;
    loaded = true;
    if (document.querySelector('script[src*="pagead2.googlesyndication.com/pagead/js/adsbygoogle.js"]')) {
      return;
    }
    const script = document.createElement('script');
    script.async = true;
    script.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-6956525438386645';
    script.crossOrigin = 'anonymous';
    document.head.appendChild(script);
  }

  ['scroll', 'pointerdown', 'keydown', 'touchstart'].forEach((evt) => {
    window.addEventListener(evt, loadAdSense, { once: true, passive: true });
  });

  if (document.readyState === 'complete') {
    setTimeout(loadAdSense, 2500);
  } else {
    window.addEventListener('load', () => setTimeout(loadAdSense, 2500), { once: true });
  }
}

document.addEventListener('DOMContentLoaded', () => {
  initDeferredAdSense();

  // --- 1. Search, Category Filtering & Static/Dynamic Pagination ---
  const searchInput = document.getElementById('search-input');
  const filterButtons = document.querySelectorAll('.filter-btn');
  const articlesGrid = document.querySelector('.articles-grid');
  const paginationWrapper = document.querySelector('.pagination-controls');
  const articlesSection = document.getElementById('section-title');
  const isEnglish = document.documentElement.lang === 'en' || window.location.pathname.startsWith('/en/');

  const initialGridHtml = articlesGrid ? articlesGrid.innerHTML : '';
  const initialPaginationHtml = paginationWrapper ? paginationWrapper.innerHTML : '';

  let currentCategory = 'all';
  let searchQuery = '';
  let currentPage = 1;
  const itemsPerPage = 20;
  let cachedSearchIndex = null;
  let searchIndexPromise = null;

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  async function getSearchIndex() {
    if (cachedSearchIndex) return cachedSearchIndex;
    if (searchIndexPromise) return searchIndexPromise;

    const indexUrl = isEnglish ? '/search-index.en.json' : '/search-index.es.json';
    searchIndexPromise = fetch(indexUrl)
      .then((res) => {
        if (!res.ok) throw new Error('Search index unavailable');
        return res.json();
      })
      .then((data) => {
        cachedSearchIndex = Array.isArray(data) ? data : [];
        return cachedSearchIndex;
      })
      .catch(() => {
        // Fallback to cards currently in DOM if JSON fetch fails
        const domCards = Array.from(document.querySelectorAll('.article-card')).map((card) => {
          const link = card.querySelector('.card-title a');
          const catEl = card.querySelector('.card-category');
          const tagEls = Array.from(card.querySelectorAll('.card-tag'));
          return {
            title: card.getAttribute('data-title') || (link ? link.textContent : ''),
            category: catEl ? catEl.textContent : '',
            categorySlug: card.getAttribute('data-category') || 'all',
            tags: tagEls.map((t) => t.textContent),
            description: card.getAttribute('data-summary') || '',
            readTime: '',
            url: link ? link.getAttribute('href') : '#'
          };
        });
        cachedSearchIndex = domCards;
        return cachedSearchIndex;
      });

    return searchIndexPromise;
  }

  function renderCardHtml(item) {
    const firstThreeTags = (item.tags || [])
      .slice(0, 3)
      .map((tag) => `<span class="card-tag">${escapeHtml(tag)}</span>`)
      .join('\n');
    const desc = item.description || '';
    const excerpt = desc.length > 150 ? `${desc.substring(0, 147)}...` : desc;
    const readLabel = isEnglish ? 'Read Time' : 'Lectura';
    const href = item.url.startsWith('/') || item.url.startsWith('http') ? item.url : `/${item.url}`;

    return `
    <article class="article-card"
             data-category="${escapeHtml(item.categorySlug)}"
             data-title="${escapeHtml(item.title)}"
             data-tags="${escapeHtml((item.tags || []).join(', ').toLowerCase())}"
             data-summary="${escapeHtml(desc)}">
      <div class="card-content">
        <span class="card-category">${escapeHtml(item.category)}</span>
        <h3 class="card-title">
          <a href="${escapeHtml(href)}">${escapeHtml(item.title)}</a>
        </h3>
        <p class="card-excerpt">${escapeHtml(excerpt)}</p>
        <div class="card-footer">
          <div class="card-tags">${firstThreeTags}</div>
          ${item.readTime ? `<span>${readLabel}: ${escapeHtml(item.readTime)}</span>` : ''}
        </div>
      </div>
    </article>`;
  }

  async function applySearchAndFilter() {
    if (!articlesGrid) return;

    // Preserve pure SSR cards and static <a href> pagination when unfiltered
    if (currentCategory === 'all' && !searchQuery) {
      articlesGrid.innerHTML = initialGridHtml;
      if (paginationWrapper) {
        paginationWrapper.innerHTML = initialPaginationHtml;
        paginationWrapper.style.display = initialPaginationHtml.trim() ? 'flex' : 'none';
      }
      return;
    }

    const items = await getSearchIndex();
    const matching = items.filter((item) => {
      const matchesCat = currentCategory === 'all' || item.categorySlug === currentCategory;
      if (!matchesCat) return false;
      if (!searchQuery) return true;
      const haystack = `${item.title} ${(item.tags || []).join(' ')} ${item.description}`.toLowerCase();
      return haystack.includes(searchQuery);
    });

    if (matching.length === 0) {
      articlesGrid.innerHTML = `
        <div id="no-results-msg" class="no-results">
          <h3>${isEnglish ? 'No results found' : 'No se encontraron resultados'}</h3>
          <p>${isEnglish ? 'Try different keywords or switch the selected category.' : 'Intenta buscar con otros términos o cambia la categoría seleccionada.'}</p>
        </div>`;
      if (paginationWrapper) paginationWrapper.style.display = 'none';
      return;
    }

    const totalPages = Math.ceil(matching.length / itemsPerPage);
    if (currentPage > totalPages) currentPage = totalPages;
    if (currentPage < 1) currentPage = 1;

    const start = (currentPage - 1) * itemsPerPage;
    const slice = matching.slice(start, start + itemsPerPage);
    articlesGrid.innerHTML = slice.map(renderCardHtml).join('\n');

    if (paginationWrapper) {
      paginationWrapper.style.display = 'flex';
      const prevLabel = isEnglish ? 'Previous' : 'Anterior';
      const nextLabel = isEnglish ? 'Next' : 'Siguiente';
      const pageText = isEnglish ? `Page ${currentPage} of ${totalPages}` : `Página ${currentPage} de ${totalPages}`;
      paginationWrapper.innerHTML = `
        <button type="button" id="btn-prev" class="nav-btn" ${currentPage === 1 ? 'disabled' : ''}>
          <svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M15 19l-7-7 7-7"/></svg>
          <span>${prevLabel}</span>
        </button>
        <span id="page-indicator">${pageText}</span>
        <button type="button" id="btn-next" class="nav-btn" ${currentPage === totalPages ? 'disabled' : ''}>
          <span>${nextLabel}</span>
          <svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7"/></svg>
        </button>`;

      const dynPrev = document.getElementById('btn-prev');
      const dynNext = document.getElementById('btn-next');
      if (dynPrev) {
        dynPrev.addEventListener('click', () => {
          if (currentPage > 1) {
            currentPage--;
            applySearchAndFilter();
            if (articlesSection) articlesSection.scrollIntoView({ behavior: 'smooth' });
          }
        });
      }
      if (dynNext) {
        dynNext.addEventListener('click', () => {
          if (currentPage < totalPages) {
            currentPage++;
            applySearchAndFilter();
            if (articlesSection) articlesSection.scrollIntoView({ behavior: 'smooth' });
          }
        });
      }
    }
  }

  if (searchInput) {
    const handleSearch = (e) => {
      searchQuery = e.target.value.toLowerCase().trim();
      currentPage = 1;
      applySearchAndFilter();
    };
    searchInput.addEventListener('input', handleSearch);

    window.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInput.focus();
        searchInput.select();
      } else if (
        e.key === '/' &&
        document.activeElement !== searchInput &&
        !['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)
      ) {
        e.preventDefault();
        searchInput.focus();
        searchInput.select();
      }
    });
  }

  function setCategory(cat, updateUrl = true, shouldScroll = false) {
    currentCategory = cat || 'all';
    currentPage = 1;

    if (filterButtons.length > 0) {
      filterButtons.forEach((btn) => {
        btn.classList.toggle('active', btn.getAttribute('data-filter') === currentCategory);
      });
    }

    if (updateUrl && window.history && window.history.replaceState) {
      const newUrl = currentCategory === 'all'
        ? window.location.pathname
        : `${window.location.pathname}?cat=${currentCategory}`;
      window.history.replaceState({ cat: currentCategory }, '', newUrl);
    }

    applySearchAndFilter();

    if (shouldScroll && articlesSection) {
      articlesSection.scrollIntoView({ behavior: 'smooth' });
    }
  }

  if (filterButtons.length > 0) {
    filterButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const cat = btn.getAttribute('data-filter');
        setCategory(cat, true, false);
      });
    });
  }

  const initialCatParam = new URLSearchParams(window.location.search).get('cat');
  if (initialCatParam && ['sistemas', 'gaming', 'web'].includes(initialCatParam)) {
    setCategory(initialCatParam, false, false);
  }

  // --- 2. Copy Code to Clipboard ---
  const copyButtons = document.querySelectorAll('.copy-btn');
  copyButtons.forEach((button) => {
    button.addEventListener('click', async () => {
      const codeContainer = button.closest('.code-container');
      const preElement = codeContainer ? codeContainer.querySelector('pre') : null;
      if (!preElement) return;

      const codeText = preElement.textContent;
      const copyTextEl = button.querySelector('.copy-text');
      const copyIcon = button.querySelector('.copy-icon');

      const defaultCopy = isEnglish ? 'Copy' : 'Copiar';
      const defaultCopied = isEnglish ? 'Copied' : 'Copiado';
      const copyLabel = button.getAttribute('data-copy-label') || (copyTextEl ? copyTextEl.textContent : defaultCopy);
      const copiedLabel = button.getAttribute('data-copied-label') || defaultCopied;

      try {
        await navigator.clipboard.writeText(codeText);
        button.classList.add('copied');
        if (copyTextEl) copyTextEl.textContent = copiedLabel;
        if (copyIcon) {
          copyIcon.innerHTML = '<polyline points="20 6 9 17 4 12"></polyline>';
          copyIcon.setAttribute('stroke', '#34D399');
          copyIcon.setAttribute('stroke-width', '2');
        }

        setTimeout(() => {
          button.classList.remove('copied');
          if (copyTextEl) copyTextEl.textContent = copyLabel;
          if (copyIcon) {
            copyIcon.innerHTML = '<rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>';
            copyIcon.setAttribute('stroke', 'currentColor');
            copyIcon.setAttribute('stroke-width', '1.75');
          }
        }, 1800);
      } catch (err) {
        console.error('Error al copiar el código: ', err);
        if (copyTextEl) copyTextEl.textContent = 'Error';
        setTimeout(() => {
          if (copyTextEl) copyTextEl.textContent = copyLabel;
        }, 1800);
      }
    });
  });

  // --- 3. Set Active Navigation Page Link ---
  const currentPath = window.location.pathname;
  const navLinks = document.querySelectorAll('header nav a');
  navLinks.forEach((link) => {
    const linkHref = link.getAttribute('href');
    if (!linkHref) return;
    if ((linkHref === '/tools/' || linkHref === '/tools/index.html') && currentPath.startsWith('/tools')) {
      link.classList.add('active');
    } else if (linkHref.startsWith('/categorias/') || linkHref.startsWith('/en/categories/')) {
      if (currentPath === linkHref) {
        link.classList.add('active');
      }
    }
  });

  // --- 4. Theme Toggle Click Event Handler ---
  const themeToggle = document.getElementById('theme-toggle');
  if (themeToggle) {
    themeToggle.addEventListener('click', () => {
      const currentTheme = document.documentElement.getAttribute('data-theme');
      if (currentTheme === 'light') {
        document.documentElement.removeAttribute('data-theme');
        localStorage.setItem('theme', 'dark');
      } else {
        document.documentElement.setAttribute('data-theme', 'light');
        localStorage.setItem('theme', 'light');
      }
    });
  }

  const searchForm = document.querySelector('form.search-container');
  if (searchForm) {
    searchForm.addEventListener('submit', (e) => e.preventDefault());
  }

  // Register WebMCP tools
  initWebMcp(getSearchIndex);
});

// --- WebMCP (Web Model Context Protocol) Tools Registration ---
function initWebMcp(getSearchIndexFn) {
  const modelContext = (typeof document !== 'undefined' && document.modelContext) ||
                       (typeof navigator !== 'undefined' && navigator.modelContext);
  if (!modelContext || typeof modelContext.registerTool !== 'function') {
    return;
  }

  if (window.__webmcp_registered) return;
  window.__webmcp_registered = true;

  const abortController = new AbortController();

  modelContext.registerTool({
    name: 'search_troubleshooting_guides',
    description: 'Search technical solutions, error fixes, command recipes, and articles on SoporteCero by keyword, error code, or category.',
    inputSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Search keywords or error messages (e.g. "docker oomkiller", "vkd3d", "nginx 502")'
        },
        category: {
          type: 'string',
          description: 'Optional category filter: "sistemas", "gaming", or "web"',
          enum: ['sistemas', 'gaming', 'web']
        }
      },
      required: ['query']
    },
    execute: async ({ query, category }) => {
      const q = (query || '').toLowerCase();
      const cat = (category || 'all').toLowerCase();
      const items = typeof getSearchIndexFn === 'function' ? await getSearchIndexFn() : [];
      const results = [];

      for (const item of items) {
        const title = (item.title || '').toLowerCase();
        const tags = (item.tags || []).join(', ').toLowerCase();
        const summary = (item.description || '').toLowerCase();
        if ((cat === 'all' || item.categorySlug === cat) && (title.includes(q) || tags.includes(q) || summary.includes(q))) {
          results.push({
            title: item.title,
            category: item.categorySlug,
            url: item.url.startsWith('http') ? item.url : new URL(item.url.startsWith('/') ? item.url : `/${item.url}`, window.location.origin).href,
            summary: item.description
          });
          if (results.length >= 10) break;
        }
      }

      return { query, category: cat, totalFound: results.length, results };
    }
  }, { signal: abortController.signal }).catch(() => {});

  modelContext.registerTool({
    name: 'list_categories',
    description: 'List technical troubleshooting categories and available topics on SoporteCero.',
    inputSchema: { type: 'object', properties: {} },
    execute: async () => {
      return {
        site: 'SoporteCero',
        url: 'https://soportecero.com',
        categories: [
          {
            id: 'sistemas',
            name: 'Sistemas y Servidores',
            description: 'Linux sysadmin, Docker, Proxmox, Nginx, SSH, Systemd, storage & backups',
            url: 'https://soportecero.com/categorias/sistemas.html'
          },
          {
            id: 'gaming',
            name: 'Gaming Tech',
            description: 'Linux gaming, Proton, Wine, Vulkan, Steam Deck, Gamescope, FPS optimization',
            url: 'https://soportecero.com/categorias/gaming.html'
          },
          {
            id: 'web',
            name: 'Web y Código',
            description: 'TypeScript, Node.js, React, Next.js, Vite, Git, databases, API integration',
            url: 'https://soportecero.com/categorias/web.html'
          }
        ]
      };
    }
  }, { signal: abortController.signal }).catch(() => {});
}
