import { templateId } from './registry.js';
import { z } from 'zod';
import { entityId } from './ids.js';

const name = z
  .string()
  .min(1)
  .max(500)
  .refine((s) => /\S/.test(s), 'Name must not be blank.');
const catalogId = entityId('catalog_node');
const itemId = entityId('item');
export const revisionMap = z.record(z.union([catalogId, itemId]), z.int().positive());
export const intakeAttribute = z.strictObject({
  template_id: templateId,
  template_version: z.int().positive(),
  values: z.record(z.string(), z.unknown()),
});
const attributes = z.array(intakeAttribute).max(16);
export const catalogRuleSchema = z.strictObject({
  branch_id: catalogId,
  standard_name: name.optional(),
  meaning: name,
  boundaries: name,
  subdivision_basis: name,
  allow_direct_products: z.boolean(),
  allow_new_groups: z.boolean(),
  max_new_depth: z.int().min(0).max(4),
  naming_guidance: name,
  name_max_length: z.int().min(1).max(500).default(100),
  forbid_location_names: z.boolean().default(true),
  forbid_measurement_names: z.boolean().default(true),
  forbidden_names: z.array(name).max(100).default(['其他', '未分类']),
  aliases: z
    .array(z.strictObject({ name, catalog_node_id: catalogId }))
    .max(200)
    .default([]),
  identity_fields: z
    .array(
      z.enum([
        'product.brand',
        'product.model',
        'product.specification',
        'product.net_content',
        'clothing.material',
        'clothing.color',
        'clothing.size',
        'device.connector',
        'device.rated_power_w',
        'device.electrical',
      ]),
    )
    .max(10)
    .default([
      'product.brand',
      'product.model',
      'product.specification',
      'product.net_content',
      'clothing.material',
      'clothing.color',
      'clothing.size',
      'device.connector',
      'device.rated_power_w',
    ]),
  legacy_exceptions: z.array(catalogId).max(200).default([]),
});
const defaults = z.strictObject({
  parent_id: itemId.nullable().optional(),
  initial_attributes: attributes.optional(),
});
export const newIntakeProduct = z.strictObject({
  one_off: z.boolean().optional(),
  name,
  parent_id: catalogId.nullable(),
  initial_attributes: attributes.optional(),
  new_groups: z.array(name).max(4).default([]),
  classification_reason: name,
});
export const intakeBodySchema = z
  .strictObject({
    policy_revision: z.int().nonnegative(),
    expected_revisions: revisionMap,
    defaults: defaults.optional(),
    lines: z
      .array(
        z.strictObject({
          product: z.union([z.strictObject({ catalog_node_id: catalogId }), newIntakeProduct]),
          instances: z
            .array(
              z.strictObject({
                count: z.int().min(1).max(100),
                parent_id: itemId.nullable().optional(),
                display_name: name.optional(),
                initial_attributes: attributes.optional(),
              }),
            )
            .min(1)
            .max(100),
        }),
      )
      .min(1)
      .max(100),
  })
  .refine(
    (body) =>
      body.lines.reduce((n, l) => n + l.instances.reduce((m, i) => m + i.count, 0), 0) <= 100,
    'A task may contain at most 100 physical items. Agree on separate tasks before splitting.',
  );
export const catalogProposalSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('policy'),
    policy_revision: z.int().nonnegative(),
    expected_revisions: revisionMap,
    rule: catalogRuleSchema,
    reason: name,
  }),
  z.strictObject({ kind: z.literal('intake_exception'), intake: intakeBodySchema, reason: name }),
  z.strictObject({
    kind: z.literal('catalog_command'),
    operation: z.enum([
      'void_catalog_node',
      'create_catalog_node',
      'update_catalog_node',
      'move_catalog_node',
      'bind_attributes',
      'update_attributes',
      'remove_attributes',
      'upgrade_attributes',
      'correct_item',
    ]),
    input: z.record(z.string(), z.unknown()),
    reason: name,
  }),
]);
const requestKey = z.string().min(1).max(200);
const preferenceName = z.string().trim().min(1).max(80);
const restockLine = intakeBodySchema.shape.lines.element.extend({
  product: z.strictObject({ catalog_node_id: catalogId }),
  preference_version: z.uuid().optional(),
});
export const intakeSchemas = {
  list_intake_preferences: z.strictObject({}),
  set_intake_home: z.strictObject({ idempotency_key: requestKey, preferred: z.boolean() }),
  set_intake_preference: z.strictObject({
    idempotency_key: requestKey,
    alias: preferenceName,
    expected_version: z.uuid().nullable(),
    target: z
      .strictObject({
        catalog_node_id: catalogId,
        location_id: itemId.nullable(),
        weight_unit: z.enum(['g', 'kg']).nullable().optional(),
        expected_revisions: revisionMap,
      })
      .nullable(),
  }),
  restock_items: intakeBodySchema.safeExtend({
    lines: z.array(restockLine).min(1).max(100),
    idempotency_key: requestKey,
    occurred_at: z.iso.datetime({ offset: true }).optional(),
  }),
  get_intake_context: z.strictObject({
    names: z.array(name).max(100).default([]),
    recall_previous: z.boolean().optional(),
    include_templates: z.boolean().optional(),
    location_names: z.array(name).max(100).default([]),
    category_names: z.array(name).max(100).default([]),
    barcodes: z.array(z.string().min(1).max(128)).max(100).default([]),
    catalog_node_ids: z.array(catalogId).max(100).default([]),
    location_ids: z.array(itemId).max(100).default([]),
    limit: z.int().min(1).max(200).default(30),
    cursor: z.int().nonnegative().default(0),
  }),
  commit_intake: intakeBodySchema.safeExtend({
    idempotency_key: z.string().min(1).max(200),
    approval_id: z.uuid().optional(),
    occurred_at: z.iso.datetime({ offset: true }).optional(),
  }),
  get_intake_receipt: z
    .strictObject({
      operation_id: entityId('operation').optional(),
      idempotency_key: z.string().min(1).max(200).optional(),
    })
    .refine(
      (v) => !!v.operation_id !== !!v.idempotency_key,
      'Supply exactly one receipt identifier.',
    ),
  get_catalog_policy: z.strictObject({
    branch_id: catalogId.optional(),
    revision: z.int().positive().optional(),
  }),
  propose_catalog_change: z.strictObject({
    idempotency_key: z.string().min(1).max(200),
    proposal: catalogProposalSchema,
  }),
};
export const catalogReviewSchema = z.strictObject({ proposal_id: z.uuid() });
export const catalogConfirmSchema = catalogReviewSchema.extend({
  challenge: z.string().min(32).max(200),
});
export type CatalogRule = z.infer<typeof catalogRuleSchema>;
export type IntakeBody = z.infer<typeof intakeBodySchema>;
export type CatalogProposal = z.infer<typeof catalogProposalSchema>;

// Put the complete everyday route first, even for clients with short previews.
export const intakeInstructions = `松仓记录具体实物。先用 get_connection_context 静默核对账号和家庭。同一会话已核对可复用。多连接优先明示或唯一常用家庭，同账号同家庭用权限足够的当前连接，仍不明确才问。查询、计划、改口不新增。明确补货（记上、入库、再来、照旧）整批一次 get_intake_context，已有商品一次 restock_items，含新商品整批一次 commit_intake，两者只选一个。普通授权补货不重复确认。仅在目标、件数、授权或关键差异不明时合并问一次，未知日期、余量、开封与精度留空。优先本次指定，再用已确认个人偏好，说上次、照旧时在同一次查询传 recall_previous，历史只推荐。按回执简报规格、件数、位置和差异，按本次交给手机打印，不宣称已出纸。超时用原键查 get_intake_receipt，原参数原键恢复，不重复创建。
同款多包独立实物，逐包重量进 instances，共同事实进 defaults。不从标称容量推余量或到期日。仅用户明确要求记住时 set_intake_preference。偏好不可用时不沿用。当前候选足够不另查目录，截断或冲突才补查。分类表达商品类型，先复用同款，按当前规则最具体分支扩展。越界先 propose_catalog_change，区分仅本次和长期规则，批准后核对是否已入库。不得顺带整理历史目录。更正先查原回执。服务端仍校验权限、版本及必要审批，冲突须重读。
写已有对象传 expected_revisions，成功后采用 affected_objects.after_revision。版本变化先重读并核对原意，禁止只替换版本覆盖。IDEMPOTENCY_CONFLICT 找回原请求，不换键绕过。明确拒绝后才用新键修正。选择与推荐不授权写入。核销必须指向确定实物，不按临期日自动选取。
位置与分类分开，商品固定规格和逐包重量分开。GROUP 表达类型，SKU 表达商品。同名不保证同款。完整路径和分页用于判断候选，不造兜底分类。新顶层需一次性批准。现有模板用绑定版本，显式升级保留完整值。product v2 的 shelf_life_days 不同于开封后天数。计划吃完日期用 ESTIMATED。`;
