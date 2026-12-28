(() => {
  const editor = document.querySelector('[data-message-editor]');
  if (!editor) return;
  const summary = editor.querySelector('[data-summary-counter]');
  const counter = editor.querySelector('[data-summary-length]');
  const kind = editor.querySelector('[name="link_type"]');
  let dirty = false;
  const update = () => {
    if (summary && counter) {
      const length = [...summary.value].length;
      counter.textContent = String(length);
      summary.setCustomValidity(length > 1000 ? '摘要最多 1,000 字。' : '');
    }
    editor.querySelectorAll('[data-link-kind]').forEach((field) => {
      field.hidden = field.dataset.linkKind !== kind.value;
    });
  };
  editor.addEventListener('input', () => {
    dirty = true;
    update();
  });
  editor.addEventListener('change', update);
  editor.addEventListener('submit', (event) => {
    if (event.submitter?.value !== 'preview') dirty = false;
  });
  window.addEventListener('beforeunload', (event) => {
    if (dirty) event.preventDefault();
  });
  update();
})();
