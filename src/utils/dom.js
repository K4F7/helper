export function $(id) {
  if (typeof document === 'undefined') return null;
  return document.getElementById(id);
}

export function fillSelect(id, values) {
  const el = $(id);
  if (!el) return;
  const first = el.options[0];
  el.innerHTML = '';
  if (first) el.append(first);
  for (const value of values) {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = value;
    el.append(option);
  }
}

export function getCandidateFilters() {
  return {
    campus: $('campus')?.value || '',
    exam: $('exam')?.value || '',
  };
}

export function getSearchQuery() {
  return $('q')?.value.trim() || '';
}
