import { itemCodes } from '../features/items/selectors/items';
import { CatalogReview } from './catalog-review';
import { Card, Descriptions, Dropdown } from 'antd';
import { Icon } from './icons/Icon';
import { ItemCode } from './ItemCode';
import { useLocation, useNavigate } from '@tanstack/react-router';
import { CalendarInput } from './inputs';
import { Form, Input, Select, TreeSelect, App } from 'antd';
import { useQueryClient } from '@tanstack/react-query';
import { Sheet, Field, Button } from './primitives';
import { AttributeEditor } from '../features/writes/AttributeEditor';
import { ConsumeSheet } from '../features/writes/ConsumeSheet';
import { MoveSheet } from '../features/writes/MoveSheet';
import { EditSheet } from '../features/writes/EditSheet';
import { NoteSheet } from '../features/writes/NoteSheet';
import { IntakeSheet } from '../features/writes/IntakeSheet';
import { supportsCapability } from '../features/writes/selectors';
import { useFeature } from '../features/api/connection';
import { parseWriteCommand } from '../features/writes/note-command';
import { toNoteView } from '../features/inventory/adapters/notes';
import type { NoteV2 } from '../../../../packages/contracts/src/read-v2';
import { WriteButton } from '../features/writes/WriteButton';
import writeStyles from '../features/writes/WriteSheet.module.css';
import { draftSchema } from '../lib/draft';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Decimal } from 'decimal.js';
import { subtract } from '../../../../packages/domain/src/index';
import {
  templateFor,
  type Operation,
  type TemplateId,
} from '../../../../packages/contracts/src/index';
import {
  ancestors,
  attr,
  isContainer,
  isTerminal,
  itemName,
  type WriteResult,
} from '../../../../packages/contracts/src/web';
import { useInventory } from '../lib/inventory';
import { useSession } from '../lib/session';
import { ApiError, write, read } from '../lib/api';
import { persist, stored } from '../lib/storage';
import { label, remaining } from '../lib/presentation';
import {
  changes,
  correctionFields,
  definitions,
  fieldValues,
  nested,
  templateLabels,
  type Values,
} from './fields';
import { Notice } from './components';
import { consumptionError, fullPath, specification } from '../lib/browse';
import { moveValidation } from '../lib/workbench';
import {
  intakeDateLabel,
  intakeProduct,
  reachesZero,
  validIntakeCount,
  needsIntakeReview,
} from '../features/writes/intake-entry';
import { repairIntakeLocation } from '../features/writes/intake-draft';
import { writeRecovery } from '../features/writes/write-recovery';
export interface Action {
  kind: string;
  target?: string;
  template?: TemplateId;
  note?: string;
  parent?: string;
  ids?: string;
  from?: string;
}
interface Attempt {
  operation: Operation;
  payload: Record<string, unknown>;
}
interface Draft {
  values: Values;
  original: Values;
  revisions: Record<string, number>;
  attempt?: Attempt;
  result?: WriteResult;
  proposalId?: string;
  intakeException?: boolean;
  idempotencyKey?: string;
}
const titles: Record<string, string> = {
  edit: '编辑物品',
  intake: '入库',
  consume: '记录消耗',
  finish: '整件用完',
  open: '记录开封',
  move: '移动位置',
  rename: '修改名称',
  attributes: '编辑资料',
  correct: '纠正记录',
  note: '笔记',
  place: '新建位置',
  catalog: '创建目录',
};
export function ActionSheet({
  action,
  onClose,
  onSaved,
}: {
  action: Action;
  onClose: () => void;
  onSaved: (result: WriteResult) => void;
  onCreateProduct: () => void;
}) {
  const { data, refresh, stale } = useInventory();
  const client = useQueryClient();
  const profileEnabled = useFeature('profile_capabilities');
  const { modal, message } = App.useApp();
  const location = useLocation();
  const navigate = useNavigate();
  const { session, online } = useSession();
  const productOptions = useMemo(
    () =>
      data.catalog
        .filter(
          (c) =>
            c.kind === 'SKU' &&
            c.id !== data.container_catalog_id &&
            c.record_state !== 'VOID' &&
            !c.one_off,
        )
        .map((c) => {
          const product = attr(c, 'product');
          const details = [product?.brand, specification(c), ...(product?.barcodes ?? [])]
            .filter(Boolean)
            .join(' · ');
          return {
            value: c.id,
            label: c.name,
            details,
            searchText: `${c.name} ${details}`.normalize('NFKC').toLocaleLowerCase(),
          };
        }),
    [data.catalog, data.container_catalog_id],
  );
  const item = data.items.find((i) => i.id === action.target),
    catalog = data.catalog.find((c) => c.id === action.target);
  const target = item ?? catalog;
  const createCategory = action.kind === 'catalog' && action.from === 'group';
  const actionTitle = createCategory
    ? '新增分类'
    : action.kind === 'rename' && catalog?.kind === 'SKU'
      ? '编辑商品定义'
      : (titles[action.kind] ?? '编辑');
  const moveIds = action.ids?.split(',').filter(Boolean) ?? (item ? [item.id] : []);
  const codes = useMemo(() => itemCodes(data.items), [data.items]);
  const movingItems = data.items.filter((i) => moveIds.includes(i.id));
  const moving = action.kind === 'move' && movingItems.length > 0;
  const template = action.template ?? 'lifecycle';
  const templateVersion =
    target?.attributes.find((a) => a.template_id === template)?.template_version ??
    (template === 'lifecycle' ? 2 : 1);
  const fields = ['attributes', 'correct'].includes(action.kind)
    ? [
        ...(action.kind === 'correct' && template === 'lifecycle' ? correctionFields : []),
        ...(definitions[template] ?? []).filter((f) =>
          (templateFor(template, templateVersion).paths as readonly string[]).includes(f.path),
        ),
        ...(action.kind === 'correct' && template === 'lifecycle'
          ? (definitions.contents ?? []).map((f) => ({ ...f, path: `content.${f.path}` }))
          : []),
      ]
    : [];
  const sourceValues = () =>
    target
      ? action.kind === 'correct' && template === 'lifecycle'
        ? { ...attr(target, 'lifecycle'), content: attr(target, 'contents') }
        : attr(target, template)
      : {};
  const draftKey = `${session.cache_key}:draft:${action.kind}:${action.target ?? ''}:${template}:${action.note ?? ''}:${action.ids ?? ''}:${action.parent ?? ''}${createCategory ? ':group' : ''}`;
  const [draft, setDraft] = useState<Draft>();
  const [restoreFailed, setRestoreFailed] = useState(false);
  const [readVersion, setReadVersion] = useState(0);
  const [error, setError] = useState('');
  const [requestId, setRequestId] = useState<string>();
  const [errorDetails, setErrorDetails] = useState<any>();
  const [storageError, setStorageError] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [review, setReview] = useState<{ attempt: Attempt; exception: boolean }>();
  const reviewRef = useRef<HTMLElement>(null);
  const awaitingReview =
    !!draft?.proposalId && !draft.result && !draft.attempt?.payload.approval_id;
  useEffect(() => {
    if (!awaitingReview && (!review || action.kind !== 'intake')) return;
    const frame = requestAnimationFrame(() => {
      reviewRef.current?.focus({ preventScroll: true });
      reviewRef.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
    });
    return () => cancelAnimationFrame(frame);
  }, [review, action.kind, awaitingReview]);
  const [conflict, setConflict] = useState(false);
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (action.target && !target)
      void refresh().catch(() => setError('目标记录读取失败，请恢复连接后重试。'));
  }, [action.target, target?.id]);
  useEffect(() => {
    // A cached snapshot can precede a newly created/deep-linked target. Never
    // persist an empty revision baseline while that authoritative read is pending.
    if (action.target && !target) return;
    let cancelled = false;
    const original = target ? fieldValues(sourceValues(), fields) : {};
    const values: Values = {
      name: item?.display_name ?? catalog?.name ?? '',
      acquired_on: item ? (attr(item, 'lifecycle')?.acquisition?.acquired_on ?? '') : '',
      sku: catalog?.kind === 'SKU' ? catalog.id : '',
      parent:
        (action.kind === 'intake' ? item?.parent_id : target?.parent_id) ??
        (action.ids
          ? data.items.find((i) => i.id === action.ids?.split(',')[0])?.parent_id
          : undefined) ??
        action.parent ??
        '',
      count: '1',
      ...(action.kind === 'intake'
        ? {
            newProduct: productOptions.length ? 'false' : 'true',
            newCategory: data.catalog.some(
              (node) => node.kind === 'GROUP' && node.record_state !== 'VOID',
            )
              ? 'false'
              : 'true',
          }
        : {}),
      opening: '',
      expiry: '',
      expiry_kind: '',
      quantity: '',
      unit: 'mL',
      accuracy: '',
      kind: createCategory ? 'GROUP' : 'SKU',
      profile: catalog?.profile ?? '',
      title: '',
      body: '',
      reason: '',
      destinationChosen: 'false',
      amount: '',
      opened_at: '',
      ...original,
    };
    const selected = action.ids?.split(',').filter(Boolean) ?? [];
    const revisions = Object.fromEntries(
      data.items.filter((i) => selected.includes(i.id)).map((i) => [i.id, i.revision]),
    );
    if (target) revisions[target.id] = target.revision;
    // A failed read must never turn into a fresh draft that overwrites the last request.
    void stored<Draft>(draftKey)
      .then(async (saved) => {
        if (cancelled) return;
        if (saved !== undefined && !draftSchema.safeParse(saved).success) {
          setError('保存的草稿无法安全恢复。请保留此记录并在松仓网站核对操作结果。');
          return;
        }
        if (!saved && (action.kind === 'note' || action.kind === 'edit') && action.note) {
          try {
            const note = toNoteView(await read<NoteV2>('get_note', { note_id: action.note }));
            if (note.itemId !== action.target || note.body === undefined)
              throw new Error('无法读取完整笔记，未开始编辑。');
            values.title = note.title ?? '';
            values.body = note.body;
          } catch (err) {
            if (!cancelled) setError(err instanceof Error ? err.message : '笔记读取失败');
            return;
          }
        }
        if (!cancelled) {
          if (saved && action.kind === 'intake' && !saved.attempt && !saved.result) {
            // Older empty-household drafts had no usable picker. Keep every entered field.
            if (!productOptions.length && !saved.values.sku) saved.values.newProduct = 'true';
            if (
              !saved.values.productParent &&
              !data.catalog.some((node) => node.kind === 'GROUP' && node.record_state !== 'VOID')
            )
              saved.values.newCategory = 'true';
          }
          savedDraft.current = saved;
          setDraft(
            (saved && action.kind === 'intake' && catalog
              ? repairIntakeLocation(saved, catalog.parent_id)
              : saved) ?? {
              values,
              original: { ...values },
              revisions,
              idempotencyKey: crypto.randomUUID(),
            },
          );
        }
      })
      .catch(() => {
        if (!cancelled) setRestoreFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [draftKey, target?.id, readVersion]);
  const savedDraft = useRef<Draft | undefined>(undefined);
  const pendingSave = useRef<Promise<void>>(Promise.resolve());
  function saveDraft(value: Draft | undefined) {
    // Serialize autosaves, dispatch checkpoints and deletion, even on slow local storage.
    const save = pendingSave.current.catch(() => {}).then(() => persist(draftKey, value));
    pendingSave.current = save;
    return save
      .then(() => {
        savedDraft.current = value;
        if (pendingSave.current === save) setStorageError('');
      })
      .catch((err) => {
        if (pendingSave.current === save)
          setStorageError(value?.result ? '回执未保存，请刷新结果' : '草稿未保存');
        throw err;
      });
  }
  useEffect(() => {
    // Requests and receipts are checkpointed explicitly in submit(), not by this autosave.
    if (draft && !done && !draft.attempt && !draft.result && session.can_write !== false)
      void saveDraft(draft).catch(() => {});
  }, [draft, draftKey, done]);
  const set = (key: string, value: string) => {
    setDraft((d) =>
      d && !d.attempt && !d.result
        ? {
            ...d,
            values: { ...d.values, [key]: value },
          }
        : d,
    );
    setReview(undefined);
    setError('');
    setErrorDetails(undefined);
  };
  const values = draft?.values ?? {};
  const dirty = !!draft && JSON.stringify(draft.values) !== JSON.stringify(draft.original);
  const draftMessageKey = 'write-draft';
  useEffect(() => {
    message.destroy(draftMessageKey);
  }, [draftKey]);

  const requestClose = async () => {
    if (lock.current) return;
    if (!draft || (!dirty && !draft.attempt && !draft.result)) {
      onClose();
      return;
    }
    // Never dismiss before the latest edit, request or receipt has reached local storage.
    if (savedDraft.current !== draft) {
      lock.current = true;
      setBusy(true);
      try {
        await pendingSave.current.catch(() => {});
        if (savedDraft.current !== draft) await saveDraft(draft);
      } catch {
        return;
      } finally {
        lock.current = false;
        setBusy(false);
      }
    }
    onClose();
    const scope = session.host === 'mcp' ? '当前卡片' : '此浏览器';
    const approved = !!draft.attempt?.payload.approval_id;
    const status = draft.result
      ? '已保存'
      : approved
        ? '已批准，尚未执行'
        : awaitingReview
          ? '等待批准'
          : draft.attempt
            ? '结果待核对'
            : '草稿已存到' + scope;
    const resume = draft.result
      ? '查看结果'
      : approved
        ? '继续保存'
        : awaitingReview
          ? '查看申请'
          : draft.attempt
            ? '核对结果'
            : '继续编辑';
    void message.open({
      key: draftMessageKey,
      type: draft.attempt && !draft.result ? 'info' : 'success',
      duration: 5,
      content: (
        <>
          {status}
          <Button
            variant="quiet"
            onClick={() => {
              message.destroy(draftMessageKey);
              void navigate({
                to: location.pathname,
                search: Object.fromEntries(new URLSearchParams(location.searchStr)),
              });
            }}
          >
            {resume}
          </Button>
        </>
      ),
    });
  };
  const discardDraft = () => {
    if (!draft || draft.attempt || draft.result || lock.current) return;
    modal.confirm({
      title: '放弃草稿？',
      okText: '放弃草稿',
      okButtonProps: { danger: true },
      cancelText: '继续编辑',
      onOk: async () => {
        try {
          await saveDraft(undefined);
        } catch {
          setStorageError('无法清除草稿，请重试');
          return;
        }
        onClose();
      },
    });
  };
  useEffect(() => {
    if (!draft || done || (!dirty && !draft.attempt)) return;
    const guard = (event: BeforeUnloadEvent) => {
      if (savedDraft.current === draft) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', guard);
    return () => window.removeEventListener('beforeunload', guard);
  }, [dirty, draft, done]);
  const selectedProduct =
    values.newProduct === 'true'
      ? undefined
      : data.catalog.find(
          (c) =>
            c.id === values.sku &&
            c.kind === 'SKU' &&
            c.id !== data.container_catalog_id &&
            c.record_state !== 'VOID' &&
            !c.one_off,
        );
  const intakeCapabilities = {
    opening: supportsCapability(selectedProduct, 'lifecycle.opening', profileEnabled),
    expiry: supportsCapability(selectedProduct, 'lifecycle.expiry', profileEnabled),
    contents: supportsCapability(selectedProduct, 'contents', profileEnabled),
  };
  const incompatibleIntake =
    action.kind === 'intake' &&
    ((!!values.opening && !intakeCapabilities.opening) ||
      (!!(values.expiry || values.expiry_kind) && !intakeCapabilities.expiry) ||
      (!!values.quantity && !intakeCapabilities.contents));
  const reviewIntake = action.kind === 'intake' && needsIntakeReview(values);
  const contents = item && attr(item, 'contents');
  const currentAmount = contents?.remaining;
  const zero = action.kind === 'consume' && reachesZero(currentAmount?.value, values.amount);
  // The service marks an exact decrement to zero as CONSUMED.
  const finishing = action.kind === 'finish' || zero;
  const amountError =
    action.kind === 'consume' ? consumptionError(values.amount ?? '', currentAmount) : '';
  const moveError =
    action.kind === 'move'
      ? values.destinationChosen !== 'true'
        ? '请选择目标位置。'
        : catalog
          ? ''
          : !moving || movingItems.length !== moveIds.length
            ? '部分物品已不可用，请返回重新选择。'
            : moveValidation(data, movingItems, values.parent ?? '')
      : '';
  const kind = item ? 'ITEM' : 'CATALOG_NODE';
  const positions = data.items.filter(
    (i) =>
      isContainer(i) &&
      !isTerminal(i) &&
      i.record_state !== 'VOID' &&
      (!item || !ancestors(i.id, data.items).some((p) => p.id === item.id)),
  );
  const categories = data.catalog.filter(
    (c) =>
      c.kind === 'GROUP' &&
      c.record_state !== 'VOID' &&
      (!catalog || !ancestors(c.id, data.catalog).some((p) => p.id === catalog.id)),
  );
  const selectParent = (isCatalog = false) => (
    <Field label={isCatalog ? '所属分类' : '位置'}>
      <TreeSelect
        value={values.parent ?? ''}
        onChange={(value) => set('parent', value ?? '')}
        treeDefaultExpandAll
        treeDataSimpleMode
        treeData={[
          { id: '', pId: null, value: '', title: isCatalog ? '顶层目录' : '未指定位置' },
          ...(isCatalog ? categories : positions).map((p) => ({
            id: p.id,
            pId: p.parent_id ?? '',
            value: p.id,
            title: 'name' in p ? p.name : itemName(p, data),
          })),
        ]}
      />
    </Field>
  );
  function command(): Attempt {
    if (!draft) throw new Error('正在恢复草稿');
    const base = { expected_revisions: draft.revisions };
    let operation: Operation;
    let input: Record<string, unknown>;
    const attribute = { template_id: template, template_version: templateVersion };
    switch (action.kind) {
      case 'intake': {
        if (incompatibleIntake) throw new Error('请先核对这款商品不支持的资料。');
        const product = intakeProduct(values);
        if ('catalog_node_id' in product && !selectedProduct)
          throw new Error('原商品已不可用，请重新选择。');
        if (
          'parent_id' in product &&
          product.parent_id &&
          !categories.some((c) => c.id === product.parent_id)
        )
          throw new Error('原分类已不可用，请重新选择。');
        if (values.parent && !positions.some((i) => i.id === values.parent))
          throw new Error('原位置已不可用，请重新选择或暂不指定。');
        if (!validIntakeCount(values.count)) throw new Error('入库件数应为 1 至 100 之间的整数。');
        if (values.expiry_kind && !values.expiry)
          throw new Error('已选日期类型。请填写日期，或改回“未记录类型”。');
        operation = values.newProduct === 'true' ? 'commit_intake' : 'restock_items';
        const initial: unknown[] = [];
        const lifecycle = {
          ...(values.opening ? { opening: { state: values.opening } } : {}),
          ...(values.expiry
            ? {
                expiry: {
                  date: values.expiry,
                  ...(values.expiry_kind ? { date_kind: values.expiry_kind } : {}),
                },
              }
            : {}),
        };
        if (Object.keys(lifecycle).length)
          initial.push({ template_id: 'lifecycle', template_version: 2, values: lifecycle });
        if (values.quantity)
          initial.push({
            template_id: 'contents',
            template_version: 1,
            values: {
              remaining: { value: values.quantity, unit: values.unit },
              ...(values.accuracy ? { accuracy: values.accuracy } : {}),
            },
          });
        input = {
          policy_revision: Number(values.policyRevision ?? 0),
          lines: [
            {
              product,
              instances: [
                {
                  count: Number(values.count),
                  parent_id: values.parent || null,
                  initial_attributes: initial,
                },
              ],
            },
          ],
        };
        break;
      }
      case 'place':
        operation = 'create_items';
        input = {
          catalog_node_id: data.container_catalog_id,
          count: 1,
          display_name: values.name.trim(),
          parent_id: values.parent || null,
          initial_attributes: [
            { template_id: 'container', template_version: 1, values: { can_contain: true } },
          ],
        };
        break;
      case 'catalog':
        operation = 'create_catalog_node';
        input = {
          kind: values.kind,
          name: values.name.trim(),
          parent_id: values.parent || null,
          ...(profileEnabled && values.kind === 'SKU' && values.profile
            ? { profile: values.profile }
            : {}),
        };
        break;
      case 'rename':
        operation = item ? 'update_item' : 'update_catalog_node';
        input = item
          ? { item_id: item.id, display_name: values.name.trim() || null }
          : {
              catalog_node_id: catalog?.id,
              name: values.name.trim(),
              ...(profileEnabled &&
              catalog?.kind === 'SKU' &&
              values.profile !== undefined &&
              values.profile !== (draft.original.profile ?? catalog.profile ?? '')
                ? { profile: values.profile || null }
                : {}),
            };
        break;
      case 'edit':
        operation = 'edit_item';
        input = {
          item_id: item?.id,
          ...(values.name !== draft.original.name
            ? { display_name: values.name.trim() || null }
            : {}),
          ...(values.acquired_on !== draft.original.acquired_on
            ? { acquired_on: values.acquired_on || null }
            : {}),
          ...(values.body !== draft.original.body
            ? { note: { ...(action.note ? { note_id: action.note } : {}), body: values.body } }
            : {}),
        };
        break;
      case 'move':
        operation = action.ids ? 'move_items' : item ? 'move_item' : 'move_catalog_node';
        input = {
          ...(action.ids
            ? { item_ids: moveIds }
            : item
              ? { item_id: item.id }
              : { catalog_node_id: catalog?.id }),
          parent_id: values.parent || null,
        };
        break;
      case 'open':
        operation = 'open_item';
        input = {
          item_id: item?.id,
          ...(values.opened_at ? { opened_at: new Date(values.opened_at).toISOString() } : {}),
        };
        break;
      case 'consume': {
        operation = 'consume_item_content';
        const current = item && attr(item, 'contents')?.remaining;
        if (!current) throw new Error('请先记录剩余内容，再进行消耗。');
        if (
          !values.amount ||
          !new Decimal(values.amount).gt(0) ||
          new Decimal(values.amount).gt(current.value)
        )
          throw new Error('消耗量应大于 0，且不超过当前剩余量。');
        input = {
          item_id: item?.id,
          amount: { value: values.amount, unit: current.unit },
          ...(values.accuracy ? { accuracy: values.accuracy } : {}),
        };
        break;
      }
      case 'finish':
        operation = 'consume_items';
        input = { item_ids: action.ids?.split(',').filter(Boolean) ?? [item?.id] };
        break;
      case 'note':
        operation = action.note ? 'update_note' : 'add_note';
        input = {
          target: { kind: 'ITEM', id: item?.id },
          ...(action.note
            ? { note_id: action.note, title: values.title || null }
            : values.title
              ? { title: values.title }
              : {}),
          body: values.body,
        };
        break;
      case 'correct': {
        operation = 'correct_item';
        const patch = changes(values, draft.original, fields);
        if (!values.reason.trim()) throw new Error('请填写纠错原因。');
        if (!Object.keys(patch.set).length && !patch.unset.length)
          throw new Error('请先修改需要纠正的内容。');
        // Clearing a formerly known opening also clears its timestamp, explicitly within this correction.
        if (
          template === 'lifecycle' &&
          (patch.set['opening.state'] === 'SEALED' || patch.unset.includes('opening.state'))
        )
          patch.unset.push('opening.opened_at');
        const contents = {
          template_id: 'contents',
          template_version: 1,
          set: Object.fromEntries(
            Object.entries(patch.set)
              .filter(([k]) => k.startsWith('content.'))
              .map(([k, v]) => [k.slice(8), v]),
          ),
          unset: patch.unset.filter((k) => k.startsWith('content.')).map((k) => k.slice(8)),
        };
        const primary = {
          ...attribute,
          set: Object.fromEntries(
            Object.entries(patch.set).filter(([k]) => !k.startsWith('content.')),
          ),
          unset: patch.unset.filter((k) => !k.startsWith('content.')),
        };
        input = {
          item_id: item?.id,
          reason: values.reason.trim(),
          attributes: [
            primary,
            ...(Object.keys(contents.set).length || contents.unset.length ? [contents] : []),
          ],
        };
        break;
      }
      default: {
        if (!target) throw new Error('记录不可用');
        const patch = changes(values, draft.original, fields);
        if (!Object.keys(patch.set).length && !patch.unset.length)
          throw new Error('没有需要保存的改动。');
        const bound = target.attributes.some((a) => a.template_id === template);
        operation = bound ? 'update_attributes' : 'bind_attributes';
        input = {
          target: { kind, id: target.id },
          ...attribute,
          ...(bound ? patch : { values: nested(patch.set) }),
        };
      }
    }
    const payload = {
      ...input,
      ...base,
      idempotency_key: draft.idempotencyKey ?? crypto.randomUUID(),
    };
    const parsed = parseWriteCommand(operation, payload);
    if (!parsed.success) throw new Error('请检查必填项、日期、件数和数量格式。');
    return { operation, payload: parsed.data };
  }
  async function complete(result: WriteResult) {
    await refresh();
    await client.invalidateQueries({
      predicate: (query) =>
        ['items', 'catalog', 'history-v2', 'item-detail', 'notes'].includes(
          String(query.queryKey[0]),
        ),
    });
    setDone(true);
    await saveDraft(undefined).catch(() => {});
    onSaved(result);
  }
  async function submit() {
    let committedResult = false;
    if (session.can_write === false) {
      setError('当前连接只有读取权限。');
      return;
    }
    if (lock.current || !draft || !online || (stale && !draft.result) || conflict) return;
    if (!draft.attempt && !draft.result && (amountError || moveError)) return;
    if (draft.proposalId && !draft.attempt?.payload.approval_id && !draft.result) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      if (draft.result) {
        await complete(draft.result);
        return;
      }
      let attempt = draft.attempt ?? review?.attempt ?? command();
      let exception = review?.exception ?? false;
      if (
        !draft.attempt &&
        !review &&
        (attempt.operation === 'commit_intake' || attempt.operation === 'restock_items')
      ) {
        const context = await read<any>('get_intake_context', {
          catalog_node_ids:
            values.newProduct === 'true'
              ? values.newCategory === 'true'
                ? []
                : [values.productParent]
              : [values.sku],
          location_ids: values.parent ? [values.parent] : [],
        });
        if (values.newProduct === 'true') {
          const parent = context.referenced_catalog.find((r: any) => r.id === values.productParent);
          const rule = [...(parent?.path ?? [])]
            .reverse()
            .map((n) => context.rules.find((r: any) => r.branch_id === n.id))
            .find(Boolean);
          exception = values.newCategory === 'true' || !rule?.allow_direct_products;
        }
        const observed = Object.fromEntries(
          [...data.catalog, ...data.items].map((o) => [o.id, o.revision]),
        );
        for (const [id, revision] of Object.entries(context.expected_revisions))
          if (observed[id] !== revision)
            throw new ApiError(
              'REVISION_CONFLICT',
              '所选商品或位置发生变化，请核对最新记录。',
              409,
            );
        attempt = {
          ...attempt,
          payload: {
            ...attempt.payload,
            policy_revision: context.policy_revision,
            expected_revisions: context.expected_revisions,
          },
        };
        // Review exactly the request shown, including the policy and revisions just read.
        if (reviewIntake) {
          setReview({ attempt, exception });
          return;
        }
      }
      const pending = {
        ...draft,
        attempt,
        intakeException:
          attempt.operation === 'commit_intake' && (exception || draft.intakeException),
      };
      // Lock the fields only after local persistence has been confirmed.
      try {
        await saveDraft(pending);
      } catch (e) {
        if (draft.attempt) setStorageError('结果待核对，草稿未保存');
        else
          setStorageError(
            e instanceof Error && e.message.includes('尚未发送')
              ? e.message
              : '草稿未保存，修改尚未发送',
          );
        return;
      }
      setDraft(pending);
      const needsGovernance =
        ['create_catalog_node', 'update_catalog_node', 'move_catalog_node'].includes(
          attempt.operation,
        ) ||
        (['bind_attributes', 'update_attributes', 'remove_attributes'].includes(
          attempt.operation,
        ) &&
          (attempt.payload.target as any)?.kind === 'CATALOG_NODE') ||
        (attempt.operation === 'correct_item' && !!attempt.payload.core);
      if ((needsGovernance || pending.intakeException) && !attempt.payload.approval_id) {
        if (!draft.proposalId) {
          const proposal = (await write(
            'propose_catalog_change',
            {
              idempotency_key: `proposal:${attempt.payload.idempotency_key}`,
              proposal: pending.intakeException
                ? {
                    kind: 'intake_exception',
                    intake: {
                      lines: attempt.payload.lines,
                      policy_revision: attempt.payload.policy_revision,
                      expected_revisions: attempt.payload.expected_revisions,
                    },
                    reason: values.classificationReason || '仅本次新增商品并入库',
                  }
                : {
                    kind: 'catalog_command',
                    operation: attempt.operation,
                    input: attempt.payload,
                    reason: values.reason || '核对本次明确的目录修改',
                  },
            },
            session.household_id,
            session.user_id,
            session.cache_key,
          )) as WriteResult & { proposal_id: string };
          const waiting = { ...pending, proposalId: proposal.proposal_id };
          setDraft(waiting);
          await saveDraft(waiting).catch(() => setStorageError('申请已提交，草稿未保存'));
        }
        return;
      }
      const result = await write(
        attempt.operation,
        attempt.payload,
        session.household_id,
        session.user_id,
        session.cache_key,
      );
      committedResult = true;
      const committed = { ...pending, result };
      setDraft(committed);
      // Keep the last confirmed request if the host cannot retain its receipt.
      // Retrying after remount must reuse its original idempotency key.
      await saveDraft(committed);
      await complete(result);
    } catch (err) {
      if (draft.result || committedResult) {
        setError('已保存，库存未刷新');
        return;
      }
      if (err instanceof ApiError) {
        setRequestId(err.request_id);
        const recovery = writeRecovery(err);
        if (recovery === 'recover' || recovery === 'retry') {
          // No candidate selection or editing while the outcome is uncertain.
          setErrorDetails(undefined);
          setError(
            recovery === 'recover' ? '请求标识冲突，原请求已保留。请在动态核对结果。' : err.message,
          );
          return;
        }
        setErrorDetails(err.details);
        setReview(undefined);
        setDraft((d) =>
          d
            ? {
                ...d,
                attempt: undefined,
                proposalId: undefined,
                intakeException: undefined,
                idempotencyKey: crypto.randomUUID(),
              }
            : d,
        );
        if (recovery === 'review') {
          setConflict(true);
          await refresh().catch(() => {});
          if (err.code === 'POLICY_CONFLICT')
            setErrorDetails(await read('get_catalog_policy', {}).catch(() => err.details));
        }
        setError(err.message);
      } else setError(err instanceof Error ? err.message : '无法保存，请重试。');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  if (!draft || restoreFailed)
    return (
      <ProductionDrawer title={actionTitle} onClose={requestClose}>
        {restoreFailed ? (
          <>
            <Notice danger>暂时无法读取草稿</Notice>
            <WriteButton
              htmlType="button"
              type="primary"
              onClick={() => {
                setRestoreFailed(false);
                setReadVersion((version) => version + 1);
              }}
            >
              重新读取草稿
            </WriteButton>
          </>
        ) : (
          <p role="status">{error || '正在恢复草稿…'}</p>
        )}
      </ProductionDrawer>
    );
  let preview = '';
  try {
    if (action.kind === 'consume' && currentAmount && values.amount && !amountError) {
      const after = subtract(
        currentAmount,
        { value: values.amount, unit: currentAmount.unit },
        contents.accuracy,
        values.accuracy === 'MEASURED' || values.accuracy === 'ESTIMATED'
          ? values.accuracy
          : undefined,
      );
      preview = after.remaining.value + ' ' + label(after.remaining.unit);
      if (!zero && after.accuracy === 'ESTIMATED') preview = '约 ' + preview;
    }
  } catch {
    /* Invalid input is handled on submit. */
  }
  const itemRow = (record: (typeof movingItems)[number]) => {
    const content = attr(record, 'contents');
    const quantity = content?.remaining;
    return (
      <div className={writeStyles.item} key={record.id}>
        <div className={writeStyles.itemName}>
          <strong>{itemName(record, data)}</strong>
          <ItemCode value={codes.get(record.id) ?? record.id.slice(-6)} />
        </div>
        {(action.kind === 'consume' || action.kind === 'finish') && quantity && (
          <span className={writeStyles.remaining}>
            剩余 {content.accuracy === 'ESTIMATED' && '约 '}
            {quantity.value} {label(quantity.unit)}
          </span>
        )}
        <p>{fullPath(record.parent_id, data)}</p>
      </div>
    );
  };
  const context =
    awaitingReview || action.kind === 'intake' ? null : item && action.kind === 'edit' ? (
      <p className={writeStyles.editContext}>
        <ItemCode value={codes.get(item.id) ?? item.id.slice(-6)} />
        <span>{fullPath(item.parent_id, data)}</span>
      </p>
    ) : movingItems.length > 1 ? (
      <details className={writeStyles.details}>
        <summary>{movingItems.length} 件物品</summary>
        {movingItems.map(itemRow)}
      </details>
    ) : movingItems.length ? (
      <section className={writeStyles.context}>{itemRow(movingItems[0])}</section>
    ) : catalog ? (
      <section className={writeStyles.context}>
        <strong>{catalog.name}</strong>
        {catalog.kind === 'SKU' && <p>修改将应用于所有同款物品</p>}
      </section>
    ) : null;
  const title =
    action.kind === 'attributes' ? (templateLabels[template] ?? '编辑资料') : actionTitle;
  const intakeBlocked =
    action.kind === 'intake' &&
    (!validIntakeCount(values.count) || (values.newProduct !== 'true' && !selectedProduct));
  const submitLabel = () => {
    if (busy)
      return reviewIntake && !review && !draft.attempt && !draft.result ? '正在核对…' : '正在保存…';
    if (draft.result) return '刷新查看结果';
    if (draft.attempt) return draft.attempt.payload.approval_id ? '保存' : '核对结果';
    if (action.kind === 'intake') {
      if (review) return review.exception ? '申请批准' : '确认入库';
      if (reviewIntake) return '核对入库信息';
      return validIntakeCount(values.count) ? `入库 ${values.count} 件` : '入库';
    }
    if (finishing)
      return movingItems.length > 1 ? `确认用完 ${movingItems.length} 件` : '确认整件用完';
    if (action.kind === 'consume') return '记录消耗';
    if (moving) return movingItems.length > 1 ? `移动 ${movingItems.length} 件` : '移动';
    if (action.kind === 'edit') return '保存修改';
    if (action.kind === 'catalog' || catalog) return '申请批准';
    return '保存';
  };
  return (
    <ProductionDrawer
      context={context}
      title={
        <span className={writeStyles.title}>
          {title}
          {!awaitingReview && <span aria-hidden="true">{data.household.name}</span>}
        </span>
      }
      onClose={requestClose}
      busy={busy}
    >
      <form
        className="stack"
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return;
          if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) {
            e.preventDefault();
            return;
          }
          if ((e.target as HTMLElement).closest('.ant-select, .ant-picker')) {
            e.preventDefault();
            return;
          }
          if (zero && e.target instanceof HTMLInputElement) {
            e.preventDefault();
            e.currentTarget
              .querySelector<HTMLButtonElement>(`.${writeStyles.footer} button`)
              ?.focus();
            return;
          }
          if (session.host === 'mcp' && e.target instanceof HTMLInputElement) {
            e.preventDefault();
            if (e.currentTarget.reportValidity()) void submit();
          }
        }}
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        {!draft.result && !awaitingReview && (!online || stale) && (
          <Notice>
            {online ? '库存未更新' : '离线，联网后可提交'}
            {online && stale && (
              <Button
                variant="quiet"
                onClick={() => void refresh().catch(() => setError('库存更新失败'))}
              >
                重新读取库存
              </Button>
            )}
          </Notice>
        )}
        {storageError && (
          <Notice danger>
            <span>{storageError}</span>
            <Button
              variant="quiet"
              disabled={busy}
              onClick={() => void saveDraft(draft).catch(() => {})}
            >
              重试保存
            </Button>
          </Notice>
        )}
        {session.can_write === false && <Notice>当前连接只读</Notice>}
        {draft.proposalId && awaitingReview && (
          <section ref={reviewRef} tabIndex={-1} aria-label="核对待批准的内容">
            <CatalogReview
              proposalId={draft.proposalId}
              onBusyChange={(next) => {
                lock.current = next;
                setBusy(next);
              }}
              onApproved={async (id, result) => {
                if (result) {
                  const committed = { ...draft, result };
                  setDraft(committed);
                  try {
                    await saveDraft(committed);
                  } catch {
                    return;
                  }
                  await complete(result).catch(() => setError('已入库，库存未刷新'));
                  return;
                }
                const approved = {
                  ...draft,
                  attempt: draft.attempt
                    ? { ...draft.attempt, payload: { ...draft.attempt.payload, approval_id: id } }
                    : undefined,
                };
                setDraft(approved);
                await saveDraft(approved).catch(() => setStorageError('批准记录未保存'));
              }}
            />
          </section>
        )}
        {!busy &&
          !storageError &&
          !error &&
          (draft.result ? (
            <Notice>已保存，库存未刷新</Notice>
          ) : draft.attempt?.payload.approval_id ? (
            <Notice>已批准，尚未执行</Notice>
          ) : draft.attempt && !draft.proposalId ? (
            <Notice>结果待核对</Notice>
          ) : null)}
        <Form
          component={false}
          disabled={busy || !!draft.attempt || !!draft.result || session.can_write === false}
        >
          <fieldset
            disabled={busy || !!draft.attempt || !!draft.result || session.can_write === false}
            hidden={
              awaitingReview || ((!!review || !!draft.proposalId) && action.kind === 'intake')
            }
            className="stack"
          >
            {action.kind === 'consume' && (
              <ConsumeSheet
                values={values}
                onChange={set}
                unit={currentAmount?.unit}
                error={amountError}
                preview={preview}
                zero={zero}
              />
            )}
            {action.kind === 'move' && (
              <MoveSheet
                values={values}
                onChange={set}
                catalog={!!catalog}
                locations={
                  moving
                    ? data.items.filter(isContainer).map((i) => ({
                        id: i.id,
                        pId: i.parent_id,
                        value: i.id,
                        title: fullPath(i.id, data),
                        disabled: !!moveValidation(data, movingItems, i.id),
                      }))
                    : categories.map((c) => ({
                        id: c.id,
                        pId: c.parent_id,
                        value: c.id,
                        title: ancestors(c.id, data.catalog)
                          .map((node) => node.name)
                          .join(' / '),
                      }))
                }
                error={moveError}
              />
            )}
            {action.kind === 'edit' && item && (
              <EditSheet
                values={values}
                onChange={set}
                productName={
                  data.catalog.find((c) => c.id === item.catalog_node_id)?.name ??
                  itemName(item, data)
                }
                specification={specification(
                  data.catalog.find((c) => c.id === item.catalog_node_id),
                )}
              />
            )}
            {action.kind === 'note' && <NoteSheet values={values} onChange={set} />}
            {incompatibleIntake && (
              <Notice danger>
                这款商品不支持部分已填资料。
                <WriteButton
                  htmlType="button"
                  type="default"
                  onClick={() => {
                    if (!intakeCapabilities.opening) set('opening', '');
                    if (!intakeCapabilities.expiry) {
                      set('expiry', '');
                      set('expiry_kind', '');
                    }
                    if (!intakeCapabilities.contents) {
                      set('quantity', '');
                      set('accuracy', '');
                    }
                  }}
                >
                  清除不支持的资料
                </WriteButton>
              </Notice>
            )}
            {action.kind === 'intake' && (
              <IntakeSheet
                values={values}
                onChange={set}
                productOptions={productOptions}
                categories={categories.map((category) => ({
                  id: category.id,
                  name: ancestors(category.id, data.catalog)
                    .map((node) => node.name)
                    .join(' / '),
                }))}
                capabilities={intakeCapabilities}
                locations={positions.map((i) => ({
                  id: i.id,
                  pId: i.parent_id,
                  value: i.id,
                  title: fullPath(i.id, data),
                }))}
              />
            )}
            {['place', 'catalog', 'rename'].includes(action.kind) && (
              <Field label="名称">
                <Input
                  required={action.kind !== 'rename' || !item}
                  maxLength={500}
                  value={values.name}
                  onChange={(e) => set('name', e.target.value)}
                />
              </Field>
            )}
            {action.kind === 'catalog' && (
              <>
                {!createCategory && (
                  <Field label="目录类型">
                    <Select
                      value={values.kind}
                      onChange={(e) => set('kind', e)}
                      options={[
                        { value: 'SKU', label: '\u5546\u54C1' },
                        ...(action.from !== 'intake'
                          ? [{ value: 'GROUP', label: '\u5206\u7C7B' }]
                          : []),
                      ]}
                    />
                  </Field>
                )}
                {selectParent(true)}
              </>
            )}
            {profileEnabled &&
              ((action.kind === 'catalog' && values.kind === 'SKU') ||
                (action.kind === 'rename' && catalog?.kind === 'SKU')) && (
                <Field label="商品类型">
                  <Select
                    value={values.profile ?? catalog?.profile ?? ''}
                    onChange={(value) => set('profile', value)}
                    options={[
                      { value: '', label: '未指定' },
                      { value: 'CONSUMABLE', label: '消耗品' },
                      { value: 'DURABLE', label: '耐用品' },
                      { value: 'WEARABLE', label: '衣物与穿戴用品' },
                      { value: 'SPACE', label: '位置与收纳容器' },
                      { value: 'MISC', label: '一般物品' },
                    ]}
                  />
                </Field>
              )}
            {action.kind === 'place' && selectParent()}
            {action.kind === 'open' && (
              <Field label="开封时间">
                <CalendarInput
                  withTime
                  value={values.opened_at}
                  onChange={(value) => set('opened_at', value)}
                />
              </Field>
            )}
            {action.kind === 'finish' && <p className={writeStyles.finishNotice}>将移出在库清单</p>}
            {['attributes', 'correct'].includes(action.kind) && (
              <AttributeEditor fields={fields} values={values} onChange={set} />
            )}
            {action.kind === 'correct' && (
              <Field label="纠错原因">
                <Input.TextArea
                  required
                  maxLength={500}
                  value={values.reason}
                  onChange={(e) => set('reason', e.target.value)}
                  placeholder="重新测量后更正"
                />
              </Field>
            )}
          </fieldset>
        </Form>
        {review && action.kind === 'intake' && !draft.proposalId && !draft.result && (
          <section
            ref={reviewRef}
            tabIndex={-1}
            aria-label="核对本次入库"
            className="intake-review stack"
          >
            <h3 className={writeStyles.product}>
              <span>
                {values.newProduct === 'true' ? values.productName.trim() : selectedProduct?.name}
              </span>
              <span>× {values.count} 件</span>
            </h3>
            <Descriptions
              column={1}
              size="small"
              items={[
                ...(values.newProduct === 'true'
                  ? [
                      {
                        key: 'category',
                        label: values.newCategory === 'true' ? '新建顶层分类' : '商品分类',
                        children:
                          values.newCategory === 'true'
                            ? values.categoryName.trim()
                            : ancestors(values.productParent, data.catalog)
                                .map((node) => node.name)
                                .join(' / ') || '分类待核对',
                      },
                      {
                        key: 'reason',
                        label: '归类理由',
                        children: values.classificationReason.trim(),
                      },
                    ]
                  : []),
                ...(values.parent
                  ? [
                      {
                        key: 'place',
                        label: '位置',
                        children: fullPath(values.parent, data),
                      },
                    ]
                  : []),
                ...(values.opening
                  ? [{ key: 'opening', label: '开封状态', children: label(values.opening) }]
                  : []),
                ...(values.expiry
                  ? [
                      {
                        key: 'expiry',
                        label: intakeDateLabel(values.expiry_kind),
                        children: values.expiry,
                      },
                    ]
                  : []),
                ...(values.quantity
                  ? [
                      {
                        key: 'quantity',
                        label: '每件剩余量',
                        children:
                          (values.accuracy === 'ESTIMATED' ? '约 ' : '') +
                          values.quantity +
                          ' ' +
                          label(values.unit) +
                          (values.accuracy === 'MEASURED' ? '（实测）' : ''),
                      },
                    ]
                  : []),
              ]}
            />
          </section>
        )}
        {error && <Notice danger>{error}</Notice>}
        {error && requestId && (
          <details>
            <summary>技术信息</summary>
            <p>请求 ID：{requestId}</p>
          </details>
        )}
        {error && errorDetails && (
          <Card title="核对冲突" size="small">
            {Array.isArray(errorDetails.candidates) &&
              errorDetails.candidates.map((candidate: any) => (
                <div key={candidate.id}>
                  <p>
                    {candidate.name} ·{' '}
                    {(candidate.attributes ?? [])
                      .filter((a: any) => a.template_id === 'product')
                      .map((a: any) =>
                        [a.values.brand, a.values.model, a.values.specification]
                          .filter(Boolean)
                          .join(' / '),
                      )
                      .join('；')}
                  </p>
                  {action.kind === 'intake' && candidate.kind === 'SKU' && (
                    <WriteButton
                      htmlType="button"
                      onClick={() => {
                        setDraft((d) =>
                          d
                            ? {
                                ...d,
                                values: { ...d.values, sku: candidate.id, newProduct: 'false' },
                                attempt: undefined,
                                proposalId: undefined,
                                intakeException: undefined,
                              }
                            : d,
                        );
                        setReview(undefined);
                        setError('');
                        setErrorDetails(undefined);
                        setConflict(false);
                      }}
                    >
                      使用这个已有商品
                    </WriteButton>
                  )}
                </div>
              ))}
            <details>
              <summary>查看具体记录、规则与版本差异</summary>
              <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                {JSON.stringify(errorDetails, null, 2)}
              </pre>
            </details>
          </Card>
        )}

        {conflict && (
          <section className="conflict">
            <h3>核对最新记录</h3>
            <dl>
              {moving &&
                movingItems.map((i) => (
                  <div key={i.id}>
                    <dt>
                      {itemName(i, data)} <ItemCode value={codes.get(i.id) ?? i.id.slice(-6)} />
                    </dt>
                    <dd>{fullPath(i.parent_id, data)}</dd>
                  </div>
                ))}
              {target &&
                fields.map((f) => {
                  const latest = fieldValues(sourceValues(), fields);
                  return (
                    <div key={f.path}>
                      <dt>{f.label}</dt>
                      <dd>
                        当前：{label(latest[f.path])}；你的输入：{label(values[f.path])}
                      </dd>
                    </div>
                  );
                })}
              {target && !moving && (
                <div>
                  <dt>名称与位置</dt>
                  <dd>
                    {item ? itemName(item, data) : catalog?.name} ·{' '}
                    {item
                      ? fullPath(item.parent_id, data)
                      : (data.catalog.find((c) => c.id === catalog?.parent_id)?.name ?? '顶层目录')}
                  </dd>
                </div>
              )}
              {action.kind === 'consume' && (
                <div>
                  <dt>剩余量与本次消耗</dt>
                  <dd>
                    当前：{item ? remaining(item) : '未记录'}；你的输入：{values.amount}{' '}
                    {label(currentAmount?.unit)}
                  </dd>
                </div>
              )}
            </dl>
            <WriteButton
              htmlType="button"
              disabled={!online || stale}
              onClick={() => {
                setDraft((d) =>
                  d
                    ? {
                        ...d,
                        revisions: Object.fromEntries(
                          Object.keys(d.revisions).map((id) => [
                            id,
                            data.items.find((i) => i.id === id)?.revision ??
                              data.catalog.find((c) => c.id === id)?.revision ??
                              d.revisions[id],
                          ]),
                        ),
                      }
                    : d,
                );
                setConflict(false);
                setError('');
              }}
              type="default"
            >
              已核对，保留我的输入
            </WriteButton>
          </section>
        )}
        <div className={writeStyles.footer}>
          {!awaitingReview && (
            <WriteButton
              htmlType={session.host === 'mcp' ? 'button' : 'submit'}
              onClick={
                session.host === 'mcp'
                  ? (e) => {
                      if (e.currentTarget.closest('form')?.reportValidity()) void submit();
                    }
                  : undefined
              }
              disabled={
                busy ||
                session.can_write === false ||
                !online ||
                (stale && !draft.result) ||
                conflict ||
                (!draft.attempt &&
                  !draft.result &&
                  !!(amountError || moveError || incompatibleIntake || intakeBlocked))
              }
              type="primary"
              danger={finishing && !draft.result}
            >
              {submitLabel()}
            </WriteButton>
          )}
          {review && !draft.attempt && !draft.result && (
            <Button
              disabled={busy}
              variant="quiet"
              onClick={() => {
                setReview(undefined);
                requestAnimationFrame(() =>
                  document
                    .querySelector<HTMLInputElement>(
                      values.newProduct === 'true'
                        ? '.production-write-sheet [aria-label="商品名称"]'
                        : '.production-write-sheet [aria-label="件数"]',
                    )
                    ?.focus(),
                );
              }}
            >
              返回修改
            </Button>
          )}
          {dirty && !draft.attempt && !draft.result && !review && session.can_write !== false && (
            <Dropdown
              trigger={['click']}
              autoFocus
              menu={{
                items: [{ key: 'discard', label: '放弃草稿', danger: true }],
                onClick: discardDraft,
              }}
            >
              <button
                type="button"
                className={writeStyles.more}
                disabled={busy}
                aria-label="更多操作"
                aria-haspopup="menu"
              >
                <Icon name="more" size={20} strokeWidth={2} />
              </button>
            </Dropdown>
          )}
        </div>
      </form>
    </ProductionDrawer>
  );
}

function ProductionDrawer({
  title,
  context,
  children,
  onClose,
  busy,
}: {
  title: import('react').ReactNode;
  context?: import('react').ReactNode;
  children: import('react').ReactNode;
  onClose: () => void;
  busy?: boolean;
}) {
  return (
    <Sheet
      title={title}
      onClose={onClose}
      busy={busy}
      size="wide"
      className="production-write-sheet"
    >
      <div className={writeStyles.fields}>
        {context}
        {children}
      </div>
    </Sheet>
  );
}
