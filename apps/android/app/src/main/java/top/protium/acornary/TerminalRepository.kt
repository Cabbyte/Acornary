package top.protium.acornary

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import kotlinx.coroutines.*
import kotlinx.coroutines.flow.*
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.json.*
import java.time.Instant
import java.util.UUID

data class TerminalState(
    val loading: Boolean = true, val session: SessionContext? = null, val snapshot: StockSnapshot? = null,
    val selected: StockItem? = null, val notes: List<Note> = emptyList(), val history: List<HistoryEvent> = emptyList(),
    val historyCursor: String? = null, val historyLoaded: Boolean = false,
    val syncing: Boolean = false, val busy: Boolean = false, val online: Boolean = false,
    val message: String? = null, val pending: List<PendingOperation> = emptyList(), val selectedOffline: Boolean = false,
    val authExpired: Boolean = false,
    val selectingId: String? = null, val lookupError: String? = null,
    val checkingKey: String? = null, val retryKey: String? = null,
)

class TerminalRepository(private val context: Context, private val dao: TerminalDao, val auth: TerminalAuth,
    private val onCommitted: suspend (PendingOperation) -> Unit = {},
) {
    val api = TerminalApi(auth)
    private val mutable = MutableStateFlow(TerminalState())
    val state: StateFlow<TerminalState> = mutable.asStateFlow()
    private val syncMutex = Mutex()
    private val commandMutex = Mutex()
    private val commitMutex = Mutex()
    @Volatile private var generation = 0

    fun connected(): Boolean {
        val cm = context.getSystemService(ConnectivityManager::class.java)
        return cm.getNetworkCapabilities(cm.activeNetwork)?.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) == true
    }
    fun message(value: String?) { mutable.update { it.copy(message = value) } }
    suspend fun initialize() {
        withContext(Dispatchers.IO) {
            if (!auth.hasCredentials()) { dao.clear(); mutable.value = TerminalState(loading = false, online = connected()); return@withContext }
            val session = dao.get("session")?.json?.let { runCatching { wire.decodeFromString<SessionContext>(it) }.getOrNull() }
            val snapshot = session?.let { dao.get("${it.scope}:snapshot")?.json?.let { json -> runCatching { wire.decodeFromString<StockSnapshot>(json) }.getOrNull() } }
            mutable.value = TerminalState(loading = false, session = session, snapshot = snapshot, online = connected(), pending = session?.let { dao.pending(it.scope) } ?: emptyList())
        }
    }
    suspend fun refresh(): Boolean = syncMutex.withLock {
        if (!auth.hasCredentials()) return@withLock false
        if (!connected()) { mutable.update { it.copy(online = false) }; return@withLock false }
        val epoch = generation
        val started = android.os.SystemClock.elapsedRealtime()
        var succeeded = false
        mutable.update { it.copy(syncing = true, online = true) }
        try {
            withTimeout(30_000) {
                val session = wire.decodeFromString<SessionContext>(api.get("/context"))
                val snapshot = wire.decodeFromString<StockSnapshot>(api.get("/snapshot"))
                require(snapshot.version == 1 && snapshot.household.id == session.household.id)
                commitMutex.withLock {
                    if (epoch != generation) return@withTimeout
                    withContext(Dispatchers.IO) {
                        val previous = mutable.value.session
                        if (previous?.scope != session.scope) clearSelection()
                        dao.snapshot(CacheEntry("session", wire.encodeToString(session), System.currentTimeMillis()),
                            CacheEntry("${session.scope}:snapshot", wire.encodeToString(snapshot), System.currentTimeMillis()), previous != null && previous.scope != session.scope)
                        mutable.update { old -> old.copy(loading = false, session = session, snapshot = snapshot, online = true, authExpired = false,
                            selected = old.selected?.let { selected -> snapshot.items.find { it.id == selected.id } ?: selected.takeIf { it.terminal } }, pending = dao.pending(session.scope)) }
                    }
                }
            }
            succeeded = epoch == generation
            succeeded
        } catch (error: Exception) {
            if (error is CancellationException && error !is TimeoutCancellationException) throw error
            if (epoch == generation) handle(error)
            false
        } finally {
            withContext(NonCancellable + Dispatchers.IO) { SyncJournal.record(context, succeeded, android.os.SystemClock.elapsedRealtime() - started) }
            if (epoch == generation) mutable.update { it.copy(syncing = false) }
        }
    }
    suspend fun select(id: String) {
        val request = Any()
        selectedRequest = request
        val epoch = generation
        val session = mutable.value.session ?: return
        mutable.update { it.copy(selectingId = id, selected = null, selectedOffline = true, lookupError = null) }
        val cached = withContext(Dispatchers.IO) { dao.get("${session.scope}:detail:$id")?.json?.let { runCatching { wire.decodeFromString<ItemDetail>(it) }.getOrNull() } }
        val item = mutable.value.snapshot?.items?.find { it.id == id } ?: cached?.item
        if (epoch != generation || selectedRequest !== request || mutable.value.session?.scope != session.scope) return
        mutable.update { it.copy(selected = item, notes = cached?.notes ?: emptyList(), history = emptyList(), historyLoaded = false, historyCursor = null, selectedOffline = true, message = null) }
        if (!connected()) {
            mutable.update { it.copy(online = false, selectingId = null, lookupError = "当前离线，联网后再核对这件物品。") }
            return
        }
        try {
            val detail = wire.decodeFromString<ItemDetail>(api.get("/items/$id"))
            require(detail.item.id == id && detail.household.id == session.household.id)
            commitMutex.withLock {
                if (epoch != generation || selectedRequest !== request || mutable.value.session?.scope != session.scope) return
                withContext(Dispatchers.IO) { dao.put(CacheEntry("${session.scope}:detail:$id", wire.encodeToString(detail), System.currentTimeMillis())) }
                if (selectedRequest === request) mutable.update { it.copy(selected = detail.item, notes = detail.notes, selectedOffline = false, online = true, selectingId = null, lookupError = null) }
            }
        } catch (error: Exception) {
            if (epoch == generation && selectedRequest === request) {
                val missing = error is ApiFailure && error.code == "NOT_FOUND"
                mutable.update { it.copy(
                    selectingId = null, selected = if (missing) null else it.selected,
                    lookupError = if (missing) "当前家庭未找到这件物品。" else "暂时无法核对这件物品，请重试。"
                ) }
                handle(error)
            }
        }
    }
    @Volatile private var selectedRequest: Any? = null
    fun clearSelection() {
        selectedRequest = null
        mutable.update { it.copy(selected = null, selectedOffline = false, selectingId = null, lookupError = null, notes = emptyList(), history = emptyList(), historyLoaded = false, historyCursor = null) }
    }
    /** Fresh read for a physical label; never fall back to cached data or change the selected item. */
    suspend fun itemForLabel(id: String, scope: String): StockItem {
        val epoch = generation
        val session = mutable.value.session
        check(session != null && session.scope == scope) { "家庭已变化，请重新选择物品。" }
        check(connected()) { "请联网核对最新资料后再打印。" }
        try {
            val detail = wire.decodeFromString<ItemDetail>(api.get("/items/$id"))
            check(epoch == generation && mutable.value.session?.scope == scope) { "家庭已变化，请重新选择物品。" }
            require(detail.item.id == id && detail.household.id == session.household.id)
            return detail.item
        } catch (error: Exception) {
            if (epoch == generation) handle(error)
            throw error
        }
    }
    suspend fun freshPrintItems(ids: List<String>, scope: String): List<StockItem> {
        val epoch = generation
        val session = mutable.value.session
        check(session != null && session.scope == scope) { "家庭已变化，请重新选择物品。" }
        check(connected()) { "请联网核对最新资料后再打印。" }
        try {
            val snapshot = wire.decodeFromString<StockSnapshot>(api.get("/snapshot"))
            check(epoch == generation && mutable.value.session?.scope == scope && snapshot.household.id == session.household.id) { "家庭已变化，请重新选择物品。" }
            val current = snapshot.items.associateBy { it.id }
            return ids.map { current[it] ?: itemForLabel(it, scope) }
        } catch (error: Exception) { if (epoch == generation) handle(error); throw error }
    }
    suspend fun history() {
        val item = mutable.value.selected ?: return
        val request = selectedRequest ?: return
        val cursor = mutable.value.historyCursor
        if (mutable.value.historyLoaded && cursor == null) return
        val epoch = generation
        try {
            val suffix = cursor?.let { "&cursor=${java.net.URLEncoder.encode(it, "UTF-8")}" } ?: ""
            val page = wire.decodeFromString<HistoryPage>(api.get("/items/${item.id}/history?limit=20$suffix"))
            if (epoch == generation && selectedRequest === request) mutable.update { it.copy(history = (it.history + page.data).distinctBy { h -> h.id }, historyCursor = page.next_cursor, historyLoaded = true) }
        } catch (error: Exception) { if (epoch == generation) handle(error) }
    }
    suspend fun command(name: String, item: StockItem, amount: String? = null, accuracy: String = "ESTIMATED", openNow: Boolean = false) = commandMutex.withLock {
        val current = mutable.value
        if (current.selected != item || !current.online || current.selectedOffline || current.busy || selectedRequest == null) {
            message("请重新核对当前物品后操作。")
            return@withLock
        }
        val session = mutable.value.session ?: return@withLock
        if (!connected()) { message("当前离线，库存操作未提交。"); return@withLock }
        if (mutable.value.pending.isNotEmpty()) { message("请先核对上一笔结果待确认的操作。"); return@withLock }
        val key = UUID.randomUUID().toString()
        val body = buildJsonObject {
            put("idempotency_key", key)
            putJsonObject("expected_revisions") { put(item.id, item.revision) }
            when (name) {
                "open_item" -> { require(item.canOpen); put("item_id", item.id); put("opened_at", Instant.now().toString()) }
                "consume_items" -> { require(item.canConsume); putJsonArray("item_ids") { add(item.id) } }
                "consume_item_content" -> {
                    require(item.canConsume)
                    val remaining = requireNotNull(item.remaining)
                    put("item_id", item.id); put("accuracy", accuracy)
                    if (openNow) {
                        require(item.opening_state=="SEALED" && item.canOpen)
                        put("opened_at", Instant.now().toString())
                    }
                    putJsonObject("amount") { put("value", validateAmount(requireNotNull(amount), remaining)); put("unit", remaining.unit) }
                }
                else -> error("不支持的操作")
            }
        }.toString()
        val operation = PendingOperation(key, session.scope, item.id, name, body, System.currentTimeMillis())
        val request = selectedRequest
        commitMutex.withLock {
            if(mutable.value.session?.scope != session.scope || request !== selectedRequest || mutable.value.selected != item) return
            withContext(Dispatchers.IO) { dao.insert(operation); mutable.update { it.copy(pending = dao.pending(session.scope)) } } }
        send(operation)
    }
    suspend fun resolve(operation: PendingOperation, retry: Boolean) = commandMutex.withLock {
        val request = selectedRequest
        val current = mutable.value
        if (current.session?.scope != operation.scope || current.pending.firstOrNull()?.key != operation.key) return@withLock
        if (retry && current.retryKey != operation.key) return@withLock
        if (!connected()) { message("联网后才能核对操作结果。"); return@withLock }
        mutable.update { it.copy(checkingKey = operation.key) }
        try {
            val result = wire.parseToJsonElement(api.get("/operations/${operation.key}")).jsonObject
            val latest = mutable.value
            if (latest.session?.scope != operation.scope || latest.pending.firstOrNull()?.key != operation.key) return@withLock
            when (result["status"]?.jsonPrimitive?.content) {
                "committed" -> { finish(operation); onCommitted(operation); refreshResult(operation,request) }
                "unknown" -> if (retry) {
                    mutable.update { it.copy(checkingKey = null, retryKey = null) }
                    send(operation)
                } else mutable.update { it.copy(retryKey = operation.key) }
                else -> mutable.update { it.copy(retryKey = null, message = "暂时无法确认结果，请稍后再核对。") }
            }
        } catch (error: Exception) { handle(error) }
        finally { mutable.update { it.copy(checkingKey = null) } }
    }
    private suspend fun refreshResult(operation: PendingOperation, request: Any?, conflict: Boolean = false) {
        val wasSelected = request != null && selectedRequest === request && mutable.value.selected?.id == operation.itemId
        refresh()
        if (mutable.value.session?.scope != operation.scope) return
        if (wasSelected && selectedRequest === request) select(operation.itemId)
        if (mutable.value.session?.scope != operation.scope) return
        if (conflict) { message("物品已更新，请核对最新余量后重新提交。"); return }
        val state = mutable.value
        val item = state.selected?.takeIf { it.id==operation.itemId && !state.selectedOffline }
        val suffix = operation.itemId.takeLast(6)
        val amount = wire.parseToJsonElement(operation.json).jsonObject["amount"]?.jsonObject
        val deducted = amount?.let { "已扣 "+it.getValue("value").jsonPrimitive.content+" "+it.getValue("unit").jsonPrimitive.content.displayUnit() } ?: "已扣减"
        message(when {
            operation.command=="consume_items" -> "$suffix · 已用完"
            operation.command=="open_item" -> "$suffix · 已开封"
            item?.terminal == true -> "$suffix · ${lifecycleLabel(item)}"
            item!=null -> "$suffix · $deducted，剩余 ${item.quantity()}"
            else -> "$suffix · $deducted，请刷新查看余量"
        })
    }
    private suspend fun send(operation: PendingOperation) {
        if (mutable.value.session?.scope != operation.scope) return
        val request = selectedRequest
        val epoch = generation
        mutable.update { it.copy(busy = true) }
        try {
            withTimeout(30_000) { api.post("/commands/${operation.command}", operation.json) }
            if (epoch != generation) return
            finish(operation); onCommitted(operation); refreshResult(operation,request)
        } catch (error: Exception) {
            if (epoch != generation) return
            if (error is ApiFailure && error.status in 400..499 && error.status !in listOf(401, 408, 429) && error.code != "TERMINAL_AUTH_INVALID") {
                finish(operation)
                if (error.code == "REVISION_CONFLICT") { refreshResult(operation,request,true) }
                else handle(error)
            } else if (error is LoginRequired || error is ApiFailure && (error.status == 401 || error.code == "TERMINAL_AUTH_INVALID")) handle(error)
            else {
                val committed = runCatching { withTimeout(10_000) {
                    wire.parseToJsonElement(api.get("/operations/${operation.key}")).jsonObject["status"]?.jsonPrimitive?.content == "committed"
                } }.getOrDefault(false)
                if (epoch != generation) return
                if (committed) { finish(operation); onCommitted(operation); refreshResult(operation,request) }
                // The pending row owns the status and the action for this request.
            }
        } finally { if (epoch == generation) mutable.update { it.copy(busy = false) } }
    }
    private suspend fun finish(operation: PendingOperation) = commitMutex.withLock {
        if (mutable.value.session?.scope == operation.scope) withContext(Dispatchers.IO) {
            dao.resolve(operation.key)
            mutable.update { it.copy(pending = dao.pending(operation.scope), retryKey = null) }
        }
    }
    suspend fun logout(revoke: Boolean = true) {
        commitMutex.withLock {
            generation++
            mutable.value = TerminalState(loading = false, online = connected())
            selectedRequest = null
            withContext(Dispatchers.IO) { dao.clear() }
        }
        if (revoke) auth.logout() else auth.clear()
    }
    private suspend fun handle(error: Exception) {
        if (error is CancellationException && error !is TimeoutCancellationException) throw error
        if (error is LoginRequired || error is ApiFailure && (error.status == 401 || error.code == "TERMINAL_AUTH_INVALID")) {
            logout(false)
            mutable.update { it.copy(authExpired = true, message = "授权已失效，请重新登录。") }
        } else if (error is ApiFailure) message(when(error.code) {
            "NOT_FOUND" -> "物品不存在或不属于当前家庭。"
            "MISSING_FACTS" -> "物品没有已知剩余量，请在电脑上补充后重试。"
            "INSUFFICIENT_CONTENT" -> "消耗量超过当前剩余量，请刷新详情后核对。"
            "UNIT_MISMATCH" -> "剩余量单位已变化，请刷新详情后重新输入。"
            "INVALID_TRANSITION" -> "物品已结束或当前生命周期不允许此操作。"
            "IDEMPOTENCY_CONFLICT" -> "此操作编号已有不同参数的提交，请核对操作历史。"
            else -> error.message
        })
        else { mutable.update { it.copy(online = connected()) }; message("暂时无法更新，仍显示上次成功同步的数据。") }
    }
}
