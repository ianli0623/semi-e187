(() => {
  const root = document.querySelector('[data-message-preview]');
  if (!root) return;
  const english = root.dataset.language === 'en';
  const rows = [...root.querySelectorAll('[data-preview-row]')];
  const currentIndex = rows.findIndex((row) => row.dataset.current === 'true');
  const views = [...root.querySelectorAll('[data-preview-view]')];
  const more = root.querySelector('[data-preview-more]');
  const footer = root.querySelector('[data-preview-footer]');
  const pagination = root.querySelector('[data-preview-pagination]');
  const pageSize = root.querySelector('[data-preview-page-size]');
  const heading = root.querySelector('#preview-heading');
  let view = root.dataset.initialView;
  let page = view === 'all' ? Math.floor(currentIndex / 20) + 1 : 1;
  let hovered = null;
  let focused = null;
  let expanded = null;
  let dismissed = null;
  let pointerActive = true;

  const visibleSummary = () => {
    const selected =
      expanded || (pointerActive ? hovered || focused : focused || hovered);
    return selected === dismissed ? null : selected;
  };
  const positionSummary = () => {
    const selected = visibleSummary();
    if (!selected) return;
    const tooltip = selected.querySelector('[role="tooltip"]');
    const anchor = selected.getBoundingClientRect();
    const box = tooltip.getBoundingClientRect();
    const width = document.documentElement.clientWidth;
    const height = document.documentElement.clientHeight;
    tooltip.style.left = `${Math.max(8, Math.min(anchor.left, width - box.width - 8))}px`;
    tooltip.style.top = `${anchor.bottom + box.height <= height - 8 ? anchor.bottom : Math.max(8, anchor.top - box.height)}px`;
  };
  const updateSummaries = () => {
    const selected = visibleSummary();
    root.querySelectorAll('[data-summary-heading]').forEach((container) => {
      const tooltip = container.querySelector('[role="tooltip"]');
      if (!tooltip) return;
      const visible = selected === container;
      tooltip.hidden = !visible;
      const trigger = container.querySelector('.news-list__title > *');
      if (visible) trigger.setAttribute('aria-describedby', tooltip.id);
      else trigger.removeAttribute('aria-describedby');
      const toggle = container.querySelector('.news-list__summary-toggle');
      toggle.setAttribute('aria-expanded', String(visible));
      toggle.textContent = english
        ? visible
          ? 'Hide summary'
          : 'Show summary'
        : visible
          ? '收合摘要'
          : '顯示摘要';
    });
    positionSummary();
  };
  const clearSummaries = () => {
    hovered = null;
    focused = null;
    expanded = null;
    dismissed = null;
    updateSummaries();
  };

  const arrow = (previous) => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(svg.namespaceURI, 'path');
    path.setAttribute('d', previous ? 'm14 5-7 7 7 7' : 'm10 5 7 7-7 7');
    svg.append(path);
    return svg;
  };
  const pageLink = (number, label, direction, disabled = false) => {
    const element = document.createElement(disabled ? 'span' : 'a');
    element.setAttribute('aria-label', label);
    if (disabled) {
      element.className = 'news-pagination__disabled';
      element.setAttribute('role', 'link');
      element.setAttribute('aria-disabled', 'true');
    } else {
      element.href = '#preview-heading';
      if (!direction && number === page)
        element.setAttribute('aria-current', 'page');
      element.addEventListener('click', (event) => {
        event.preventDefault();
        page = number;
        render();
        heading.focus({ preventScroll: true });
      });
    }
    if (direction) element.append(arrow(direction === 'previous'));
    else element.textContent = String(number);
    pagination.append(element);
  };
  const ellipsis = () => {
    const element = document.createElement('span');
    element.className = 'news-pagination__ellipsis';
    element.setAttribute('aria-hidden', 'true');
    element.textContent = '…';
    pagination.append(element);
  };
  function render() {
    clearSummaries();
    const home = view === 'home';
    const size = home ? 3 : Number(pageSize.value);
    const totalPages = Math.max(1, Math.ceil(rows.length / size));
    page = Math.min(totalPages, Math.max(1, page));
    const start = home ? 0 : (page - 1) * size;
    rows.forEach((row, index) => {
      row.hidden = index < start || index >= start + size;
    });
    views.forEach((button) =>
      button.setAttribute(
        'aria-pressed',
        String(button.dataset.previewView === view),
      ),
    );
    more.hidden = !home;
    footer.hidden = home;
    pagination.hidden = home;
    root.querySelector('[data-preview-outside-home]').hidden =
      !home || currentIndex < 3;
    root.querySelector('[data-preview-count]').textContent = english
      ? `${rows.length} items, page ${page} of ${totalPages}`
      : `共 ${rows.length} 筆資料，第 ${page}／${totalPages} 頁`;
    pagination.replaceChildren();
    if (home) return;
    pageLink(
      page - 1,
      english ? 'Previous page' : '上一頁',
      'previous',
      page === 1,
    );
    const groupStart = Math.floor((page - 1) / 10) * 10 + 1;
    if (groupStart > 1) ellipsis();
    for (
      let number = groupStart;
      number <= Math.min(totalPages, groupStart + 9);
      number += 1
    ) {
      pageLink(
        number,
        english ? `Go to page ${number}` : `前往第 ${number} 頁`,
      );
    }
    if (groupStart + 9 < totalPages) ellipsis();
    pageLink(
      page + 1,
      english ? 'Next page' : '下一頁',
      'next',
      page === totalPages,
    );
  }
  function changeView(next) {
    view = next;
    page =
      next === 'all'
        ? Math.floor(currentIndex / Number(pageSize.value)) + 1
        : 1;
    render();
  }
  views.forEach((button) =>
    button.addEventListener('click', () =>
      changeView(button.dataset.previewView),
    ),
  );
  more.addEventListener('click', (event) => {
    event.preventDefault();
    changeView('all');
  });
  pageSize.addEventListener('change', () => {
    page = 1;
    render();
  });
  root.querySelectorAll('[data-preview-target]').forEach((link) => {
    link.addEventListener('click', (event) => {
      event.preventDefault();
      const status = root.querySelector('[data-preview-link-status]');
      status.textContent = `${english ? 'Link destination' : '連結目標'}：${link.getAttribute('href')}`;
      status.hidden = false;
    });
  });
  root.querySelectorAll('[data-summary-heading]').forEach((container) => {
    if (!container.querySelector('[role="tooltip"]')) return;
    container.addEventListener('pointerenter', (event) => {
      if (event.pointerType === 'touch') return;
      hovered = container;
      pointerActive = true;
      dismissed = null;
      updateSummaries();
    });
    container.addEventListener('pointerleave', () => {
      hovered = null;
      updateSummaries();
    });
    container.addEventListener('focusin', (event) => {
      if (!event.target.closest('.news-list__title')) return;
      focused = container;
      pointerActive = false;
      dismissed = null;
      updateSummaries();
    });
    container.addEventListener('focusout', (event) => {
      if (container.contains(event.relatedTarget)) return;
      focused = null;
      expanded = null;
      updateSummaries();
    });
    container
      .querySelector('.news-list__summary-toggle')
      .addEventListener('click', () => {
        if (visibleSummary() === container) {
          dismissed = container;
          expanded = null;
        } else {
          expanded = container;
          dismissed = null;
        }
        updateSummaries();
      });
  });
  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && visibleSummary()) {
      clearSummaries();
      event.preventDefault();
    }
  });
  window.addEventListener(
    'pointermove',
    (event) => {
      if (
        event.pointerType === 'touch' ||
        !(event.movementX || event.movementY)
      )
        return;
      if (!pointerActive) {
        pointerActive = true;
        updateSummaries();
      }
    },
    { passive: true },
  );
  window.addEventListener('resize', positionSummary);
  window.addEventListener('scroll', positionSummary, true);
  window.addEventListener('pointerdown', (event) => {
    const selected = visibleSummary();
    if (selected && !selected.contains(event.target)) clearSummaries();
  });
  render();
})();
