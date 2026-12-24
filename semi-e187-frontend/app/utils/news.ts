import type { BakeryNewsItem } from '../../shared/types/bakery.ts';
import { getLinkPresentation } from './stream-field.ts';

type NewsSummaryId = BakeryNewsItem['id'] | null;

export function getVisibleNewsSummary(state: {
  hovered: NewsSummaryId;
  focused: NewsSummaryId;
  expanded: NewsSummaryId;
  dismissed: NewsSummaryId;
  pointerActive: boolean;
}): NewsSummaryId {
  const id =
    state.expanded ??
    (state.pointerActive
      ? (state.hovered ?? state.focused)
      : (state.focused ?? state.hovered));
  return id === state.dismissed ? null : id;
}

export const NEWS_PAGE_SIZE_OPTIONS = [10, 20, 50, 100, 200] as const;

export function getNewsPageSize(value: unknown): number {
  return NEWS_PAGE_SIZE_OPTIONS.find((size) => String(size) === value) ?? 20;
}

export function getNewsPage(value: unknown): number {
  return typeof value === 'string' && /^[1-9][0-9]{0,8}$/.test(value)
    ? Number(value)
    : 1;
}

export function getNewsPagination(
  current: number,
  total: number,
): Array<number | null> {
  if (total < 1) return [];
  const selected = Math.min(total, Math.max(1, Math.trunc(current) || 1));
  const start = Math.floor((selected - 1) / 10) * 10 + 1;
  const end = Math.min(total, start + 9);
  const result: Array<number | null> = [];
  if (start > 1) result.push(null);
  for (let page = start; page <= end; page += 1) result.push(page);
  if (end < total) result.push(null);
  return result;
}

export function toNewsRows(items: BakeryNewsItem[]) {
  return items.map((item) => ({
    ...item,
    category: /^(?:最新消息|latest\s+news)$/i.test(item.category.trim())
      ? ''
      : item.category,
    presentation:
      item.link.kind === 'disabled'
        ? { kind: 'disabled' as const, label: item.title }
        : getLinkPresentation({ ...item.link, label: item.title }),
  }));
}
