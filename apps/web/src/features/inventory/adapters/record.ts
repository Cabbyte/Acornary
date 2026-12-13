import { reminderDate } from '../../../../../../packages/domain/src/reminders.js';
import { dateParts, expiryLabel } from './dates.js';
import { derivedAvailability } from '../../../../../../packages/contracts/src/semantics.js';
import type {
  AttributeBindingV2,
  CatalogRecordV2,
  DateFact,
  ItemRecordV2,
  Profile,
  RecordState,
  Tone,
} from '../../../../../../packages/contracts/src/read-v2.js';
import type {
  Attribute,
  CatalogRecord,
  ItemRecord,
} from '../../../../../../packages/contracts/src/web.js';
import type {
  AttentionKind,
  CatalogView,
  FactView,
  ItemLocationView,
  ItemView,
  NoteView,
} from '../model/types.js';

export interface ItemAdaptContext {
  catalogName?: string;
  profile?: Profile | null;
  location?: ItemLocationView;
  timezone?: string;
}

type StatusView = { label: string; tone: Tone };

const LIFECYCLE_STATUS: Record<string, StatusView> = {
  ACTIVE: { label: '在库', tone: 'success' },
  CONSUMED: { label: '已用完', tone: 'neutral' },
  DISPOSED: { label: '已丢弃', tone: 'neutral' },
  LOST: { label: '已遗失', tone: 'danger' },
  ARCHIVED: { label: '已归档', tone: 'neutral' },
};

const AVAILABILITY_STATUS: Record<string, StatusView> = {
  AVAILABLE: { label: '可用', tone: 'success' },
  UNAVAILABLE: { label: '暂不可用', tone: 'warning' },
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const textValue = (value: unknown): string | undefined =>
  typeof value === 'string' && value.length > 0 ? value : undefined;

const recordValue = (value: unknown): Record<string, unknown> | null =>
  isRecord(value) ? value : null;

const stringList = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : [];

export function adaptBinding(binding: AttributeBindingV2 | Attribute): AttributeBindingV2 {
  const rawStatus = 'status' in binding ? binding.status : 'KNOWN';
  const status: AttributeBindingV2['status'] =
    rawStatus === 'UNKNOWN' || rawStatus === 'RETIRED' ? rawStatus : 'KNOWN';
  return {
    template_id: binding.template_id,
    template_version: binding.template_version,
    values: isRecord(binding.values) ? binding.values : {},
    status,
  };
}

export function adaptAttributes(
  attributes: readonly (AttributeBindingV2 | Attribute)[] | null | undefined,
): AttributeBindingV2[] {
  if (!Array.isArray(attributes)) return [];
  const adapted: AttributeBindingV2[] = [];
  for (const binding of attributes) {
    if (
      !isRecord(binding) ||
      typeof binding.template_id !== 'string' ||
      typeof binding.template_version !== 'number'
    )
      continue;
    adapted.push(adaptBinding(binding as unknown as AttributeBindingV2 | Attribute));
  }
  return adapted;
}

export function adaptCatalog(record: CatalogRecordV2 | CatalogRecord): CatalogView {
  const v2 = record as Partial<CatalogRecordV2>;
  return {
    id: record.id,
    parentId: record.parent_id,
    kind: record.kind,
    name: record.name,
    revision: record.revision,
    profile: v2.profile ?? null,
    capabilities: Array.isArray(v2.capabilities) ? [...v2.capabilities] : null,
    effectiveCapabilities: Array.isArray(v2.effective_capabilities)
      ? [...v2.effective_capabilities]
      : [],
    oneOff: v2.one_off === true,
    recordState: v2.record_state === 'VOID' ? 'VOID' : 'VALID',
    voidedAt: textValue(v2.voided_at) ?? null,
    redactedPaths: stringList(v2.redacted_paths),
    attributes: adaptAttributes(record.attributes),
  };
}

const bindingValues = (
  attributes: readonly AttributeBindingV2[],
  templateId: string,
): Record<string, unknown> | null => {
  const binding = attributes.find((candidate) => candidate.template_id === templateId);
  return binding ? recordValue(binding.values) : null;
};

const bindingVersion = (attributes: readonly AttributeBindingV2[], templateId: string): number =>
  attributes.find((candidate) => candidate.template_id === templateId)?.template_version ?? 1;

const statusFor = (
  recordState: RecordState,
  attributes: readonly AttributeBindingV2[],
  derived?: unknown,
): StatusView => {
  if (recordState === 'VOID') return { label: '已作废', tone: 'danger' };
  const lifecycle = bindingValues(attributes, 'lifecycle');
  const state = textValue(lifecycle?.state);
  if (state && state !== 'ACTIVE')
    return LIFECYCLE_STATUS[state] ?? { label: state, tone: 'neutral' };
  const availability =
    typeof derived === 'string'
      ? derived
      : derivedAvailability(
          Object.fromEntries(
            attributes.filter((a) => a.status === 'KNOWN').map((a) => [a.template_id, a.values]),
          ),
        );
  if (availability)
    return AVAILABILITY_STATUS[availability] ?? { label: availability, tone: 'neutral' };
  return state === 'ACTIVE' ? LIFECYCLE_STATUS.ACTIVE : { label: '未记录', tone: 'neutral' };
};

const factsFor = (
  attributes: readonly AttributeBindingV2[],
  timezone?: string,
  next?: DateFact | null,
): FactView[] => {
  const facts: FactView[] = [];
  const contents = bindingValues(attributes, 'contents');
  const remaining = recordValue(contents?.remaining);
  const remainingValue = textValue(remaining?.value);
  const remainingUnit = textValue(remaining?.unit);
  if (remainingValue && remainingUnit) {
    const amount =
      remainingUnit === 'percent'
        ? `${remainingValue}%`
        : `${remainingValue} ${remainingUnit === 'count' ? '份' : remainingUnit}`;
    facts.push({
      kind: 'remaining',
      label: '剩余',
      value: textValue(contents?.accuracy) === 'ESTIMATED' ? `约 ${amount}` : amount,
      priority: 1,
      source: {
        templateId: 'contents',
        path: 'remaining',
        version: bindingVersion(attributes, 'contents'),
      },
    });
  }
  const lifecycle = bindingValues(attributes, 'lifecycle');
  const expiry = recordValue(lifecycle?.expiry);
  const expiryDate = textValue(expiry?.date);
  const opening = recordValue(lifecycle?.opening);
  if (opening?.state === 'OPENED' || opening?.state === 'SEALED') {
    facts.push({
      kind: 'opening',
      label: '开封状态',
      value: opening.state === 'OPENED' ? '已开封' : '未开封',
      priority: 2,
      source: {
        templateId: 'lifecycle',
        path: 'opening.state',
        version: bindingVersion(attributes, 'lifecycle'),
      },
    });
  }
  if (expiryDate && dateParts(expiryDate)) {
    const kind = expiry?.date_kind;
    facts.push({
      kind: 'expiry',
      dateKind:
        kind === 'USE_BY' || kind === 'ESTIMATED' || kind === 'BEST_BEFORE' ? kind : 'UNKNOWN',
      label: expiryLabel(kind),
      value: expiryDate,
      priority: 0,
      source: {
        templateId: 'lifecycle',
        path: 'expiry.date',
        version: bindingVersion(attributes, 'lifecycle'),
      },
    });
  }
  // The original date and the opening window may both apply. Keep their bases separate.
  if (timezone && opening?.state === 'OPENED' && opening.opened_at && expiry?.after_opening_days) {
    try {
      const { date } = reminderDate(
        { opening, expiry: { after_opening_days: expiry.after_opening_days } },
        timezone,
      );
      if (date && dateParts(date))
        facts.push({
          kind: 'deadline',
          dateKind: 'OPENING',
          label: '开封后期限',
          value: date,
          priority: 0,
          source: {
            templateId: 'lifecycle',
            path: 'expiry.after_opening_days',
            version: bindingVersion(attributes, 'lifecycle'),
          },
        });
    } catch {
      // An invalid timezone or timestamp must not invent a household calendar day.
    }
  }
  if (
    next?.source === 'DEADLINE' &&
    next.state !== 'COMPLETED' &&
    !next.completed_on &&
    dateParts(next.due_on)
  ) {
    facts.push({
      kind: 'deadline',
      dateKind: 'DEADLINE',
      label: next.label,
      value: next.due_on,
      priority: 0,
    });
  }
  return facts.sort((left, right) => left.priority - right.priority);
};

const subtitleFor = (attributes: readonly AttributeBindingV2[]): string | undefined => {
  const product = bindingValues(attributes, 'product');
  const parts = [textValue(product?.brand), textValue(product?.specification)].filter(
    (part): part is string => part !== undefined,
  );
  return parts.length ? parts.join(' · ') : undefined;
};

const attentionFor = (
  record: { next_date?: DateFact | null },
  attributes: readonly AttributeBindingV2[],
): AttentionKind[] => {
  const attention: AttentionKind[] = [];
  if (record.next_date?.state === 'OVERDUE') attention.push('past');
  if (textValue(bindingValues(attributes, 'custody')?.status) === 'LOANED_OUT')
    attention.push('away');
  return attention;
};

const recordStateOf = (record: { record_state?: unknown }): RecordState =>
  record.record_state === 'VOID' ? 'VOID' : 'VALID';

export function adaptItem(
  record: ItemRecordV2 | ItemRecord,
  notes: readonly NoteView[],
  context: ItemAdaptContext = {},
): ItemView {
  const v2 = record as Partial<ItemRecordV2>;
  const attributes = adaptAttributes(record.attributes);
  const recordState = recordStateOf(record as { record_state?: unknown });
  const timestamps = record as { updated_at?: unknown; created_at?: unknown };
  const catalogName =
    textValue((record as { catalog_name?: unknown }).catalog_name) ?? context.catalogName;
  const name = textValue(record.display_name) ?? catalogName ?? '未命名物品';
  const subtitle = subtitleFor(attributes);
  const location: ItemLocationView = context.location
    ? { id: context.location.id, path: [...context.location.path], label: context.location.label }
    : { id: record.parent_id, path: [], label: '未指定位置' };
  return {
    id: record.id,
    skuId: record.catalog_node_id,
    name,
    ...(subtitle === undefined ? {} : { subtitle }),
    location,
    profile: context.profile ?? null,
    status: statusFor(
      recordState,
      attributes,
      (record as { derived_availability?: unknown }).derived_availability,
    ),
    terminal: ['CONSUMED', 'DISPOSED', 'LOST', 'ARCHIVED'].includes(
      textValue(bindingValues(attributes, 'lifecycle')?.state) ?? '',
    ),
    facts: factsFor(attributes, context.timezone, v2.next_date),
    attention: attentionFor(record as { next_date?: DateFact | null }, attributes),
    revision: record.revision,
    updatedAt: textValue(timestamps.updated_at) ?? textValue(timestamps.created_at) ?? '',
    recordState,
    voidedAt: textValue((record as { voided_at?: unknown }).voided_at) ?? null,
    redactedPaths: stringList((record as { redacted_paths?: unknown }).redacted_paths),
    noteCount: typeof v2.note_count === 'number' ? v2.note_count : notes.length,
    attachmentCount: typeof v2.attachment_count === 'number' ? v2.attachment_count : 0,
  };
}
