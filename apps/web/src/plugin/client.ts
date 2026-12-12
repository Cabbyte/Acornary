import { beginCall } from '../lib/timing.js';
import { SelectionSync } from './selection.js';
import { App } from '@modelcontextprotocol/ext-apps';
import {
  pluginEnvelopeSchema,
  pluginMetaKey,
  pluginReviewTool,
  pluginConfirmTool,
  pluginReviewMetaKey,
  pluginViewTool,
  pluginRestockTool,
  pluginWriteTool,
  pluginWriteResultSchema,
  type PluginEnvelope,
} from '../../../../packages/contracts/src/plugin.js';
import type { WriteResult } from '../../../../packages/contracts/src/web.js';
import { ApiError, messages } from '../lib/api.js';
import type { InventoryTransport, Selection } from '../lib/runtime.js';
import { schemas, type Operation } from '../../../../packages/contracts/src/index.js';
import type { ConnectionContext, SnapshotV2 } from '../../../../packages/contracts/src/read-v2.js';
import { domainErrorStatus } from '../../../../packages/contracts/src/errors.js';
import { applyHostLayout } from '../ui/viewport.js';

export class PluginClient implements InventoryTransport {
  readonly app = new App(
    { name: 'Acornary', version: '2.0.0' },
    { availableDisplayModes: ['fullscreen'] },
    { autoResize: true },
  );
  envelope?: PluginEnvelope;
  private seed?: PluginEnvelope;
  private boot?: (value: PluginEnvelope) => void;
  private ready = false;
  private generation = 0;
  private selectionSync = new SelectionSync((selection) =>
    this.app.updateModelContext(
      {
        content: [
          {
            type: 'text',
            text: selection
              ? `当前选中的松仓对象（仅为上下文，不授权修改）：${JSON.stringify(selection)}`
              : '当前没有选中的松仓对象。',
          },
        ],
        structuredContent: { selection },
      },
      { timeout: 5000 },
    ),
  );
  onChange: (envelope: PluginEnvelope) => void = () => {};
  onInvalidate: () => void = () => {};
  onPermissionError: (message: string) => void = () => {};
  onExpired: () => void = () => {};
  constructor() {
    this.app.addEventListener('toolresult', (result) => {
      if (!this.ready) {
        const parsed = pluginEnvelopeSchema.safeParse(result._meta?.[pluginMetaKey]);
        if (parsed.success) {
          this.accept(parsed.data);
          this.boot?.(parsed.data);
        }
      } else if (!result._meta?.[pluginMetaKey]) this.onInvalidate(); // Notifications are hints; never apply possibly stale snapshots.
    });
    this.app.addEventListener('hostcontextchanged', (context) => {
      applyHostLayout(context);
    });
  }
  private accept(envelope: PluginEnvelope) {
    const changed = this.envelope?.session.cache_key !== envelope.session.cache_key;
    this.envelope = envelope;
    if (changed) {
      this.generation++;
      this.seed = envelope;
      this.select(null);
    }
    this.onChange(envelope);
  }
  async connect() {
    const initial = new Promise<PluginEnvelope>((resolve) => {
      this.boot = resolve;
    });
    await this.app.connect();
    this.selectionSync.activate();
    window.addEventListener('pagehide', () => this.selectionSync.dispose(), { once: true });
    const context = this.app.getHostContext();
    applyHostLayout(context);
    if (context?.displayMode === 'inline' && context.availableDisplayModes?.includes('fullscreen'))
      await this.app.requestDisplayMode({ mode: 'fullscreen' }).catch(() => {});
    // Initial opener result is the first render. Fetch only if it was not delivered.
    const first = await Promise.race([
      initial,
      new Promise<undefined>((resolve) => setTimeout(resolve, 500)),
    ]);
    // Once fallback starts, late opener notifications cannot change its
    // generation. The in-flight authoritative read owns initialization.
    this.ready = true;
    if (!first) this.accept(await this.fetchEnvelope());
    this.seed = this.envelope;
    return this.envelope!;
  }
  private async call(name: string, input: unknown, signal?: AbortSignal) {
    const timing = beginCall('MCP_UI', name, input);
    const generation = this.generation;
    const ensureCurrent = () => {
      if (signal?.aborted || generation !== this.generation)
        throw new DOMException('Request belongs to an inactive session.', 'AbortError');
    };
    try {
      ensureCurrent();
      const result = await this.app.callServerTool(
        { name, arguments: input as Record<string, unknown> },
        { signal, timeout: 15000 },
      );
      const trace = result._meta?.['acornary/trace'] as
        { request_id?: string; server_duration_ms?: number } | undefined;
      if (trace) {
        timing.sample.request_id = trace.request_id;
        timing.sample.server_duration_ms = trace.server_duration_ms;
      }
      ensureCurrent();
      if (result.isError) {
        const error = (
          result.structuredContent as
            | {
                error?: {
                  code?: string;
                  message?: string;
                  details?: unknown;
                  request_id?: string;
                  recovery?: string;
                };
              }
            | undefined
        )?.error;
        const code = error?.code ?? 'INTERNAL_ERROR';
        throw new ApiError(
          code,
          messages[code] ?? error?.message ?? '暂时无法完成，请重试。',
          code === 'ATTACHMENT_TRANSPORT_UNSUPPORTED' ? 400 : (domainErrorStatus(code) ?? 0),
          error?.details,
          error?.request_id,
          error?.recovery,
        );
      }
      timing.sample.outcome = 'SUCCESS';
      return result;
    } catch (error) {
      timing.sample.outcome = (error as any)?.code ?? 'NETWORK';
      ensureCurrent();
      const failure =
        error instanceof ApiError
          ? error
          : /\b403\b|forbidden|insufficient.scope/i.test(String(error))
            ? new ApiError('FORBIDDEN', messages.FORBIDDEN, 403)
            : /\b401\b|unauthorized/i.test(String(error))
              ? new ApiError('UNAUTHORIZED', messages.UNAUTHORIZED, 401)
              : new ApiError('NETWORK', messages.NETWORK);
      if (failure.status === 403)
        this.onPermissionError('当前连接无权执行此操作。请核对所选家庭与读写权限。');
      if (failure.status === 401) {
        this.select(null);
        this.onExpired();
      }
      if (failure.code === 'SESSION_CHANGED') {
        this.onPermissionError('连接已变更，正在刷新。请核对家庭后重新操作。');
        this.select(null);
        this.onInvalidate();
      }
      throw failure;
    } finally {
      timing.finish(timing.sample.outcome);
    }
  }
  private async fetchEnvelope(signal?: AbortSignal) {
    const result = await this.call(pluginViewTool, {}, signal);
    const parsed = pluginEnvelopeSchema.safeParse(result._meta?.[pluginMetaKey]);
    if (!parsed.success) throw new ApiError('NETWORK', '库存响应格式不正确，请重新打开插件。');
    return parsed.data;
  }
  async snapshot(signal?: AbortSignal): Promise<SnapshotV2> {
    if (this.seed) {
      const seed = this.seed;
      this.seed = undefined;
      return seed.snapshot;
    }
    const previous = this.envelope?.session.cache_key;
    const envelope = await this.fetchEnvelope(signal);
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    this.accept(envelope);
    if (previous !== envelope.session.cache_key)
      throw new ApiError('SESSION_CHANGED', '连接账号或家庭已改变，正在重新加载。', 409);
    return envelope.snapshot;
  }
  async context(): Promise<ConnectionContext> {
    const result = await this.call('get_connection_context', {});
    return result.structuredContent as ConnectionContext;
  }
  async read<T>(name: Operation | 'get_note', input: unknown, signal?: AbortSignal): Promise<T> {
    const result = (await this.call(name, input, signal)).structuredContent;
    if (name === 'get_intake_receipt') {
      const saved = result as {
        operation_id?: string;
        receipt?: { approval_id?: string; item_count: number };
      };
      if (
        saved?.operation_id &&
        saved.receipt?.approval_id &&
        (input as { idempotency_key?: string }).idempotency_key ===
          'intake:' + saved.receipt.approval_id
      )
        this.announceIntake(saved.operation_id, saved.receipt.item_count);
    }
    return result as T;
  }
  async write(
    name: Operation,
    payload: unknown,
    household?: string,
    userId?: string,
    scope?: string,
  ): Promise<WriteResult> {
    if (
      scope !== this.envelope?.session.cache_key ||
      household !== this.envelope?.session.household_id ||
      userId !== this.envelope?.session.user_id
    )
      throw new ApiError('SESSION_CHANGED', '连接账号或家庭已改变，请重新打开操作。', 409);
    if (!this.envelope?.session.can_write)
      throw new ApiError('FORBIDDEN', '当前连接只有读取权限。', 403);
    // Reject retired draft payloads before dispatch without changing the exact
    // original request (including its idempotency key) on retries.
    if (!schemas[name].safeParse(payload).success)
      throw new ApiError('ATTRIBUTE_VALIDATION_FAILED', '操作格式已过期，请重新打开操作。', 400);
    const result = await this.call(name === 'restock_items' ? pluginRestockTool : pluginWriteTool, {
      expected_scope: scope,
      operation: name,
      input: payload,
    });
    const saved = pluginWriteResultSchema.parse(result.structuredContent);
    if ((name === 'commit_intake' || name === 'restock_items') && saved.changed) {
      const count = saved.affected_objects.filter(
        (o) => o.kind === 'ITEM' && o.before_revision === 0,
      ).length;
      this.announceIntake(saved.operation_id, count);
    }
    return saved;
  }
  private announceIntake(operation_id: string, count: number) {
    void this.app
      .updateModelContext(
        {
          content: [{ type: 'text', text: '松仓已完成入库 ' + count + ' 件。无需再次提交。' }],
          structuredContent: { committed_intake: { operation_id, item_count: count } },
        },
        { timeout: 5000 },
      )
      .catch(() => {});
  }
  async governance<T>(action: 'review' | 'confirm', input: unknown): Promise<T> {
    if (!this.envelope?.session.can_write)
      throw new ApiError('FORBIDDEN', '当前连接只有读取权限。', 403);
    const response = await this.call(action === 'review' ? pluginReviewTool : pluginConfirmTool, {
      ...(input as object),
      expected_scope: this.envelope.session.cache_key,
    });
    return (
      action === 'review' ? response._meta?.[pluginReviewMetaKey] : response.structuredContent
    ) as T;
  }
  async request<T>(url: string): Promise<T> {
    if (!/^\/api\/attachments(?:\/|$)/.test(url))
      throw new ApiError('FORBIDDEN', '此功能请在松仓网站中使用。', 403);
    throw new ApiError(
      'ATTACHMENT_TRANSPORT_UNSUPPORTED',
      '插件无法上传或下载附件，请在松仓网站中使用。',
      400,
      undefined,
      undefined,
      'USE_WEB',
    );
  }
  select(selection: Selection | null) {
    this.selectionSync.select(selection);
  }
}
