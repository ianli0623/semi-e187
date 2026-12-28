import type {
  BakeryCard,
  BakeryCardGridBlock,
  BakeryNewsItem,
  BakeryNewsList,
  BakeryMessageSection,
  BakeryStreamBlock,
} from '../../shared/types/bakery.ts';

function normalizeDate(label: string): string {
  const match = label.match(/^(\d{4})[-/]?(\d{2})[-/]?(\d{2})$/);
  if (!match) return '';
  const value = `${match[1]}-${match[2]}-${match[3]}`;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value
    ? value
    : '';
}

export function toMessageList(
  blockId: string,
  cards: BakeryCard[],
  requestedPage: number,
): BakeryNewsList {
  return toNewsPage(toMessageItems(blockId, cards), requestedPage);
}

function toMessageItems(
  blockId: string,
  cards: BakeryCard[],
): BakeryNewsItem[] {
  return cards.map((card, index) => {
    const hasDate = Object.hasOwn(card, 'date');
    const label = hasDate ? card.date?.trim() || '' : card.number?.trim() || '';
    const date = normalizeDate(label);
    return {
      id: `${blockId}-${index}`,
      title: card.title,
      summary: card.summary,
      date,
      date_label: hasDate ? date : label,
      category: card.eyebrow || '',
      link: card.link ?? {
        label: card.title,
        kind: 'disabled',
        href: null,
        new_tab: false,
      },
    };
  });
}

export function toNewsPage(
  items: BakeryNewsItem[],
  requestedPage: number,
  pageSize = 15,
): BakeryNewsList {
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const page = Math.min(
    totalPages,
    Math.max(1, Math.trunc(requestedPage) || 1),
  );
  const start = (page - 1) * pageSize;
  return {
    source: 'local',
    page,
    page_size: pageSize,
    total_pages: totalPages,
    total_count: items.length,
    items: items.slice(start, start + pageSize),
  };
}

function isHomeMessageBlock(
  block: BakeryStreamBlock,
): block is BakeryCardGridBlock {
  // Preserve the older opt-in bilingual source; ordinary home messages use
  // only cards maintained on this home page, with no cross-page API fetch.
  return (
    block.type === 'card_grid' &&
    block.value.display_mode === 'news_list' &&
    block.value.content_source !== 'site_news'
  );
}

export interface HomeMessageSection {
  id: string;
  heading: string;
  introduction: string;
  items: BakeryNewsItem[];
}

export function getHomeNewsPresentation(
  blocks: BakeryStreamBlock[],
  managedSections?: BakeryMessageSection[] | null,
) {
  const first = blocks.findIndex(isHomeMessageBlock);
  const messageBlocks = blocks.filter(isHomeMessageBlock);
  return {
    before: first < 0 ? blocks : blocks.slice(0, first),
    after:
      first < 0
        ? []
        : blocks.slice(first + 1).filter((block) => !isHomeMessageBlock(block)),
    sections:
      managedSections ??
      messageBlocks.map(
        (block): HomeMessageSection => ({
          id: block.id,
          heading: block.value.heading,
          introduction: block.value.introduction,
          items: toMessageItems(block.id, block.value.cards).sort(
            (left, right) => right.date.localeCompare(left.date),
          ),
        }),
      ),
  };
}

export function getHomeMessageSection(
  sections: HomeMessageSection[],
  selector: unknown,
): HomeMessageSection | undefined {
  if (selector === undefined) return sections[0];
  if (typeof selector !== 'string' || !/^[1-9][0-9]{0,8}$/.test(selector))
    return undefined;
  return sections[Number(selector) - 1];
}
