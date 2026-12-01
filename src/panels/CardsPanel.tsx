import { useState } from 'react';
import { Box, IconButton } from '@mui/material';
import { useTheme } from '@mui/material/styles';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkBreaks from 'remark-breaks';
import type { CardsPanelConfig, DataSourceConfig } from '../config/types';
import { PanelContainer } from './PanelContainer';
import { useDataSource } from '../dataSources/useDataSource';
import type { DataSourceRecord } from '../dataSources/types';
import { fillTextTemplate, isEmptyValue, type TemplateValues } from './textTemplate';
import { useTemplateNow, useTemplateValues } from '../templateValues/context';
import { contrastTextFor } from '../common/a11y';
import { headingTag, useHeadingLevel } from '../common/headingLevel';
import { useMarkdownHeadings } from './markdownHeadings';

interface CardsPanelProps {
  panel: CardsPanelConfig;
  dataSources: DataSourceConfig[];
}

// One card's fully-resolved content, regardless of whether it came from a manual `cards` entry
// or a `dataSource` row - lets `CardItem` stay agnostic of which mode produced it.
interface ResolvedCard {
  key: string;
  title: string;
  subtitle?: string;
  summary?: string;
  detail?: string;
  icon?: string;
  color?: string;
}

function resolveManualCard(panel: CardsPanelConfig, index: number): ResolvedCard {
  const entry = panel.cards![index];
  return {
    key: `${entry.title}-${index}`,
    title: entry.title,
    subtitle: entry.subtitle,
    summary: entry.summary,
    detail: entry.detail,
    icon: entry.icon ?? panel.defaultIcon,
    color: entry.color ?? panel.defaultColor,
  };
}

function resolveRowCard(panel: CardsPanelConfig, row: DataSourceRecord, index: number, values: TemplateValues, now: Date): ResolvedCard {
  const title = String(row[panel.titleField!] ?? '');
  const style = panel.cardStyles?.[title];
  return {
    key: `${title}-${index}`,
    title,
    subtitle: panel.subtitleTemplate ? fillTextTemplate(panel.subtitleTemplate, row, values, now) : undefined,
    summary: panel.summaryTemplate ? fillTextTemplate(panel.summaryTemplate, row, values, now) : undefined,
    detail: panel.detailTemplate ? fillTextTemplate(panel.detailTemplate, row, values, now) : undefined,
    icon: (panel.iconField ? (row[panel.iconField] as string | undefined) : undefined) ?? style?.icon ?? panel.defaultIcon,
    color: (panel.colorField ? (row[panel.colorField] as string | undefined) : undefined) ?? style?.color ?? panel.defaultColor,
  };
}

// Whether a `dataSource` row should become a card at all - checked BEFORE `resolveRowCard`, so an
// excluded row never even reaches templating. `requireFields` drops a row missing any of the
// listed fields (e.g. a mostly-null placeholder row); `excludeValues` drops a row whose field
// exactly matches one of a known list of values to hide outright.
function rowIsIncluded(panel: CardsPanelConfig, row: DataSourceRecord): boolean {
  if (panel.requireFields?.some((field) => isEmptyValue(row[field]))) return false;
  if (panel.excludeValues) {
    for (const [field, values] of Object.entries(panel.excludeValues)) {
      if (values.some((value) => String(value) === String(row[field]))) return false;
    }
  }
  return true;
}

export function CardsPanel({ panel, dataSources }: CardsPanelProps) {
  // A non-empty `cards` list takes priority - no point fetching a data source that'd just be
  // discarded (same "manual wins" precedent as TextPanel's template-vs-contentUrl).
  const isManual = Boolean(panel.cards?.length);
  const { data, isLoading } = useDataSource(isManual ? undefined : panel.dataSource, dataSources);
  const templateValues = useTemplateValues();
  const now = useTemplateNow();

  if (!isManual && isLoading) {
    return <PanelContainer title={panel.title}>Loading…</PanelContainer>;
  }

  const cards = isManual
    ? panel.cards!.map((_, index) => resolveManualCard(panel, index))
    : (data ?? []).filter((row) => rowIsIncluded(panel, row)).map((row, index) => resolveRowCard(panel, row, index, templateValues, now));

  if (cards.length === 0 && panel.emptyText) {
    return <PanelContainer title={panel.title}>{panel.emptyText}</PanelContainer>;
  }

  const fill = panel.cardHeight === 'fill';

  return (
    <PanelContainer title={panel.title} disablePadding>
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: gridTemplateColumns(panel.columns),
          gap: 2,
          p: 2,
          alignContent: 'start',
          // 'fill': the grid grows to the panel body's height and splits it evenly between rows,
          // but never below a readable minimum - past that, the panel body scrolls instead.
          ...(fill && { flex: '1 0 auto', gridAutoRows: `minmax(${FILL_MIN_CARD_HEIGHT}px, 1fr)`, alignContent: 'stretch' }),
        }}
      >
        {cards.map((card) => (
          <CardItem key={card.key} card={card} panel={panel} />
        ))}
      </Box>
    </PanelContainer>
  );
}

// Grid gap below is `gap: 2` (MUI spacing(2)), i.e. 16px with this app's default (unmodified)
// theme spacing unit.
const GRID_GAP_PX = 16;

function gridTemplateColumns(columns: number | undefined): string {
  if (!columns || columns < 1) return 'repeat(auto-fill, minmax(220px, 1fr))';
  // There's no native CSS way to say "auto-fit, but cap at N columns" - this computes what N
  // equal columns would be (accounting for the row's own gaps) and uses THAT as the auto-fill
  // breakpoint, so it targets exactly `columns` per row on a wide-enough container while still
  // naturally wrapping to fewer (never narrower than 200px per card) on narrower ones.
  return `repeat(auto-fill, minmax(max(200px, calc((100% - ${(columns - 1) * GRID_GAP_PX}px) / ${columns})), 1fr))`;
}

const ICON_MAX_HEIGHT = 200;
// The inline layout's icon sits beside the title text rather than being the header itself, so it's
// kept much smaller by default.
const INLINE_ICON_MAX_HEIGHT = 72;
// Every card's fixed total height unless `cardHeight` overrides it - content past this scrolls (or
// clips, see CardItem) inside the body area instead of growing the card.
const DEFAULT_CARD_HEIGHT = ICON_MAX_HEIGHT * 2.5;
// `cardHeight: 'fill'`: rows never shrink below this - the panel body scrolls instead.
const FILL_MIN_CARD_HEIGHT = 240;
// Shared by the outer card and the header band below, so the band's own corners visibly match
// even though it's a separate element from the card's own rounded border.
const CARD_RADIUS = 12;

function CardItem({ card, panel }: { card: ResolvedCard; panel: CardsPanelConfig }) {
  const theme = useTheme();
  const level = useHeadingLevel();
  // Markdown in the subtitle/summary/detail sits one level below the card's own title.
  const markdownHeadings = useMarkdownHeadings(level + 1);
  const [expanded, setExpanded] = useState(false);
  const color = card.color ?? theme.palette.primary.main;
  const inline = panel.header?.layout === 'inline';
  const iconOnLeft = panel.header?.iconPosition === 'left';
  const headerHeight = panel.header?.height;
  // The back exists to reveal the detail and, in the banner layout, the title the icon replaced -
  // an inline header already shows the title as text, so its icon alone is no reason to flip.
  // Nothing to reveal (or flipping turned off) - just show the static front, no hover/tap
  // affordance at all.
  const canFlip = panel.flip !== false && (Boolean(card.detail) || (!inline && Boolean(card.icon)));
  const cardHeight = panel.cardHeight === 'fill' ? undefined : (panel.cardHeight ?? DEFAULT_CARD_HEIGHT);
  // Without a back, the detail has nowhere else to go - it joins the summary on the front.
  const showFrontBody = Boolean(card.summary) || (!canFlip && Boolean(card.detail));

  const markdown = (text: string) => (
    <ReactMarkdown components={markdownHeadings} remarkPlugins={[remarkGfm, remarkBreaks]}>{text}</ReactMarkdown>
  );
  const subtitle = card.subtitle ? (
    <Box className="markdown-content" sx={{ fontSize: '0.875rem' }}>
      {markdown(card.subtitle)}
    </Box>
  ) : null;
  const icon = card.icon ? (
    <Box
      component="img"
      src={card.icon}
      // Banner: the image stands in for the title, so it carries it (moot while flipping - the
      // front is `inert` then). Inline: the title is right beside it as text, so it's decorative.
      alt={inline ? '' : card.title}
      sx={{
        display: 'block',
        minHeight: 0,
        objectFit: 'contain',
        // A fixed header height makes the band's own content box the limit, so the icon scales
        // down to fit it rather than overflowing.
        maxHeight: headerHeight ? '100%' : inline ? INLINE_ICON_MAX_HEIGHT : ICON_MAX_HEIGHT,
        ...(inline ? { flex: '0 0 auto', maxWidth: '35%' } : { flex: '0 1 auto', maxWidth: '55%' }),
      }}
    />
  ) : null;

  return (
    <Box
      sx={{
        position: 'relative',
        border: '1px solid',
        borderColor: 'divider',
        borderRadius: `${CARD_RADIUS}px`,
        bgcolor: 'background.paper',
        // A single fixed height for EVERY card (not just a per-card minimum) - otherwise a CSS
        // Grid row stretches every card in it to match whichever one has the most content, so
        // different rows end up different heights depending on what happened to land in them.
        // In 'fill' mode the grid's own evenly-sized rows set the height instead.
        height: cardHeight,
        minHeight: 0,
        display: 'flex',
        flexDirection: 'column',
        // The front (below) is laid out as a flex column so the header band keeps its own
        // natural size while the body area fills/scrolls whatever's left; the back is
        // absolutely positioned over the whole thing and never participates in that sizing -
        // `overflow: hidden` here clips its slide-in so hovering/expanding never grows this card.
        overflow: 'hidden',
        // Hover reveals the back for pointer users; keyboard users toggle it with the flip button,
        // and focus landing on anything ON the back (e.g. a link) reveals it too, so a focused
        // element never sits invisibly off-card.
        ...(canFlip && {
          '&:hover .card-back, & .card-back:focus-within': { transform: 'translateY(0)' },
          '&:hover .card-flip-button': { opacity: 1 },
        }),
      }}
    >
      {canFlip && (
        <IconButton
          className="card-flip-button"
          size="small"
          aria-label={expanded ? `Show the front of the ${card.title} card` : `Show more about ${card.title}`}
          aria-expanded={expanded}
          onClick={() => setExpanded((prev) => !prev)}
          sx={{
            position: 'absolute',
            top: 4,
            right: 4,
            zIndex: 2,
            bgcolor: 'background.paper',
            '&:hover': { bgcolor: 'action.hover' },
            // A real pointer device already reveals the back on hover alone, so the button stays
            // hidden there until hovered/focused - but still in the tab order, since a keyboard
            // user on that same device has no hover. Touch devices (no hover) always show it.
            '@media (hover: hover)': { opacity: 0, '&:focus-visible': { opacity: 1 } },
          }}
        >
          {expanded ? <ExpandLessIcon fontSize="small" /> : <ExpandMoreIcon fontSize="small" />}
        </IconButton>
      )}

      {/* Front: a colored header band (always shown, even alongside an image).
          - banner: the author-supplied image IS the card's title/branding, assumed to have a
            transparent background, so it sits smaller/centered within the band rather than
            stretched edge-to-edge (that's also what makes the band's own color visible around
            it). A card with no image shows the title as text instead.
          - inline: title + subtitle as left-aligned text, with the image beside them.
          When the card can flip, the back repeats everything on the front, so the front is made
          `inert` (out of the tab order and the accessibility tree) to avoid reading/tabbing
          through it all twice - the back is what keyboard and screen reader users get. */}
      <Box
        inert={canFlip || undefined}
        sx={{
          flex: '0 0 auto',
          height: headerHeight,
          boxSizing: 'border-box',
          overflow: 'hidden',
          display: 'flex',
          // `safe`: content taller than a fixed `headerHeight` clips at the bottom only, rather
          // than centering and losing the top of the title too.
          alignItems: 'safe center',
          ...(inline
            ? { flexDirection: iconOnLeft ? 'row-reverse' : 'row', gap: 2, p: 2, textAlign: 'left' }
            : { flexDirection: 'column', justifyContent: 'safe center', gap: 1, p: headerHeight ? 2 : 3, textAlign: 'center' }),
          bgcolor: color,
          color: contrastTextFor(theme, color, theme.palette.primary.contrastText),
          borderRadius: `${CARD_RADIUS}px`,
        }}
      >
        {inline ? (
          <>
            <Box sx={{ flex: '1 1 auto', minWidth: 0 }}>
              <Box component={headingTag(level)} sx={{ m: 0, fontSize: '1.25rem', fontWeight: 600, lineHeight: 1.25 }}>
                {card.title}
              </Box>
              {subtitle}
            </Box>
            {icon}
          </>
        ) : (
          <>
            {icon ?? (
              <Box component={headingTag(level)} sx={{ m: 0, fontSize: 'inherit', fontWeight: 'bold' }}>
                {card.title}
              </Box>
            )}
            {subtitle}
          </>
        )}
      </Box>
      {showFrontBody && (
        // While flipping, overflowing text just clips - hovering/tapping the card to read more
        // flips to the back anyway (which shows the full summary, unclipped), making a scrollbar
        // on the front redundant. Without a back, this is the only place the content lives, so
        // it scrolls instead.
        <Box
          inert={canFlip || undefined}
          sx={{
            flex: '1 1 auto',
            minHeight: 0,
            overflowY: canFlip ? 'hidden' : 'auto',
            p: 2.5,
            display: 'flex',
            flexDirection: 'column',
            gap: 2,
          }}
        >
          {card.summary && <Box className="markdown-content">{markdown(card.summary)}</Box>}
          {!canFlip && card.detail && <Box className="markdown-content">{markdown(card.detail)}</Box>}
        </Box>
      )}

      {/* Back: slides up to cover the front - the title (and subtitle) re-appear here as plain
          text (the image itself isn't shown anymore), followed by the summary again and the
          detail content. Its own `overflow-y: auto` scrolls internally, rather than growing the
          card, if it's taller than the card itself. */}
      {canFlip && (
        <Box
          className="card-back"
          sx={{
            position: 'absolute',
            inset: 0,
            overflowY: 'auto',
            bgcolor: 'background.paper',
            transform: expanded ? 'translateY(0)' : 'translateY(100%)',
            transition: 'transform 0.3s ease',
            '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
          }}
        >
          {/* One shared padding block, with a small gap BETWEEN sections instead of each section
              having its own full padding (which doubled up into an overly large gap between them). */}
          <Box sx={{ p: 2.5, display: 'flex', flexDirection: 'column', gap: 2 }}>
            <Box sx={{ textAlign: 'center' }}>
              <Box component={headingTag(level)} sx={{ m: 0, fontSize: 'inherit', fontWeight: 'bold' }}>
                {card.title}
              </Box>
              {subtitle}
            </Box>
            {card.summary && <Box className="markdown-content">{markdown(card.summary)}</Box>}
            {card.detail && <Box className="markdown-content">{markdown(card.detail)}</Box>}
          </Box>
        </Box>
      )}
    </Box>
  );
}