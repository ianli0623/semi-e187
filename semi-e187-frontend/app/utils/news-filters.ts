import type { BakeryNewsItem } from '../../shared/types/bakery.ts';

export interface NewsFilters {
  dateFrom: string;
  dateTo: string;
  titleKeyword: string;
  contentKeyword: string;
}

export type NewsFilterError = 'invalidDate' | 'invalidRange' | null;

export function getNewsFilters(query: Record<string, unknown>): NewsFilters {
  const text = (key: string) =>
    typeof query[key] === 'string' ? query[key].trim() : '';
  return {
    dateFrom: text('date_from'),
    dateTo: text('date_to'),
    titleKeyword: text('title'),
    contentKeyword: text('content'),
  };
}

function isCalendarDate(value: string): boolean {
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(value) || value.startsWith('0000-'))
    return false;
  const date = new Date(`${value}T00:00:00Z`);
  return (
    !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
  );
}

export function getNewsFilterError(filters: NewsFilters): NewsFilterError {
  if (
    [filters.dateFrom, filters.dateTo].some(
      (value) => value && !isCalendarDate(value),
    )
  )
    return 'invalidDate';
  if (filters.dateFrom && filters.dateTo && filters.dateFrom > filters.dateTo)
    return 'invalidRange';
  return null;
}

export function filterNewsItems(
  items: BakeryNewsItem[],
  filters: NewsFilters,
): BakeryNewsItem[] {
  if (getNewsFilterError(filters)) return [];
  const normalize = (value: string) =>
    value.normalize('NFKC').trim().toLowerCase();
  const title = normalize(filters.titleKeyword);
  const content = normalize(filters.contentKeyword);
  return items.filter((item) => {
    if (filters.dateFrom && (!item.date || item.date < filters.dateFrom))
      return false;
    if (filters.dateTo && (!item.date || item.date > filters.dateTo))
      return false;
    return (
      normalize(item.title).includes(title) &&
      normalize(item.summary || '').includes(content)
    );
  });
}
