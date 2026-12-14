/* ==========================================================================
   Megan — theme.js
   Vanilla custom elements, no dependencies.
   ========================================================================== */
(() => {
  'use strict';

  const Megan = (window.Megan = window.Megan || {});
  const routes = Megan.routes || {};
  const strings = Megan.strings || {};
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  /* ---------- Helpers ---------- */
  const $ = (selector, scope = document) => scope.querySelector(selector);
  const $$ = (selector, scope = document) => Array.from(scope.querySelectorAll(selector));

  const debounce = (fn, wait = 250) => {
    let timer;
    return (...args) => {
      clearTimeout(timer);
      timer = setTimeout(() => fn(...args), wait);
    };
  };

  const parseHTML = (html) => new DOMParser().parseFromString(html, 'text/html');

  const define = (name, constructor) => {
    if (!customElements.get(name)) customElements.define(name, constructor);
  };

  const fetchJSON = (url, options = {}) =>
    fetch(url, {
      ...options,
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...(options.headers || {}) },
    }).then(async (response) => {
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.status) {
        const error = new Error(data.description || data.message || strings.cartError);
        error.data = data;
        throw error;
      }
      return data;
    });

  /* Focus trap */
  const FOCUSABLE =
    'a[href], area[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]), iframe, object, embed, [contenteditable]';

  const trapFocus = (container) => {
    const handler = (event) => {
      if (event.key !== 'Tab') return;
      const items = $$(FOCUSABLE, container).filter((el) => el.offsetParent !== null || el === document.activeElement);
      if (!items.length) {
        event.preventDefault();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    container.addEventListener('keydown', handler);
    return () => container.removeEventListener('keydown', handler);
  };

  /* Scroll lock (counts nested overlays) */
  let lockCount = 0;
  const lockScroll = () => {
    lockCount += 1;
    if (lockCount === 1) {
      document.documentElement.style.setProperty('--scrollbar-width', `${window.innerWidth - document.documentElement.clientWidth}px`);
      document.body.classList.add('is-locked');
      $$('.voice-fab').forEach((fab) => fab.classList.add('is-hidden'));
    }
  };
  const unlockScroll = () => {
    lockCount = Math.max(0, lockCount - 1);
    if (lockCount === 0) {
      document.body.classList.remove('is-locked');
      $$('.voice-fab').forEach((fab) => fab.classList.remove('is-hidden'));
    }
  };

  /* Toast */
  let toastTimer;
  const toast = (message, type = 'default') => {
    const el = $('[data-toast]');
    if (!el || !message) return;
    el.textContent = message;
    el.dataset.type = type;
    el.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('is-visible'), 3200);
  };
  Megan.toast = toast;

  /* ==========================================================================
     Overlays: drawers and modals share open/close, focus and Esc handling.
     ========================================================================== */
  class OverlayElement extends HTMLElement {
    connectedCallback() {
      this.panel = this.querySelector('.drawer__panel, .modal__dialog') || this;
      this.addEventListener('click', (event) => {
        if (event.target.closest('[data-drawer-close], [data-modal-close]')) {
          event.preventDefault();
          this.close();
        }
      });
      this.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          this.close();
        }
      });
    }

    get isOpen() {
      return this.classList.contains('is-open');
    }

    open(trigger) {
      if (this.isOpen) return;
      this.trigger = trigger || document.activeElement;
      this.classList.add('is-open');
      this.setAttribute('aria-hidden', 'false');
      if (this.trigger && this.trigger.hasAttribute('aria-expanded')) this.trigger.setAttribute('aria-expanded', 'true');
      lockScroll();
      this.releaseFocus = trapFocus(this.panel);
      requestAnimationFrame(() => this.panel.focus({ preventScroll: true }));
      this.dispatchEvent(new CustomEvent('overlay:open', { bubbles: true }));
    }

    close() {
      if (!this.isOpen) return;
      this.classList.remove('is-open');
      this.setAttribute('aria-hidden', 'true');
      if (this.trigger && this.trigger.hasAttribute('aria-expanded')) this.trigger.setAttribute('aria-expanded', 'false');
      unlockScroll();
      if (this.releaseFocus) this.releaseFocus();
      if (this.trigger && document.contains(this.trigger)) this.trigger.focus({ preventScroll: true });
      this.dispatchEvent(new CustomEvent('overlay:close', { bubbles: true }));
    }
  }

  /* Open any drawer by id */
  document.addEventListener('click', (event) => {
    const trigger = event.target.closest('[data-drawer-open]');
    if (!trigger) return;
    const drawer = document.getElementById(trigger.dataset.drawerOpen);
    if (!drawer || typeof drawer.open !== 'function') return;
    event.preventDefault();
    drawer.open(trigger);
  });

  /* ---------- Menu drawer ---------- */
  class MenuDrawer extends OverlayElement {
    connectedCallback() {
      super.connectedCallback();
      this.addEventListener('click', (event) => {
        const toggle = event.target.closest('[data-menu-toggle]');
        if (!toggle) return;
        const list = document.getElementById(toggle.getAttribute('aria-controls'));
        const expanded = toggle.getAttribute('aria-expanded') === 'true';
        toggle.setAttribute('aria-expanded', String(!expanded));
        if (list) list.hidden = expanded;
      });
    }
  }
  define('menu-drawer', MenuDrawer);

  /* ==========================================================================
     Cart
     ========================================================================== */
  const cartSections = () => {
    const sections = ['cart-count'];
    if ($('cart-drawer')) sections.push('cart-drawer');
    const page = $('[data-cart-page]');
    if (page) sections.push(page.dataset.section);
    return sections;
  };

  const renderCartSections = (sections = {}) => {
    if (sections['cart-drawer']) {
      const doc = parseHTML(sections['cart-drawer']);
      const fresh = $('#CartDrawerInner', doc);
      const current = $('#CartDrawerInner');
      if (fresh && current) current.replaceWith(fresh);
    }
    if (sections['cart-count'] !== undefined && sections['cart-count'] !== null) {
      const doc = parseHTML(sections['cart-count']);
      const count = parseInt(doc.body.textContent.trim(), 10) || 0;
      updateCartCount(count);
    }
    const page = $('[data-cart-page]');
    if (page && sections[page.dataset.section]) {
      const doc = parseHTML(sections[page.dataset.section]);
      const fresh = $('[data-cart-page]', doc);
      if (fresh) page.replaceWith(fresh);
    }
  };

  const updateCartCount = (count) => {
    $$('[data-cart-count]').forEach((el) => {
      const previous = el.dataset.count;
      el.textContent = count;
      el.dataset.count = count;
      if (String(previous) !== String(count)) {
        el.classList.remove('is-bumped');
        void el.offsetWidth;
        el.classList.add('is-bumped');
      }
    });
    $$('[data-cart-count-label]').forEach((el) => {
      el.textContent = el.textContent.replace(/\d+/, count);
    });
  };

  const Cart = {
    add(formData) {
      formData.append('sections', cartSections().join(','));
      formData.append('sections_url', window.location.pathname);
      return fetch(`${routes.cartAdd}.js`, {
        method: 'POST',
        headers: { Accept: 'application/javascript', 'X-Requested-With': 'XMLHttpRequest' },
        body: formData,
      }).then(async (response) => {
        const data = await response.json();
        if (!response.ok || data.status) {
          const error = new Error(data.description || data.message || strings.cartError);
          error.data = data;
          throw error;
        }
        return data;
      });
    },
    change(key, quantity) {
      return fetchJSON(`${routes.cartChange}.js`, {
        method: 'POST',
        body: JSON.stringify({ id: key, quantity, sections: cartSections(), sections_url: window.location.pathname }),
      });
    },
    note: debounce((note) => {
      fetchJSON(`${routes.cartUpdate}.js`, { method: 'POST', body: JSON.stringify({ note }) }).catch(() => {});
    }, 400),
  };
  Megan.cart = Cart;

  /* Add to cart forms (product page + cards) */
  document.addEventListener('submit', (event) => {
    const form = event.target.closest('form[data-product-form]');
    if (!form) return;
    event.preventDefault();
    const button = form.querySelector('[type="submit"]');
    if (!button || button.classList.contains('is-loading')) return;

    button.classList.add('is-loading');
    button.setAttribute('aria-disabled', 'true');

    Cart.add(new FormData(form))
      .then((data) => {
        renderCartSections(data.sections);
        const drawer = $('cart-drawer');
        if (Megan.cartType === 'drawer' && drawer) {
          drawer.open(button);
        } else {
          toast(strings.added || 'Added to cart');
        }
        document.dispatchEvent(new CustomEvent('cart:added', { detail: data }));
      })
      .catch((error) => toast(error.message, 'error'))
      .finally(() => {
        button.classList.remove('is-loading');
        button.removeAttribute('aria-disabled');
      });
  });

  /* Quantity changes + removal (drawer and cart page) */
  const changeLine = (key, quantity, item) => {
    if (item) item.classList.add('is-loading');
    return Cart.change(key, quantity)
      .then((data) => renderCartSections(data.sections))
      .catch((error) => {
        toast(error.message, 'error');
        if (item) item.classList.remove('is-loading');
        const input = item && item.querySelector('[data-cart-quantity]');
        if (input) input.value = input.defaultValue;
      });
  };

  document.addEventListener('change', (event) => {
    const input = event.target.closest('[data-cart-quantity]');
    if (!input) return;
    const quantity = Math.max(0, parseInt(input.value, 10) || 0);
    changeLine(input.dataset.key, quantity, input.closest('[data-cart-item]'));
  });

  document.addEventListener('click', (event) => {
    const remove = event.target.closest('[data-cart-remove]');
    if (!remove) return;
    event.preventDefault();
    changeLine(remove.dataset.key, 0, remove.closest('[data-cart-item]'));
  });

  document.addEventListener('input', (event) => {
    const note = event.target.closest('[data-cart-note]');
    if (note) Cart.note(note.value);
  });

  class CartDrawer extends OverlayElement {}
  define('cart-drawer', CartDrawer);
  define('cart-note', class extends HTMLElement {});

  /* ---------- Quantity input ---------- */
  class QuantityInput extends HTMLElement {
    connectedCallback() {
      this.input = this.querySelector('input');
      this.minus = this.querySelector('[name="minus"]');
      this.addEventListener('click', (event) => {
        const button = event.target.closest('button');
        if (!button || !this.input) return;
        const step = parseInt(this.input.step, 10) || 1;
        const min = this.input.min !== '' ? parseInt(this.input.min, 10) : 0;
        const max = this.input.max !== '' ? parseInt(this.input.max, 10) : Infinity;
        const current = parseInt(this.input.value, 10) || 0;
        const next = button.name === 'plus' ? Math.min(max, current + step) : Math.max(min, current - step);
        if (next === current) return;
        this.input.value = next;
        this.input.dispatchEvent(new Event('change', { bubbles: true }));
        this.sync();
      });
      this.input && this.input.addEventListener('input', () => this.sync());
      this.sync();
    }

    sync() {
      if (!this.input || !this.minus) return;
      const min = this.input.min !== '' ? parseInt(this.input.min, 10) : 0;
      // On cart lines the minus button removes the item at 1, so keep it enabled there.
      this.minus.disabled = !this.input.hasAttribute('data-cart-quantity') && (parseInt(this.input.value, 10) || 0) <= min;
    }
  }
  define('quantity-input', QuantityInput);

  /* ==========================================================================
     Header
     ========================================================================== */
  class StickyHeader extends HTMLElement {
    connectedCallback() {
      this.header = this.querySelector('.header');
      this.onScroll = () => {
        const scrolled = window.scrollY > 8;
        if (scrolled !== this.classList.contains('is-scrolled')) this.classList.toggle('is-scrolled', scrolled);
      };
      window.addEventListener('scroll', this.onScroll, { passive: true });
      this.onScroll();

      const toggle = this.querySelector('[data-search-toggle]');
      if (toggle) {
        toggle.addEventListener('click', () => {
          const open = !this.header.classList.contains('is-search-open');
          this.header.classList.toggle('is-search-open', open);
          toggle.setAttribute('aria-expanded', String(open));
          if (open) {
            const input = this.querySelector('.header__search input[type="search"]');
            input && input.focus();
          }
        });
      }

      const height = () => document.documentElement.style.setProperty('--header-offset', `${this.offsetHeight}px`);
      height();
      window.addEventListener('resize', debounce(height, 150));
    }

    disconnectedCallback() {
      window.removeEventListener('scroll', this.onScroll);
    }
  }
  define('sticky-header', StickyHeader);

  /* ---------- Predictive search ---------- */
  class PredictiveSearch extends HTMLElement {
    connectedCallback() {
      this.input = this.querySelector('input[type="search"]');
      this.results = this.querySelector('[data-results]');
      if (!this.input || !this.results || !routes.predictiveSearch) return;
      this.cache = new Map();

      this.input.addEventListener('input', debounce(() => this.search(), 260));
      this.input.addEventListener('focus', () => {
        if (this.input.value.trim() && this.results.innerHTML.trim()) this.show();
      });
      this.addEventListener('keydown', (event) => this.onKeydown(event));
      document.addEventListener('click', (event) => {
        if (!this.contains(event.target)) this.hide();
      });
      this.addEventListener('focusout', (event) => {
        if (event.relatedTarget && !this.contains(event.relatedTarget)) this.hide();
      });
    }

    search() {
      const terms = this.input.value.trim();
      if (!terms) {
        this.hide();
        return;
      }
      if (this.cache.has(terms)) {
        this.render(this.cache.get(terms));
        return;
      }
      if (this.controller) this.controller.abort();
      this.controller = new AbortController();
      const url = `${routes.predictiveSearch}?q=${encodeURIComponent(terms)}&section_id=predictive-search&resources[type]=product,collection,page,article,query&resources[limit]=4&resources[options][unavailable_products]=last`;
      fetch(url, { signal: this.controller.signal })
        .then((response) => response.text())
        .then((html) => {
          const doc = parseHTML(html);
          const section = $('#shopify-section-predictive-search', doc) || doc.body;
          this.cache.set(terms, section.innerHTML);
          this.render(section.innerHTML);
        })
        .catch(() => {});
    }

    render(html) {
      this.results.innerHTML = html;
      this.show();
    }

    show() {
      this.results.hidden = false;
      this.input.setAttribute('aria-expanded', 'true');
    }

    hide() {
      this.results.hidden = true;
      this.input.setAttribute('aria-expanded', 'false');
    }

    onKeydown(event) {
      if (event.key === 'Escape') {
        this.hide();
        this.input.focus();
        return;
      }
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
      const options = $$('a', this.results);
      if (!options.length || this.results.hidden) return;
      event.preventDefault();
      const index = options.indexOf(document.activeElement);
      const next = event.key === 'ArrowDown' ? index + 1 : index - 1;
      if (next < 0) {
        this.input.focus();
      } else {
        options[Math.min(next, options.length - 1)].focus();
      }
    }
  }
  define('predictive-search', PredictiveSearch);

  /* ---------- Language / currency selector ---------- */
  class LocalizationForm extends HTMLElement {
    connectedCallback() {
      this.toggle = this.querySelector('[data-disclosure-toggle]');
      this.list = this.querySelector('.disclosure__list');
      if (!this.toggle || !this.list) return;
      this.toggle.addEventListener('click', () => this.setOpen(this.list.hidden));
      this.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && !this.list.hidden) {
          this.setOpen(false);
          this.toggle.focus();
        }
      });
      document.addEventListener('click', (event) => {
        if (!this.contains(event.target)) this.setOpen(false);
      });
    }

    setOpen(open) {
      this.list.hidden = !open;
      this.toggle.setAttribute('aria-expanded', String(open));
    }
  }
  define('localization-form', LocalizationForm);

  /* ==========================================================================
     Hero slider: infinite loop with peeking neighbours and progress segments.
     ========================================================================== */
  class HeroSlider extends HTMLElement {
    connectedCallback() {
      this.track = this.querySelector('[data-track]');
      this.slides = $$('[data-slide]', this.track);
      this.dots = $$('[data-dot]', this);
      this.count = this.slides.length;
      this.index = 0;
      if (this.count < 2) {
        this.classList.add('is-static');
        return;
      }

      this.clones = 2;
      const head = this.slides.slice(-this.clones).map((slide) => this.clone(slide));
      const tail = this.slides.slice(0, this.clones).map((slide) => this.clone(slide));
      head.reverse().forEach((clone) => this.track.prepend(clone));
      tail.forEach((clone) => this.track.append(clone));
      this.all = $$('.hero__slide', this.track);
      this.position = this.clones;

      this.autoplay = this.dataset.autoplay === 'true' && !reducedMotion.matches;
      if (!this.autoplay) this.classList.add('is-static');

      this.querySelector('[data-prev]')?.addEventListener('click', () => this.go(this.position - 1));
      this.querySelector('[data-next]')?.addEventListener('click', () => this.go(this.position + 1));
      this.dots.forEach((dot) =>
        dot.addEventListener('click', () => this.go(this.clones + Number(dot.dataset.dot)))
      );
      this.track.addEventListener('transitionend', (event) => {
        if (event.target === this.track && event.propertyName === 'transform') this.settle();
      });
      this.addEventListener('animationend', (event) => {
        if (event.animationName === 'hero-progress' && this.autoplay) this.go(this.position + 1);
      });
      this.addEventListener('keydown', (event) => {
        if (event.key === 'ArrowLeft') this.go(this.position - 1);
        if (event.key === 'ArrowRight') this.go(this.position + 1);
      });

      // Pause while hovered, focused or off screen.
      const pause = () => this.classList.add('is-paused');
      const resume = () => {
        if (!this.matches(':hover') && !this.contains(document.activeElement) && this.visible !== false) this.classList.remove('is-paused');
      };
      this.addEventListener('mouseenter', pause);
      this.addEventListener('mouseleave', resume);
      this.addEventListener('focusin', pause);
      this.addEventListener('focusout', () => setTimeout(resume, 0));
      new IntersectionObserver(([entry]) => {
        this.visible = entry.isIntersecting;
        entry.isIntersecting ? resume() : pause();
      }).observe(this);

      this.bindSwipe();
      this.resizeObserver = new ResizeObserver(() => this.layout(false));
      this.resizeObserver.observe(this);
      this.layout(false);
      this.update();

      document.addEventListener('shopify:block:select', (event) => {
        const slide = this.slides.find((item) => item.contains(event.target) || item === event.target);
        if (slide) {
          this.classList.add('is-paused');
          this.go(this.clones + this.slides.indexOf(slide));
        }
      });
      document.addEventListener('shopify:block:deselect', () => this.classList.remove('is-paused'));
    }

    disconnectedCallback() {
      this.resizeObserver && this.resizeObserver.disconnect();
    }

    clone(slide) {
      const copy = slide.cloneNode(true);
      copy.classList.remove('is-active');
      copy.removeAttribute('data-slide');
      copy.removeAttribute('data-shopify-editor-block');
      copy.setAttribute('aria-hidden', 'true');
      copy.setAttribute('inert', '');
      $$('img', copy).forEach((img) => img.setAttribute('loading', 'lazy'));
      return copy;
    }

    get step() {
      const slide = this.all[0];
      const gap = parseFloat(getComputedStyle(this.track).columnGap) || 0;
      return slide.offsetWidth + gap;
    }

    layout(animate = true) {
      const slideWidth = this.all[0].offsetWidth;
      const offset = (this.track.clientWidth - slideWidth) / 2 - this.position * this.step + (this.drag || 0);
      this.track.classList.toggle('is-animating', animate);
      this.track.style.transform = `translate3d(${offset}px, 0, 0)`;
    }

    go(position) {
      if (this.busy) return;
      if (position === this.position) {
        // Restart the progress segment on the same slide.
        this.update(true);
        return;
      }
      this.busy = true;
      this.position = position;
      this.layout(true);
      this.update();
      // Fallback if transitionend never fires (e.g. reduced motion).
      clearTimeout(this.settleTimer);
      this.settleTimer = setTimeout(() => this.settle(), 1100);
    }

    settle() {
      clearTimeout(this.settleTimer);
      this.busy = false;
      let snapped = false;
      if (this.position < this.clones) {
        this.position += this.count;
        snapped = true;
      } else if (this.position >= this.clones + this.count) {
        this.position -= this.count;
        snapped = true;
      }
      if (snapped) {
        this.classList.add('is-snapping');
        this.layout(false);
        this.update();
        requestAnimationFrame(() => requestAnimationFrame(() => this.classList.remove('is-snapping')));
      }
    }

    update(restart = false) {
      const real = (((this.position - this.clones) % this.count) + this.count) % this.count;
      this.index = real;
      this.all.forEach((slide, i) => slide.classList.toggle('is-active', i === this.position));
      this.slides.forEach((slide, i) => slide.setAttribute('aria-hidden', String(i !== real)));
      this.dots.forEach((dot, i) => {
        const active = i === real;
        if (active && (restart || !dot.classList.contains('is-active'))) {
          dot.classList.remove('is-active');
          void dot.offsetWidth;
        }
        dot.classList.toggle('is-active', active);
        dot.classList.toggle('is-done', i < real);
        dot.setAttribute('aria-current', active ? 'true' : 'false');
      });
    }

    bindSwipe() {
      const viewport = this.querySelector('.hero__viewport');
      let startX = 0;
      let startY = 0;
      let tracking = false;
      viewport.addEventListener('pointerdown', (event) => {
        if (event.pointerType === 'mouse' && event.button !== 0) return;
        if (this.busy) return;
        tracking = true;
        startX = event.clientX;
        startY = event.clientY;
        this.drag = 0;
      });
      viewport.addEventListener('pointermove', (event) => {
        if (!tracking) return;
        const dx = event.clientX - startX;
        const dy = event.clientY - startY;
        if (Math.abs(dy) > Math.abs(dx) && Math.abs(this.drag) < 4) return;
        if (Math.abs(dx) > 6) {
          if (!viewport.hasPointerCapture(event.pointerId)) viewport.setPointerCapture(event.pointerId);
          this.drag = dx;
          this.layout(false);
        }
      });
      const end = () => {
        if (!tracking) return;
        tracking = false;
        const dx = this.drag || 0;
        this.drag = 0;
        if (Math.abs(dx) > 60) {
          this.go(this.position + (dx < 0 ? 1 : -1));
        } else {
          this.layout(true);
        }
        if (Math.abs(dx) > 6) {
          // Swallow the click that follows a drag.
          viewport.addEventListener('click', (e) => e.preventDefault(), { capture: true, once: true });
        }
      };
      viewport.addEventListener('pointerup', end);
      viewport.addEventListener('pointercancel', end);
      viewport.addEventListener('dragstart', (event) => event.preventDefault());
    }
  }
  define('hero-slider', HeroSlider);

  /* ==========================================================================
     Generic scroll-snap slider with arrows and optional numbered pager.
     ========================================================================== */
  class MSlider extends HTMLElement {
    connectedCallback() {
      this.track = this.querySelector('[data-slider-track]');
      if (!this.track) return;
      this.prev = this.querySelector('[data-slider-prev]');
      this.next = this.querySelector('[data-slider-next]');
      this.pager = this.querySelector('[data-slider-pager]');

      this.prev && this.prev.addEventListener('click', () => this.scrollByPage(-1));
      this.next && this.next.addEventListener('click', () => this.scrollByPage(1));
      this.track.addEventListener('scroll', debounce(() => this.update(), 60), { passive: true });
      this.resizeObserver = new ResizeObserver(debounce(() => this.build(), 100));
      this.resizeObserver.observe(this.track);
      this.build();

      document.addEventListener('shopify:block:select', (event) => {
        if (!this.track.contains(event.target)) return;
        const item = Array.from(this.track.children).find((child) => child.contains(event.target));
        if (item) this.track.scrollTo({ left: item.offsetLeft - this.track.offsetLeft - this.padStart(), behavior: 'smooth' });
      });
    }

    disconnectedCallback() {
      this.resizeObserver && this.resizeObserver.disconnect();
    }

    padStart() {
      return parseFloat(getComputedStyle(this.track).scrollPaddingLeft) || 0;
    }

    get items() {
      return Array.from(this.track.children).filter((child) => child.offsetParent !== null);
    }

    get pageWidth() {
      const items = this.items;
      if (!items.length) return this.track.clientWidth;
      const gap = parseFloat(getComputedStyle(this.track).columnGap) || 0;
      const itemWidth = items[0].getBoundingClientRect().width + gap;
      const perView = Math.max(1, Math.floor((this.track.clientWidth + gap - this.padStart()) / itemWidth + 0.02));
      return perView * itemWidth;
    }

    get maxScroll() {
      return Math.max(0, this.track.scrollWidth - this.track.clientWidth);
    }

    scrollByPage(direction) {
      const target = Math.min(this.maxScroll, Math.max(0, this.track.scrollLeft + direction * this.pageWidth));
      this.track.scrollTo({ left: target, behavior: reducedMotion.matches ? 'auto' : 'smooth' });
    }

    build() {
      if (this.pager) {
        const pages = this.maxScroll > 2 ? Math.ceil(this.maxScroll / this.pageWidth - 0.05) + 1 : 1;
        if (pages !== this.pages) {
          this.pages = pages;
          this.pager.innerHTML = '';
          this.pager.hidden = pages < 2;
          for (let i = 0; i < pages; i += 1) {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'pager__item';
            button.textContent = i + 1;
            button.setAttribute('aria-label', `${i + 1} / ${pages}`);
            button.addEventListener('click', () => {
              const left = i === pages - 1 ? this.maxScroll : Math.min(this.maxScroll, i * this.pageWidth);
              this.track.scrollTo({ left, behavior: reducedMotion.matches ? 'auto' : 'smooth' });
            });
            this.pager.append(button);
          }
        }
      }
      this.update();
    }

    update() {
      const left = this.track.scrollLeft;
      const max = this.maxScroll;
      this.classList.toggle('is-scrollable', max > 2);
      if (this.prev) this.prev.disabled = left <= 2;
      if (this.next) this.next.disabled = left >= max - 2;
      if (this.pager && this.pages > 1) {
        const current = left >= max - 2 ? this.pages - 1 : Math.round(left / this.pageWidth);
        $$('.pager__item', this.pager).forEach((button, i) => {
          button.classList.toggle('is-active', i === current);
          button.setAttribute('aria-current', i === current ? 'true' : 'false');
        });
      }
    }
  }
  define('m-slider', MSlider);

  /* ==========================================================================
     Product page
     ========================================================================== */
  class MediaGallery extends HTMLElement {
    connectedCallback() {
      this.slides = $$('.product__slide', this);
      this.counter = this.querySelector('[data-gallery-index]');
      this.index = Math.max(0, this.slides.findIndex((slide) => slide.classList.contains('is-active')));
      this.querySelector('[data-gallery-prev]')?.addEventListener('click', () => this.go(this.index - 1));
      this.querySelector('[data-gallery-next]')?.addEventListener('click', () => this.go(this.index + 1));
      this.addEventListener('keydown', (event) => {
        if (event.target.closest('input, textarea, select, video')) return;
        if (event.key === 'ArrowLeft') this.go(this.index - 1);
        if (event.key === 'ArrowRight') this.go(this.index + 1);
      });
      this.bindSwipe();
      this.update();
    }

    go(index) {
      if (this.slides.length < 2) return;
      const next = (index + this.slides.length) % this.slides.length;
      if (next === this.index) return;
      const leaving = this.slides[this.index];
      $$('video', leaving).forEach((video) => video.pause());
      $$('iframe', leaving).forEach((frame) => {
        frame.contentWindow?.postMessage('{"event":"command","func":"pauseVideo","args":""}', '*');
        frame.contentWindow?.postMessage('{"method":"pause"}', '*');
      });
      this.index = next;
      this.update();
    }

    goToMedia(mediaId) {
      const index = this.slides.findIndex((slide) => slide.dataset.mediaId === String(mediaId));
      if (index > -1) this.go(index);
    }

    update() {
      this.slides.forEach((slide, i) => {
        slide.classList.toggle('is-active', i === this.index);
        slide.setAttribute('aria-hidden', String(i !== this.index));
      });
      if (this.counter) this.counter.textContent = this.index + 1;
    }

    bindSwipe() {
      const stage = this.querySelector('.product__stage');
      if (!stage) return;
      let startX = null;
      stage.addEventListener('pointerdown', (event) => {
        if (event.target.closest('button, video, model-viewer, iframe')) return;
        startX = event.clientX;
      });
      stage.addEventListener('pointerup', (event) => {
        if (startX === null) return;
        const dx = event.clientX - startX;
        startX = null;
        if (Math.abs(dx) > 50) this.go(this.index + (dx < 0 ? 1 : -1));
      });
    }
  }
  define('media-gallery', MediaGallery);

  class OptionDropdown extends HTMLElement {
    connectedCallback() {
      this.toggle = this.querySelector('[data-dropdown-toggle]');
      this.list = this.querySelector('[data-dropdown-list]');
      this.label = this.querySelector('[data-selected-label]');
      this.swatch = this.querySelector('[data-selected-swatch]');
      if (!this.toggle || !this.list) return;

      this.toggle.addEventListener('click', () => this.setOpen(this.list.hidden));
      this.list.addEventListener('change', (event) => {
        const input = event.target;
        if (this.label) this.label.textContent = input.value;
        if (this.swatch) {
          const option = this.list.querySelector(`label[for="${CSS.escape(input.id)}"]`);
          if (option) {
            this.swatch.style.setProperty('--swatch', option.dataset.swatch || '');
            this.swatch.style.setProperty('--swatch-image', option.dataset.swatchImage ? `url('${option.dataset.swatchImage}')` : 'none');
          }
        }
      });
      // Close after a pointer selection; keyboard users keep the list open while arrowing.
      this.list.addEventListener('click', (event) => {
        if (event.target.closest('label')) setTimeout(() => this.setOpen(false, true), 120);
      });
      this.addEventListener('keydown', (event) => {
        if (this.list.hidden) return;
        if (event.key === 'Escape' || (event.key === 'Enter' && event.target.matches('input'))) {
          event.preventDefault();
          event.stopPropagation();
          this.setOpen(false, true);
        }
      });
      document.addEventListener('click', (event) => {
        if (!this.contains(event.target)) this.setOpen(false);
      });
    }

    setOpen(open, refocus = false) {
      this.list.hidden = !open;
      this.toggle.setAttribute('aria-expanded', String(open));
      if (open) {
        const checked = this.list.querySelector('input:checked') || this.list.querySelector('input');
        checked && checked.focus({ preventScroll: true });
      } else if (refocus) {
        this.toggle.focus({ preventScroll: true });
      }
    }
  }
  define('option-dropdown', OptionDropdown);

  class VariantPicker extends HTMLElement {
    connectedCallback() {
      const json = this.querySelector('[data-variants]');
      this.variants = json ? JSON.parse(json.textContent) : [];
      this.addEventListener('change', () => this.onChange());
      this.markAvailability();
    }

    get selected() {
      const positions = {};
      $$('input[type="radio"]:checked', this).forEach((input) => {
        positions[input.dataset.optionPosition] = input.value;
      });
      return Object.keys(positions)
        .sort((a, b) => a - b)
        .map((key) => positions[key]);
    }

    onChange() {
      const selected = this.selected;
      const variant = this.variants.find((item) => item.options.every((value, i) => value === selected[i]));
      this.markAvailability();
      this.dispatchEvent(new CustomEvent('variant:change', { bubbles: true, detail: { variant } }));
    }

    markAvailability() {
      const selected = this.selected;
      $$('input[type="radio"]', this).forEach((input) => {
        const position = Number(input.dataset.optionPosition) - 1;
        const available = this.variants.some(
          (variant) =>
            variant.available &&
            variant.options[position] === input.value &&
            variant.options.every((value, i) => i === position || value === selected[i])
        );
        input.classList.toggle('is-unavailable', !available);
      });
    }
  }
  define('variant-picker', VariantPicker);

  class ProductInfo extends HTMLElement {
    connectedCallback() {
      this.addEventListener('variant:change', (event) => this.onVariantChange(event.detail.variant));
    }

    onVariantChange(variant) {
      const addButton = this.querySelector('[data-add-button]');
      const addLabel = this.querySelector('[data-add-label]');
      const idInput = this.querySelector('[data-variant-id]');

      if (!variant) {
        if (addButton) addButton.disabled = true;
        if (addLabel) addLabel.textContent = strings.unavailable;
        return;
      }

      if (idInput) {
        idInput.value = variant.id;
        idInput.dispatchEvent(new Event('change', { bubbles: true }));
      }
      if (addButton) addButton.disabled = !variant.available;
      if (addLabel) addLabel.textContent = variant.available ? strings.addToCart : strings.soldOut;

      const sku = this.querySelector('[data-sku]');
      if (sku) {
        sku.hidden = !variant.sku;
        const value = sku.querySelector('[data-sku-value]');
        if (value) value.textContent = variant.sku || '';
      }

      const stock = this.querySelector('[data-stock-badge]');
      if (stock) {
        stock.hidden = !variant.low_stock;
        if (variant.low_stock) stock.textContent = (strings.onlyLeft || '').replace('[count]', variant.low_stock);
      }

      if (variant.media_id) this.querySelector('media-gallery')?.goToMedia(variant.media_id);

      const url = new URL(window.location.href);
      url.searchParams.set('variant', variant.id);
      window.history.replaceState({}, '', url.toString());

      this.refreshPrice(variant.id);
    }

    refreshPrice(variantId) {
      const price = this.querySelector('[data-product-price]');
      if (!price || !this.dataset.section) return;
      if (this.priceController) this.priceController.abort();
      this.priceController = new AbortController();
      fetch(`${this.dataset.url}?variant=${variantId}&section_id=${this.dataset.section}`, { signal: this.priceController.signal })
        .then((response) => response.text())
        .then((html) => {
          const fresh = $('[data-product-price]', parseHTML(html));
          if (fresh) price.innerHTML = fresh.innerHTML;
        })
        .catch(() => {});
    }
  }
  define('product-info', ProductInfo);

  /* ---------- Product card swatches ---------- */
  document.addEventListener('click', (event) => {
    const swatch = event.target.closest('[data-card-swatch]');
    if (!swatch) return;
    event.preventDefault();
    const card = swatch.closest('[data-product-card]');
    if (!card) return;
    $$('[data-card-swatch]', card).forEach((dot) => {
      dot.classList.toggle('is-active', dot === swatch);
      dot.setAttribute('aria-pressed', String(dot === swatch));
    });
    const variantInput = card.querySelector('[data-card-variant]');
    if (variantInput) variantInput.value = swatch.dataset.variantId;
    const link = card.querySelector('[data-card-link]');
    if (link) {
      const url = new URL(link.href, window.location.origin);
      url.searchParams.set('variant', swatch.dataset.variantId);
      link.href = url.pathname + url.search;
    }
    const image = card.querySelector('.card__image--main');
    if (image && swatch.dataset.image) {
      const src = swatch.dataset.image;
      const loader = new Image();
      loader.onload = () => {
        image.removeAttribute('srcset');
        image.src = src;
      };
      loader.src = src;
    }
  });

  /* ---------- Product recommendations ---------- */
  class ProductRecommendations extends HTMLElement {
    connectedCallback() {
      if (!this.dataset.url) return;
      const observer = new IntersectionObserver(
        ([entry]) => {
          if (!entry.isIntersecting) return;
          observer.disconnect();
          fetch(this.dataset.url)
            .then((response) => response.text())
            .then((html) => {
              const fresh = $('product-recommendations', parseHTML(html));
              if (fresh && fresh.innerHTML.trim()) {
                this.innerHTML = fresh.innerHTML;
                observeReveals(this);
                syncWishlist(this);
              } else {
                this.closest('.shopify-section')?.classList.add('is-empty');
              }
            })
            .catch(() => {});
        },
        { rootMargin: '0px 0px 400px 0px' }
      );
      observer.observe(this);
    }
  }
  define('product-recommendations', ProductRecommendations);

  /* ==========================================================================
     Wishlist (stored in localStorage by product handle)
     ========================================================================== */
  const WISHLIST_KEY = 'megan:wishlist';
  const getWishlist = () => {
    try {
      const list = JSON.parse(localStorage.getItem(WISHLIST_KEY) || '[]');
      return Array.isArray(list) ? list : [];
    } catch (error) {
      return [];
    }
  };
  const setWishlist = (list) => {
    try {
      localStorage.setItem(WISHLIST_KEY, JSON.stringify(list));
    } catch (error) {
      /* storage unavailable */
    }
    syncWishlist();
  };
  const syncWishlist = (scope = document) => {
    const list = getWishlist();
    $$('[data-wishlist-toggle]', scope).forEach((button) => {
      const active = list.includes(button.dataset.wishlistToggle);
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
      button.setAttribute('aria-label', active ? strings.wishlistRemove : strings.wishlistAdd);
    });
    $$('[data-wishlist-dot]').forEach((dot) => {
      dot.hidden = list.length === 0;
    });
  };
  Megan.wishlist = { get: getWishlist, set: setWishlist };

  document.addEventListener('click', (event) => {
    const button = event.target.closest('[data-wishlist-toggle]');
    if (!button) return;
    event.preventDefault();
    const handle = button.dataset.wishlistToggle;
    const list = getWishlist();
    const index = list.indexOf(handle);
    if (index > -1) {
      list.splice(index, 1);
    } else {
      list.unshift(handle);
    }
    setWishlist(list);
    document.dispatchEvent(new CustomEvent('wishlist:change', { detail: { handle, added: index === -1 } }));
  });

  class WishlistPage extends HTMLElement {
    connectedCallback() {
      this.grid = this.querySelector('[data-wishlist-grid]');
      this.empty = this.querySelector('[data-wishlist-empty]');
      this.render();
      document.addEventListener('wishlist:change', (event) => {
        if (!event.detail.added) {
          const card = this.grid.querySelector(`[data-product-handle="${CSS.escape(event.detail.handle)}"]`);
          card && card.closest('.wishlist__item')?.remove();
          this.toggleEmpty();
        }
      });
    }

    toggleEmpty() {
      const hasItems = this.grid.children.length > 0;
      this.grid.hidden = !hasItems;
      this.empty.hidden = hasItems;
    }

    async render() {
      const list = getWishlist();
      if (!list.length) {
        this.toggleEmpty();
        return;
      }
      this.grid.setAttribute('aria-busy', 'true');
      const results = await Promise.all(
        list.map((handle) =>
          fetch(`${routes.root.replace(/\/$/, '')}/products/${encodeURIComponent(handle)}?view=card`)
            .then((response) => (response.ok ? response.text() : null))
            .catch(() => null)
        )
      );
      const missing = [];
      results.forEach((html, i) => {
        const card = html && $('[data-product-card]', parseHTML(html));
        if (!card) {
          missing.push(list[i]);
          return;
        }
        const wrapper = document.createElement('div');
        wrapper.className = 'wishlist__item';
        wrapper.append(document.adoptNode(card));
        this.grid.append(wrapper);
      });
      if (missing.length) setWishlist(getWishlist().filter((handle) => !missing.includes(handle)));
      this.grid.removeAttribute('aria-busy');
      syncWishlist(this);
      this.toggleEmpty();
    }
  }
  define('wishlist-page', WishlistPage);

  /* ==========================================================================
     Collection filters
     ========================================================================== */
  class FilterPanel extends HTMLElement {
    connectedCallback() {
      this.panel = this.querySelector('.filter__panel');
      this.openButton = this.querySelector('[data-filter-open]');
      this.form = this.querySelector('[data-filter-form]');
      this.mobile = window.matchMedia('(max-width: 749px)');
      if (!this.panel || !this.openButton) return;

      this.openButton.addEventListener('click', () => (this.panel.hidden ? this.open() : this.close()));
      this.querySelector('[data-filter-close]')?.addEventListener('click', () => this.close(true));
      this.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && !this.panel.hidden) this.close(true);
      });
      document.addEventListener('click', (event) => {
        if (!this.panel.hidden && !this.contains(event.target)) this.close();
      });
      this.form && this.form.addEventListener('submit', (event) => this.onSubmit(event));
    }

    open() {
      this.panel.hidden = false;
      this.classList.add('is-open');
      this.openButton.setAttribute('aria-expanded', 'true');
      $$('.voice-fab').forEach((fab) => fab.classList.add('is-hidden'));
      if (this.mobile.matches) {
        lockScroll();
        this.locked = true;
      }
      this.release = trapFocus(this.panel);
      requestAnimationFrame(() => this.panel.querySelector('input, select, button')?.focus({ preventScroll: true }));
    }

    close(refocus = false) {
      if (this.panel.hidden) return;
      this.panel.hidden = true;
      this.classList.remove('is-open');
      this.openButton.setAttribute('aria-expanded', 'false');
      if (!document.body.classList.contains('is-locked')) $$('.voice-fab').forEach((fab) => fab.classList.remove('is-hidden'));
      if (this.locked) {
        unlockScroll();
        this.locked = false;
      }
      this.release && this.release();
      if (refocus) this.openButton.focus({ preventScroll: true });
    }

    onSubmit(event) {
      event.preventDefault();
      const data = new FormData(this.form);
      const params = new URLSearchParams();
      const min = this.form.querySelector('[data-min]');
      const max = this.form.querySelector('[data-max]');
      for (const [key, value] of data.entries()) {
        if (value === '') continue;
        if (min && key === min.name && Number(value) <= Number(min.min)) continue;
        if (max && key === max.name && Number(value) >= Number(max.max)) continue;
        params.append(key, value);
      }
      const query = params.toString();
      window.location.href = `${this.form.getAttribute('action')}${query ? `?${query}` : ''}`;
    }
  }
  define('filter-panel', FilterPanel);

  class PriceRange extends HTMLElement {
    connectedCallback() {
      this.min = this.querySelector('[data-min]');
      this.max = this.querySelector('[data-max]');
      this.output = this.closest('.filter__group')?.querySelector('[data-price-output]');
      if (!this.min || !this.max) return;
      this.min.addEventListener('input', () => this.update('min'));
      this.max.addEventListener('input', () => this.update('max'));
      this.update();
    }

    update(changed) {
      let low = Number(this.min.value);
      let high = Number(this.max.value);
      if (low > high) {
        if (changed === 'min') {
          this.min.value = high;
          low = high;
        } else {
          this.max.value = low;
          high = low;
        }
      }
      const range = Number(this.max.max) || 1;
      this.style.setProperty('--from', `${(low / range) * 100}%`);
      this.style.setProperty('--to', `${(high / range) * 100}%`);
      // Keep the thumb that was moved on top so overlapping thumbs stay draggable.
      this.min.style.zIndex = changed === 'min' || low >= range ? 3 : 2;
      this.max.style.zIndex = changed === 'min' || low >= range ? 2 : 3;
      if (this.output) {
        const symbol = this.dataset.symbol || '';
        this.output.textContent = `${symbol}${low} - ${symbol}${high}`;
      }
    }
  }
  define('price-range', PriceRange);

  /* ==========================================================================
     Popups
     ========================================================================== */
  class NewsletterPopup extends OverlayElement {
    connectedCallback() {
      super.connectedCallback();
      this.storageKey = 'megan:newsletter-popup';
      if (this.hasAttribute('data-design-mode')) {
        document.addEventListener('shopify:section:select', (event) => {
          if (event.target.contains(this)) this.open();
        });
        document.addEventListener('shopify:section:deselect', (event) => {
          if (event.target.contains(this)) this.close();
        });
        return;
      }
      if (this.querySelector('[data-popup-success]') || this.querySelector('.form-message--error')) {
        this.remember();
        this.open();
        return;
      }
      if (this.seenRecently()) return;
      const delay = Math.max(0, Number(this.dataset.delay) || 0) * 1000;
      this.timer = setTimeout(() => {
        if (document.body.classList.contains('is-locked')) {
          // Wait until the visitor closes whatever is open.
          const retry = () => {
            if (!document.body.classList.contains('is-locked')) {
              document.removeEventListener('overlay:close', retry);
              setTimeout(() => this.open(), 600);
            }
          };
          document.addEventListener('overlay:close', retry);
          return;
        }
        this.open();
      }, delay);
      this.addEventListener('overlay:close', () => this.remember());
    }

    seenRecently() {
      try {
        const last = Number(localStorage.getItem(this.storageKey));
        const days = Number(this.dataset.frequency) || 0;
        return last && Date.now() - last < days * 86400000;
      } catch (error) {
        return false;
      }
    }

    remember() {
      try {
        localStorage.setItem(this.storageKey, String(Date.now()));
      } catch (error) {
        /* storage unavailable */
      }
    }

    disconnectedCallback() {
      clearTimeout(this.timer);
    }
  }
  define('newsletter-popup', NewsletterPopup);

  class NotifyModal extends OverlayElement {
    connectedCallback() {
      super.connectedCallback();
      if (this.querySelector('[data-notify-success]') || this.querySelector('.form-message--error')) {
        requestAnimationFrame(() => this.open());
      }
    }

    openFor(button) {
      const title = button.dataset.productTitle || '';
      const label = this.querySelector('[data-notify-product]');
      if (label) label.textContent = title;
      const tags = this.querySelector('[data-notify-tags]');
      if (tags) tags.value = `notify-me, notify-${button.dataset.productHandle || ''}`;
      this.open(button);
    }
  }
  define('notify-modal', NotifyModal);

  document.addEventListener('click', (event) => {
    const button = event.target.closest('[data-notify-open]');
    if (!button) return;
    const section = button.closest('.shopify-section') || document;
    const modal = section.querySelector('notify-modal') || $('notify-modal');
    if (modal) {
      event.preventDefault();
      modal.openFor(button);
    }
  });

  /* ==========================================================================
     Voice search (Web Speech API)
     ========================================================================== */
  class VoiceSearch extends HTMLElement {
    connectedCallback() {
      const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
      this.fab = this.querySelector('[data-voice-open]');
      this.panel = this.querySelector('[data-voice-panel]');
      this.heading = this.querySelector('[data-voice-title]');
      if (!Recognition || !this.fab || !this.panel) return;

      this.fab.hidden = false;
      this.recognition = new Recognition();
      this.recognition.lang = this.dataset.lang || document.documentElement.lang || 'en';
      this.recognition.interimResults = true;
      this.recognition.maxAlternatives = 1;

      this.recognition.addEventListener('result', (event) => {
        const transcript = Array.from(event.results)
          .map((result) => result[0].transcript)
          .join('');
        this.heading.textContent = transcript;
        if (event.results[event.results.length - 1].isFinal && transcript.trim()) {
          this.submitted = true;
          this.panel.classList.remove('is-listening');
          window.location.href = `${this.dataset.searchUrl}?q=${encodeURIComponent(transcript.trim())}&options%5Bprefix%5D=last`;
        }
      });
      this.recognition.addEventListener('error', (event) => {
        this.panel.classList.remove('is-listening');
        this.heading.textContent = event.error === 'not-allowed' ? strings.voiceUnsupported : strings.voicePrompt;
      });
      this.recognition.addEventListener('end', () => {
        this.panel.classList.remove('is-listening');
        this.listening = false;
      });

      this.fab.addEventListener('click', () => this.open());
      this.panel.addEventListener('click', (event) => {
        if (event.target.closest('[data-voice-close]')) this.close();
        else if (event.target.closest('.voice__bars') && !this.listening) this.listen();
      });
      this.panel.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') this.close();
      });
    }

    open() {
      this.panel.classList.add('is-open');
      lockScroll();
      this.release = trapFocus(this.panel);
      this.panel.querySelector('[data-voice-close]')?.focus({ preventScroll: true });
      this.listen();
    }

    listen() {
      this.submitted = false;
      this.heading.textContent = strings.voiceListening || strings.voicePrompt;
      try {
        this.recognition.start();
        this.listening = true;
        this.panel.classList.add('is-listening');
      } catch (error) {
        /* already started */
      }
    }

    close() {
      if (!this.panel.classList.contains('is-open')) return;
      try {
        this.recognition.abort();
      } catch (error) {
        /* not running */
      }
      this.panel.classList.remove('is-open', 'is-listening');
      unlockScroll();
      this.release && this.release();
      this.fab.focus({ preventScroll: true });
    }
  }
  define('voice-search', VoiceSearch);

  /* ==========================================================================
     Gallery: category filter and grid/list view
     ========================================================================== */
  class GalleryGrid extends HTMLElement {
    connectedCallback() {
      this.grid = this.querySelector('[data-gallery-grid]');
      this.items = $$('.gallery__item', this.grid);

      $$('[data-filter]', this).forEach((button) =>
        button.addEventListener('click', () => this.filter(button))
      );
      $$('[data-view-btn]', this).forEach((button) =>
        button.addEventListener('click', () => {
          this.dataset.view = button.dataset.viewBtn;
          $$('[data-view-btn]', this).forEach((other) => {
            const active = other === button;
            other.classList.toggle('is-active', active);
            other.setAttribute('aria-pressed', String(active));
          });
          this.replay();
        })
      );
    }

    filter(button) {
      const value = button.dataset.filter;
      $$('[data-filter]', this).forEach((other) => {
        const active = other === button;
        other.classList.toggle('is-active', active);
        other.setAttribute('aria-pressed', String(active));
      });
      this.grid.classList.toggle('is-filtered', value !== 'all');
      this.items.forEach((item) => item.classList.toggle('is-hidden', value !== 'all' && item.dataset.category !== value));
      this.replay();
    }

    replay() {
      // Restart the entrance animation for the visible items.
      this.items.forEach((item, i) => {
        item.style.animation = 'none';
        void item.offsetWidth;
        item.style.animation = '';
        item.style.animationDelay = `${Math.min(i, 8) * 0.04}s`;
      });
    }
  }
  define('gallery-grid', GalleryGrid);

  /* ==========================================================================
     Customer accounts
     ========================================================================== */
  document.addEventListener('click', (event) => {
    const toggle = event.target.closest('[data-address-toggle]');
    if (!toggle) return;
    const target = document.getElementById(toggle.dataset.addressToggle);
    if (!target) return;
    target.hidden = !target.hidden;
    $$(`[data-address-toggle="${toggle.dataset.addressToggle}"][aria-expanded]`).forEach((button) =>
      button.setAttribute('aria-expanded', String(!target.hidden))
    );
    if (!target.hidden) target.querySelector('input, select')?.focus();
  });

  document.addEventListener('submit', (event) => {
    const form = event.target.closest('form[data-confirm]');
    if (form && !window.confirm(form.dataset.confirm)) event.preventDefault();
  });

  const initCountrySelects = (scope = document) => {
    $$('[data-country-select]', scope).forEach((country) => {
      const province = document.getElementById(country.dataset.provinceTarget);
      const wrapper = province && province.closest('[data-province-wrapper]');
      if (country.dataset.default) {
        const option = Array.from(country.options).find((opt) => opt.value === country.dataset.default);
        if (option) country.value = option.value;
      }
      const update = (initial) => {
        if (!province) return;
        const option = country.options[country.selectedIndex];
        let provinces = [];
        try {
          provinces = JSON.parse((option && option.dataset.provinces) || '[]');
        } catch (error) {
          provinces = [];
        }
        province.innerHTML = '';
        provinces.forEach(([value, label]) => province.add(new Option(label, value)));
        if (wrapper) wrapper.hidden = provinces.length === 0;
        if (initial && province.dataset.default) province.value = province.dataset.default;
      };
      country.addEventListener('change', () => update(false));
      update(true);
    });
  };

  /* Login page: show the recover form after it was submitted. */
  const initAuth = () => {
    const auth = $('.auth');
    if (!auth) return;
    if ($('.auth__recover .form-message', auth)) auth.classList.add('is-recover');
    auth.addEventListener('click', (event) => {
      const link = event.target.closest('a[href="#recover"], a[href="#login"]');
      if (!link) return;
      event.preventDefault();
      const recover = link.getAttribute('href') === '#recover';
      auth.classList.toggle('is-recover', recover);
      history.replaceState(null, '', recover ? '#recover' : window.location.pathname + window.location.search);
      (recover ? $('#RecoverEmail') : $('#CustomerEmail'))?.focus();
    });
  };

  /* ==========================================================================
     Reveal on scroll + misc
     ========================================================================== */
  let revealObserver;
  const observeReveals = (scope = document) => {
    const items = $$('.reveal:not(.is-visible)', scope);
    if (!items.length) return;
    if (!document.body.classList.contains('has-motion') || reducedMotion.matches || !('IntersectionObserver' in window)) {
      items.forEach((item) => item.classList.add('is-visible'));
      return;
    }
    revealObserver =
      revealObserver ||
      new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (!entry.isIntersecting) return;
            entry.target.classList.add('is-visible');
            revealObserver.unobserve(entry.target);
          });
        },
        { rootMargin: '0px 0px -8% 0px', threshold: 0.08 }
      );
    items.forEach((item) => revealObserver.observe(item));
  };

  document.addEventListener('click', (event) => {
    const trigger = event.target.closest('[data-scroll-next]');
    if (!trigger) return;
    event.preventDefault();
    const section = trigger.closest('.shopify-section');
    const next = section && section.nextElementSibling;
    if (!next) return;
    const offset = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--header-offset')) || 0;
    window.scrollTo({ top: next.getBoundingClientRect().top + window.scrollY - offset, behavior: reducedMotion.matches ? 'auto' : 'smooth' });
  });

  const init = (scope = document) => {
    observeReveals(scope);
    syncWishlist(scope);
    initCountrySelects(scope);
  };

  const start = () => {
    init();
    initAuth();
  };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start, { once: true });
  } else {
    start();
  }

  /* Theme editor */
  document.addEventListener('shopify:section:load', (event) => init(event.target));
  document.addEventListener('shopify:section:unload', () => {
    // Make sure a removed overlay never leaves the page locked.
    if (!$('.drawer.is-open, .modal.is-open, .voice.is-open')) {
      lockCount = 0;
      document.body.classList.remove('is-locked');
    }
  });
})();
