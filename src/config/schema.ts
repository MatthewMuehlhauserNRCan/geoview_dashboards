import { z } from 'zod';

const panelLayoutSchema = z.object({
  col: z.number(),
  row: z.number(),
  colSpan: z.number().optional(),
  rowSpan: z.number().optional(),
});

const panelInteractionsSchema = z.object({
  emits: z.array(z.string()).optional(),
  listensTo: z.array(z.string()).optional(),
});

// Shared fields for every panel type; layout is added separately since only
// grid-level panels need a position (tab-nested panels don't).
const baseFields = {
  id: z.string(),
  title: z.string().optional(),
  dataSource: z.string().optional(),
  query: z.record(z.string(), z.unknown()).optional(),
  interactions: panelInteractionsSchema.optional(),
};

const mapPanelFields = z
  .object({
    ...baseFields,
    type: z.literal('map'),
    config: z.record(z.string(), z.unknown()).optional(),
    // fetches the GeoView map config from a separate file/URL instead of embedding it inline
    configUrl: z.string().optional(),
  })
  .refine((panel) => Boolean(panel.configUrl) || Boolean(panel.config && Object.keys(panel.config).length > 0), {
    message: 'map panel requires either `config` or `configUrl`',
    path: ['config'],
  });

const chartSourceSchema = z.object({
  dataSourceId: z.string(),
  label: z.string().optional(),
  color: z.string().optional(),
});

const chartPanelFields = z.object({
  ...baseFields,
  type: z.literal('chart'),
  chartType: z.enum(['bar', 'line', 'pie', 'scatter', 'histogram']),
  field: z.string().optional(),
  aggregation: z.enum(['count', 'sum', 'avg', 'min', 'max']).optional(),
  valueField: z.string().optional(),
  seriesField: z.string().optional(),
  sources: z.array(chartSourceSchema).optional(),
  colors: z.record(z.string(), z.string()).optional(),
  legendPosition: z.enum(['top', 'right', 'bottom', 'left', 'none']).optional(),
  showSliceLabels: z.boolean().optional(),
  showValueLabels: z.boolean().optional(),
  stacked: z.boolean().optional(),
  horizontal: z.boolean().optional(),
  sort: z.enum(['label', 'value-asc', 'value-desc']).optional(),
  limit: z.number().int().positive().optional(),
  bins: z.number().int().positive().optional(),
  xField: z.string().optional(),
  yField: z.string().optional(),
  xAxisTitle: z.string().optional(),
  yAxisTitle: z.string().optional(),
  filterToMapView: z.boolean().optional(),
});

const statGaugeSchema = z.object({
  min: z.number().optional(),
  max: z.number().optional(),
  label: z.enum(['value', 'percentage', 'both']).optional(),
});

const statPanelFields = z.object({
  ...baseFields,
  type: z.literal('stat'),
  aggregation: z.enum(['count', 'sum', 'avg', 'min', 'max']).optional(),
  field: z.string().optional(),
  display: z.enum(['number', 'gauge']).optional(),
  gauge: statGaugeSchema.optional(),
});

const tableSourceSchema = z.object({
  dataSourceId: z.string(),
  label: z.string().optional(),
});

const tablePanelFields = z.object({
  ...baseFields,
  type: z.literal('table'),
  showZoomToFeature: z.boolean().optional(),
  filterToMapView: z.boolean().optional(),
  sources: z.array(tableSourceSchema).optional(),
});

const legendPanelFields = z.object({
  ...baseFields,
  type: z.literal('legend'),
  mapPanelId: z.string().optional(),
  showLayerHeaders: z.boolean().optional(),
});

const filterFieldSchema = z.object({
  field: z.string(),
  label: z.string().optional(),
});

const filterPanelFields = z.object({
  ...baseFields,
  type: z.literal('filter'),
  fields: z.array(filterFieldSchema),
});

const textPanelFields = z
  .object({
    ...baseFields,
    type: z.literal('text'),
    content: z.string().optional(),
    contentUrl: z.string().optional(),
    template: z.string().optional(),
    repeatTemplate: z.boolean().optional(),
    emptyContent: z.string().optional(),
    format: z.enum(['plain', 'markdown']).optional(),
    footer: z.string().optional(),
  })
  .refine((panel) => Boolean(panel.content) || Boolean(panel.contentUrl) || Boolean(panel.template), {
    message: 'text panel requires `content`, `contentUrl`, or `template`',
    path: ['content'],
  });

const imageItemSchema = z.object({
  src: z.string(),
  alt: z.string().optional(),
  caption: z.string().optional(),
  link: z.string().optional(),
  title: z.string().optional(),
});

const imagePanelFields = z
  .object({
    ...baseFields,
    type: z.literal('image'),
    src: z.string().optional(),
    alt: z.string().optional(),
    link: z.string().optional(),
    images: z.array(imageItemSchema).optional(),
    fit: z.enum(['contain', 'cover', 'fill']).optional(),
    lightbox: z.boolean().optional(),
    autoplay: z.boolean().optional(),
    autoplaySeconds: z.number().positive().optional(),
  })
  .refine((panel) => panel.src !== undefined || panel.images !== undefined, {
    message: 'image panel requires `src` or `images`',
    path: ['src'],
  });

const cardStyleSchema = z.object({
  icon: z.string().optional(),
  color: z.string().optional(),
});

const cardEntrySchema = z.object({
  title: z.string(),
  subtitle: z.string().optional(),
  summary: z.string().optional(),
  detail: z.string().optional(),
  icon: z.string().optional(),
  color: z.string().optional(),
});

const cardHeaderSchema = z.object({
  layout: z.enum(['banner', 'inline']).optional(),
  iconPosition: z.enum(['left', 'right']).optional(),
  height: z.number().positive().optional(),
});

const cardsPanelFields = z
  .object({
    ...baseFields,
    type: z.literal('cards'),
    cards: z.array(cardEntrySchema).optional(),
    columns: z.number().positive().optional(),
    header: cardHeaderSchema.optional(),
    flip: z.boolean().optional(),
    cardHeight: z.union([z.number().positive(), z.literal('fill')]).optional(),
    titleField: z.string().optional(),
    requireFields: z.array(z.string()).optional(),
    excludeValues: z.record(z.string(), z.array(z.union([z.string(), z.number()]))).optional(),
    summaryTemplate: z.string().optional(),
    subtitleTemplate: z.string().optional(),
    detailTemplate: z.string().optional(),
    iconField: z.string().optional(),
    colorField: z.string().optional(),
    cardStyles: z.record(z.string(), cardStyleSchema).optional(),
    defaultIcon: z.string().optional(),
    defaultColor: z.string().optional(),
    emptyText: z.string().optional(),
  })
  .refine((panel) => Boolean(panel.cards?.length) || Boolean(panel.titleField), {
    message: 'cards panel requires either `cards` (a manual list) or `titleField` (with `dataSource`)',
    path: ['titleField'],
  });

const leafPanelSchema = z.discriminatedUnion('type', [
  mapPanelFields,
  chartPanelFields,
  statPanelFields,
  tablePanelFields,
  legendPanelFields,
  filterPanelFields,
  textPanelFields,
  imagePanelFields,
  cardsPanelFields,
]);

const tabItemSchema = z.object({
  id: z.string(),
  label: z.string(),
  panel: leafPanelSchema,
});

const tabPanelFields = z.object({
  ...baseFields,
  type: z.literal('tab'),
  tabs: z.array(tabItemSchema),
});

const stackPanelFields = z.object({
  ...baseFields,
  type: z.literal('stack'),
  direction: z.enum(['row', 'column']).optional(),
  sizes: z.array(z.number()).optional(),
  items: z.array(leafPanelSchema),
});

const panelSchema = z.discriminatedUnion('type', [
  mapPanelFields,
  chartPanelFields,
  statPanelFields,
  tablePanelFields,
  legendPanelFields,
  filterPanelFields,
  textPanelFields,
  imagePanelFields,
  cardsPanelFields,
  tabPanelFields,
  stackPanelFields,
]);

// A panel as placed on the dashboard grid always carries a layout.
const gridPanelSchema = z.intersection(panelSchema, z.object({ layout: panelLayoutSchema }));

const dataSourceRefreshSchema = z.object({
  mode: z.enum(['static', 'interval']),
  seconds: z.number().optional(),
});

const dataSourceAuthSchema = z.object({ type: z.literal('none') });

const restJsonDataSourceSchema = z.object({
  id: z.string(),
  type: z.literal('rest-json'),
  url: z.string(),
  auth: dataSourceAuthSchema.optional(),
  refresh: dataSourceRefreshSchema.optional(),
});

const staticFileDataSourceSchema = z.object({
  id: z.string(),
  type: z.literal('static-file'),
  format: z.enum(['csv', 'json', 'excel']),
  url: z.string(),
});

const mapLayerDataSourceSchema = z.object({
  id: z.string(),
  type: z.literal('map-layer'),
  mapPanelId: z.string(),
  layerId: z.string(),
});

const dataSourceSchema = z.discriminatedUnion('type', [
  restJsonDataSourceSchema,
  staticFileDataSourceSchema,
  mapLayerDataSourceSchema,
]);

const linkingChannelSchema = z.object({
  id: z.string(),
  type: z.literal('filter'),
  description: z.string().optional(),
});

const linkingSchema = z.object({ channels: z.array(linkingChannelSchema) });

const gridSchema = z.object({
  columns: z.number(),
  rows: z.number(),
  columnSizes: z.array(z.number()).optional(),
  rowSizes: z.array(z.number()).optional(),
  template: z.string().optional(),
});

const titleImageSchema = z.object({
  src: z.string(),
  alt: z.string().optional(),
  href: z.string().optional(),
});

const titleMenuFilterTargetSchema = z.object({
  id: z.string(),
  label: z.string().optional(),
  channel: z.string(),
  field: z.string(),
  dataSources: z.array(z.string()).optional(),
});

const titleMenuOptionSchema = z.object({
  id: z.string(),
  label: z.string(),
  values: z.record(z.string(), z.array(z.string())).optional(),
});

const titleOptionsMenuSchema = z.object({
  icon: titleImageSchema.optional(),
  label: z.string().optional(),
  targets: z.array(titleMenuFilterTargetSchema).optional(),
  options: z.array(titleMenuOptionSchema),
});

const titleHamburgerLinkSchema = z.object({
  id: z.string(),
  label: z.string(),
  href: z.string(),
});

const titleHamburgerNoticeSchema = z.object({
  label: z.string(),
  title: z.string(),
  content: z.string(),
});

const titleHamburgerMenuSchema = z.object({
  links: z.array(titleHamburgerLinkSchema).optional(),
  notice: titleHamburgerNoticeSchema.optional(),
});

const titleElementSchema = z.object({
  image: titleImageSchema.optional(),
  title: z.string(),
  subtitle: z.string().optional(),
  backgroundColor: z.string().optional(),
  optionsMenu: titleOptionsMenuSchema.optional(),
  hamburgerMenu: titleHamburgerMenuSchema.optional(),
});

const titlePanelSchema = z.object({
  left: z.string().optional(),
  image: titleImageSchema.optional(),
  right: z.string().optional(),
  leftWidth: z.number().nonnegative().optional(),
  rightWidth: z.number().nonnegative().optional(),
  backgroundColor: z.string().optional(),
});

const pageHeadingSchema = z.object({
  text: z.string(),
  align: z.enum(['left', 'center', 'right']).optional(),
  size: z.enum(['small', 'medium', 'large']).optional(),
  textColor: z.string().optional(),
  backgroundColor: z.string().optional(),
});

const dashboardPageSchema = z.object({
  id: z.string(),
  label: z.string(),
  titlePanel: titlePanelSchema.optional(),
  pageHeading: pageHeadingSchema.optional(),
  grid: gridSchema,
  panels: z.array(gridPanelSchema),
});

const dashboardThemeSchema = z.object({
  primaryColor: z.string().optional(),
  secondaryColor: z.string().optional(),
  backgroundColor: z.string().optional(),
  paperColor: z.string().optional(),
  textColor: z.string().optional(),
});

const templateValueSchema = z
  .object({
    id: z.string().regex(/^[A-Za-z0-9_-]+$/, 'id may only contain letters, digits, `_` and `-`'),
    dataSource: z.string(),
    aggregation: z.enum(['first', 'count', 'sum', 'avg', 'min', 'max']).optional(),
    field: z.string().optional(),
    decimals: z.number().int().min(0).max(20).optional(),
    listensTo: z.array(z.string()).optional(),
  })
  .refine((value) => value.aggregation === 'count' || Boolean(value.field), {
    message: 'template value requires `field` unless aggregation is `count`',
    path: ['field'],
  });

const templateValuesSchema = z
  .array(templateValueSchema)
  .refine((values) => new Set(values.map((value) => value.id)).size === values.length, {
    message: 'template value ids must be unique',
  });

export const dashboardConfigSchema = z.object({
  id: z.string(),
  title: z.string(),
  titleElement: titleElementSchema.optional(),
  headingLevel: z.number().int().min(1).max(6).optional(),
  theme: dashboardThemeSchema.optional(),
  pages: z.array(dashboardPageSchema),
  dataSources: z.array(dataSourceSchema),
  linking: linkingSchema.optional(),
  templateValues: templateValuesSchema.optional(),
});

export function parseDashboardConfig(input: unknown) {
  return dashboardConfigSchema.parse(input);
}
