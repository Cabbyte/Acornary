package top.protium.acornary

import android.content.Intent
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import android.view.WindowManager
import android.net.Uri
import android.os.SystemClock
import androidx.compose.foundation.clickable
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.Image
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.border
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.sp
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.core.view.WindowCompat
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.currentStateAsState
import androidx.lifecycle.Lifecycle
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter

fun friendlyDate(value: String?, timezone: String? = null): String = value?.let {
    runCatching { Instant.parse(it).atZone(ZoneId.of(timezone ?: ZoneId.systemDefault().id)).format(DateTimeFormatter.ofPattern("M月d日 HH:mm")) }.getOrDefault(it)
} ?: "尚未同步"
fun lifecycleLabel(item: StockItem) = if (item.is_container) "容器" else if (item.terminal) when(item.state) { "CONSUMED" -> "已用完"; "DISPOSED" -> "已丢弃"; "LOST" -> "已丢失"; "ARCHIVED" -> "已归档"; else -> "已结束" } else if (item.opening_state == "OPENED" || item.opened_at != null) "已开封" else if (item.opening_state == "SEALED") "未开封" else "开封状态未记录"

fun historyLabel(value: String) = mapOf("CREATE" to "创建", "UPDATE" to "更新", "EDIT" to "编辑", "MOVE" to "移动", "OPEN" to "开封", "CONSUME_ITEMS" to "整件消耗", "CONSUME_CONTENT" to "部分消耗", "CORRECT" to "纠正", "ATTRIBUTE_BIND" to "添加资料", "ATTRIBUTE_UPDATE" to "更新资料", "ATTRIBUTE_REMOVE" to "移除资料", "ATTRIBUTE_UPGRADE" to "升级资料", "NOTE_CREATE" to "添加笔记", "NOTE_UPDATE" to "更新笔记")[value] ?: "更新记录"
fun changeLabel(path: String) = mapOf("display_name" to "名称", "parent_id" to "位置", "catalog_node_id" to "商品", "lifecycle.state" to "生命周期", "lifecycle.opening.state" to "开封状态", "lifecycle.opening.opened_at" to "开封时间", "lifecycle.expiry.date" to "记录日期", "lifecycle.expiry.date_kind" to "日期类型", "contents.remaining.value" to "剩余量", "contents.remaining" to "剩余量", "contents.accuracy" to "数量准确度")[path]

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun TerminalScreen(model: TerminalViewModel, activity: ComponentActivity) {
    val state by model.state.collectAsStateWithLifecycle()
    TerminalWorkspace(state,model,activity)
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun TerminalWorkspace(state:TerminalState,model:TerminalViewModel,activity:ComponentActivity) {
    // The app can use a different theme from Android's system bars.
    val lightBackground = MaterialTheme.colorScheme.background.luminance() > .5f
    LaunchedEffect(activity, lightBackground) {
        WindowCompat.getInsetsController(activity.window, activity.window.decorView).apply {
            isAppearanceLightStatusBars = lightBackground
            isAppearanceLightNavigationBars = lightBackground
        }
    }
    val prefs by model.prefs.collectAsStateWithLifecycle()
    val page by model.page.collectAsStateWithLifecycle()
    val browse by model.browse.collectAsStateWithLifecycle()
    val interaction by model.lastInteraction.collectAsStateWithLifecycle()
    val printerState by model.printer.state.collectAsStateWithLifecycle()
    val batch by model.printJournal.state.collectAsStateWithLifecycle()
    BackHandler(enabled=batch?.visible==true) {model.printJournal.leave()}
    val inventoryScroll = rememberLazyListState()
    val fromAmbient by model.fromAmbient.collectAsStateWithLifecycle()
    val settingsPage by model.settingsPage.collectAsStateWithLifecycle()
    BackHandler(enabled = batch?.visible != true && (page != 0 || browse.searching)) {
        when {
            page == 2 && settingsPage != "root" -> model.settingsPage.value = "root"
            page != 0 -> { if (page == 1) model.repo.clearSelection(); model.page.value = 0 }
            else -> model.browse.value = browse.copy(query = "", searching = false)
        }
    }
    val detailScroll = remember(state.selected?.id) { androidx.compose.foundation.ScrollState(0) }
    var printerSettings by remember { mutableStateOf(false) }
    var filters by remember { mutableStateOf(false) }
    var scannedId by remember(state.session?.scope) { mutableStateOf<String?>(null) }
    fun resetScanner() { scannedId=null; model.repo.clearSelection() }
    var scanning by remember { mutableStateOf(false) }
    var editing by remember { mutableStateOf(false) }
    var inputAwake by remember { mutableStateOf(false) }
    var submissionAwake by remember { mutableStateOf(false) }
    val lifecycle by LocalLifecycleOwner.current.lifecycle.currentStateAsState()
    val inputActive = editing || WindowInsets.isImeVisible
    val scope = rememberCoroutineScope()
    val snackbar = remember { SnackbarHostState() }
    LaunchedEffect(inputActive, interaction) {
        inputAwake = inputActive
        if (inputActive) { delay((300_000 - (SystemClock.elapsedRealtime() - interaction)).coerceAtLeast(0)); inputAwake = false }
    }
    LaunchedEffect(state.busy) { submissionAwake = state.busy; if (state.busy) { delay(30_000); submissionAwake = false } }
    val keep = lifecycle.isAtLeast(Lifecycle.State.RESUMED) && (submissionAwake || scanning || inputAwake || (printerState.busy && !printerState.automaticConnection) || printerState.scanning || batch?.busy == true || batch?.preparing == true)
    DisposableEffect(keep) {
        if(keep) activity.window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) else activity.window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        onDispose { activity.window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) }
    }
    LaunchedEffect(state.message) { state.message?.let { snackbar.showSnackbar(it); model.repo.message(null) } }
    fun navigate(index: Int) { model.printJournal.leave { if(index==1||page==1) resetScanner(); model.page.value = index; if (index == 2) model.settingsPage.value = "root" } }
    fun login(switch: Boolean = false) { scope.launch {
        try { if (switch) model.repo.logout(); model.repo.auth.begin(activity, switch) }
        catch (_: Exception) { model.repo.message("无法打开登录页面，请检查网络及浏览器。") }
    } }
    fun printItem(item: StockItem) { model.printJournal.open(listOf(item), LabelSize.from(prefs.labelSize), prefs.printDensity, forceSingle = true) }
    LaunchedEffect(fromAmbient, state.loading, state.session, prefs.ambientMode, prefs.loaded) {
        if (fromAmbient && !state.loading && prefs.loaded) {
            model.fromAmbient.value = false
            if (prefs.enabled && prefs.ambientMode in setOf("details", "counts") && state.session != null && page == 0 &&
                batch?.visible != true && state.pending.isEmpty() && !state.busy && state.selected == null &&
                browse == BrowseState() && !filters && !printerSettings && !editing) {
                model.browse.value = BrowseState(filter = InventoryFilter.URGENT)
            }
        }
    }
    val visible = remember(state.snapshot, state.session, browse) { visibleInventory(state, browse) }
    // A landscape IME on Pixel 3 leaves about 97 dp. Keep the field composed across the
    // resize so typing continues while the result list moves alongside it.
    var availableHeight by remember { mutableIntStateOf(Int.MAX_VALUE) }
    val compactSearch = page == 0 && browse.searching && state.session != null && !editing &&
        batch?.visible != true && availableHeight < with(LocalDensity.current) { 200.dp.roundToPx() }
    Scaffold(snackbarHost = { SnackbarHost(snackbar) }) { padding ->
        Row(Modifier.fillMaxSize().padding(padding).consumeWindowInsets(padding).safeDrawingPadding().imePadding()
            .onSizeChanged { availableHeight = it.height }) {
            if (!compactSearch) Surface(color = MaterialTheme.colorScheme.background) {
                Column(Modifier.width(56.dp).fillMaxHeight(), horizontalAlignment = Alignment.CenterHorizontally) {
                    Image(painterResource(R.drawable.ac_brand), "松仓", Modifier.padding(top=12.dp,bottom=8.dp).size(24.dp))
                    CompactNavigation("物品", AcGlyph.ITEMS, page == 0 && batch?.visible != true) { navigate(0) }
                    CompactNavigation("扫码", AcGlyph.SCAN, page == 1 && batch?.visible != true) { navigate(1) }
                    Spacer(Modifier.weight(1f))
                    CompactNavigation("设置", AcGlyph.SETTINGS, page == 2 && batch?.visible != true) { navigate(2) }
                }
            }
            if (!compactSearch) VerticalDivider()
            Column(Modifier.weight(1f).fillMaxHeight().background(MaterialTheme.colorScheme.surface).padding(horizontal=8.dp)) {
                val review = batch
                if (review?.visible == true) {
                    BatchPrintPane(review, model) { printerSettings = true }
                } else {
                    if (page != 2) Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(if (compactSearch) .46f else 1f)) {
                            BrowseToolbar(page, state, browse, model, compactSearch, { filters = true }, {
                                model.printJournal.open(visible, LabelSize.from(prefs.labelSize), prefs.printDensity, selection=emptySet())
                            })
                            if (compactSearch && availableHeight >= with(LocalDensity.current) { 52.dp.toPx() + 20.sp.toPx() }) {
                                val period = if (browse.filter == InventoryFilter.RECENT)
                                    if (browse.days == 1) "今天" else "近 ${browse.days} 天" else browse.filter.title
                                val status = when {
                                    state.pending.isNotEmpty() -> "操作待核对"
                                    !state.online -> "离线"
                                    SyncScheduler.isStale(activity, state.snapshot?.synced_at) -> "待更新"
                                    else -> ""
                                }
                                val scopeText = browse.scopeText(state.snapshot?.items.orEmpty())
                                Text(listOf(status, period, "${visible.size} 件", scopeText).filter { it.isNotBlank() }.joinToString(" · "),
                                    Modifier.padding(start = 48.dp, end = 8.dp), style = MaterialTheme.typography.bodySmall,
                                    maxLines = 1, overflow = TextOverflow.Ellipsis,
                                    color = if (status.isEmpty()) MaterialTheme.colorScheme.onSurfaceVariant else MaterialTheme.colorScheme.tertiary)
                            }
                        }
                        if (compactSearch) {
                            VerticalDivider()
                            Box(Modifier.weight(.54f).fillMaxHeight().padding(start = 8.dp)) {
                                CompactSearchResults(visible, browse, state, model)
                            }
                        }
                    }
                    if (compactSearch) return@Column
                    if (state.pending.isNotEmpty()) PendingStatus(state, model)
                    else if (state.session != null && !state.online) StatusLine("离线 · 上次同步 ${friendlyDate(state.snapshot?.synced_at, state.session.household.timezone)}")
                    else if (state.session != null && SyncScheduler.isStale(activity, state.snapshot?.synced_at)) StatusLine("库存数据待更新") {
                        TextButton(onClick = { model.refresh() }, enabled = !state.syncing) { Text("刷新") }
                    }
                    if (review?.id != null && review.pages.any { it.status == "PENDING" || it.status == "UNCERTAIN" }) StatusLine("上次打印批次尚未完成") {
                        TextButton(onClick = model.printJournal::show) { Text("查看") }
                    }
                    when {
                        state.loading -> Box(Modifier.fillMaxSize(),contentAlignment=Alignment.Center) { CircularProgressIndicator() }
                        page == 2 -> SettingsPane(state,prefs,model,activity,{ login(true) },{ login() },{ printerSettings = true })
                        state.session == null -> Column(Modifier.fillMaxSize(),verticalArrangement=Arrangement.Center,horizontalAlignment=Alignment.CenterHorizontally) {
                            Text(if (state.authExpired) "登录已过期" else "登录松仓，查看家庭库存", style = MaterialTheme.typography.titleLarge)
                            Text("在浏览器登录并选择这台终端使用的家庭", color = MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.padding(top = 8.dp))
                            Button(onClick = { login() },shape=MaterialTheme.shapes.small,modifier=Modifier.padding(16.dp).heightIn(min=48.dp)) {
                                Text(if (state.authExpired) "重新登录" else "登录")
                            }
                        }
                        else -> BoxWithConstraints(Modifier.weight(1f).padding(top=6.dp,bottom=8.dp)) {
                            val left = (maxWidth * .4f).coerceIn(224.dp,320.dp).coerceAtMost(maxWidth - 297.dp)
                            Row(Modifier.fillMaxSize(),horizontalArrangement=Arrangement.spacedBy(8.dp)) {
                                Box(Modifier.width(left).fillMaxHeight()) {
                                    if (page == 1) CameraPane({ scannedId=it; model.select(it) }, { scanning = it; if(it) resetScanner() }, ::resetScanner)
                                    else InventoryList(visible,state,browse,model,inventoryScroll)
                                }
                                VerticalDivider()
                                Box(Modifier.weight(1f).fillMaxHeight()) {
                                    when {
                                        page == 1 && (scannedId == null || scannedId != state.selected?.id) ->
                                            LookupStatus(scannedId, scanning, state, model) { navigate(0) }
                                        page == 0 && state.visibleDetail(visible, browse) == null -> {
                                            val hint = when {
                                                state.selectingId != null -> "正在核对物品…"
                                                visible.isEmpty() -> null
                                                state.lookupError != null -> state.lookupError
                                                else -> "选择物品或扫码"
                                            }
                                            if (hint != null) Text(hint, Modifier.align(Alignment.Center).padding(12.dp),
                                                style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                        }
                                        else -> DetailPane(state,model,::printItem,detailScroll) { editing = it }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
    if (filters) InventoryFilters(state,browse,{ model.browse.value = it },{ filters = false })
    if (printerSettings) PrinterPane(model) { printerSettings = false }
}

@Composable
private fun CompactNavigation(label: String,glyph: AcGlyph,active: Boolean,onClick:()->Unit) {
    Surface(color=if(active) MaterialTheme.colorScheme.secondaryContainer else MaterialTheme.colorScheme.background,
        shape=MaterialTheme.shapes.small,modifier=Modifier.width(56.dp).heightIn(min=56.dp).semantics { selected=active }.clickable(role=Role.Tab,onClick=onClick)) {
        Column(Modifier.padding(vertical=6.dp),horizontalAlignment=Alignment.CenterHorizontally,verticalArrangement=Arrangement.spacedBy(2.dp)) {
            AcIcon(glyph);Text(label,style=MaterialTheme.typography.labelSmall)
        }
    }
}
@Composable internal fun StatusLine(text:String,content:@Composable RowScope.()->Unit = {}) {
    Row(Modifier.fillMaxWidth().heightIn(min=32.dp),verticalAlignment=Alignment.CenterVertically) {
        Text(text,Modifier.weight(1f),style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.tertiary)
        content()
    }
}
@Composable
private fun BrowseToolbar(page:Int,state:TerminalState,browse:BrowseState,model:TerminalViewModel,compact:Boolean,filters:()->Unit,batch:()->Unit) {
    var more by remember { mutableStateOf(false) }
    val keyboard = LocalSoftwareKeyboardController.current
    val focusManager = LocalFocusManager.current
    fun hideKeyboard() { focusManager.clearFocus(); keyboard?.hide() }
    val focus = remember { FocusRequester() }
    Row(Modifier.fillMaxWidth().heightIn(min=48.dp),verticalAlignment=Alignment.CenterVertically) {
        if (page == 0 && state.session != null) {
            if (browse.searching) {
                IconButton(onClick={ model.browse.value=browse.copy(query="",searching=false);keyboard?.hide() }) { AcIcon(AcGlyph.BACK,"退出搜索") }
                BasicTextField(value=browse.query,onValueChange={ model.browse.value=browse.copy(query=it);model.interact() },singleLine=true,
                    textStyle=MaterialTheme.typography.bodyMedium.copy(color=MaterialTheme.colorScheme.onSurface),
                    keyboardOptions=KeyboardOptions(imeAction=ImeAction.Search),keyboardActions=KeyboardActions(onSearch={hideKeyboard()}),
                    modifier=Modifier.weight(1f).heightIn(min=48.dp).focusRequester(focus).testTag("inventory-search"),
                    decorationBox={ inner -> Box(Modifier.fillMaxWidth().padding(vertical=12.dp),contentAlignment=Alignment.CenterStart) { if(browse.query.isEmpty()) Text(if (compact) "搜索物品" else "搜索名称、品牌、规格", maxLines = 1, overflow = TextOverflow.Ellipsis, color=MaterialTheme.colorScheme.onSurfaceVariant);inner() } })
                IconButton(onClick={model.browse.value=browse.copy(query="")}) {AcIcon(AcGlyph.CLOSE,"清除搜索")}
                LaunchedEffect(Unit) {focus.requestFocus()}
                if (compact) {
                    TextButton(onClick = ::hideKeyboard, modifier = Modifier.heightIn(min = 48.dp),
                        contentPadding = PaddingValues(horizontal = 8.dp)) { Text("收起键盘", maxLines = 1) }
                    return@Row
                }
            } else {
                InventoryFilter.entries.forEach { option ->
                    val active = browse.filter == option
                    Box(Modifier.widthIn(min = 58.dp).heightIn(min = 48.dp)
                        .selectable(active, role = Role.Tab) { model.browse.value = browse.copy(filter = option) },
                        contentAlignment = Alignment.Center) {
                        Text(option.title, style = if (active) MaterialTheme.typography.titleSmall else MaterialTheme.typography.bodyMedium,
                            color = if (active) MaterialTheme.colorScheme.secondary else MaterialTheme.colorScheme.onSurfaceVariant)
                        if (active) Spacer(Modifier.align(Alignment.BottomCenter).width(28.dp).height(3.dp)
                            .background(MaterialTheme.colorScheme.primary, RoundedCornerShape(2.dp)))
                    }
                }
                Spacer(Modifier.weight(1f))
                IconButton(onClick={model.browse.value=browse.copy(searching=true)}) {AcIcon(AcGlyph.SEARCH,"搜索物品")}
            }
            val scoped = browse.location != null || browse.opening != 0 ||
                (browse.filter == InventoryFilter.RECENT && browse.days != 7)
            IconButton(onClick = filters, colors = if (scoped) IconButtonDefaults.filledTonalIconButtonColors()
                else IconButtonDefaults.iconButtonColors()) { AcIcon(AcGlyph.FILTER, "筛选物品") }
            IconButton(onClick=batch,enabled=state.snapshot!=null && !state.busy && visibleInventory(state,browse).any {it.canConsume}) {AcIcon(AcGlyph.SELECT,"批量打印当前结果")}
        } else { Text(if(page==1) "扫码" else "松仓",Modifier.weight(1f),style=MaterialTheme.typography.titleLarge) }
        Box {
            IconButton(onClick={more=true}) { AcIcon(AcGlyph.MORE,"更多选项") }
            DropdownMenu(expanded=more,onDismissRequest={more=false}) {
                DropdownMenuItem(text={Text("刷新库存")},enabled=state.session!=null&&!state.syncing,onClick={more=false;model.refresh()})
                DropdownMenuItem(text={Text("设备状态")},onClick={more=false;model.settingsPage.value="device";model.page.value=2})
            }
        }
    }
    if(state.syncing && !compact) LinearProgressIndicator(Modifier.fillMaxWidth().height(2.dp))
}

@Composable
private fun CompactSearchResults(items: List<StockItem>, browse: BrowseState, state: TerminalState, model: TerminalViewModel) {
    val keyboard = LocalSoftwareKeyboardController.current
    val focus = LocalFocusManager.current
    if (items.isEmpty()) {
        val expand = browse.filter != InventoryFilter.ALL || browse.location != null || browse.opening != 0
        Row(Modifier.fillMaxSize(), verticalAlignment = Alignment.CenterVertically) {
            Text("没有符合条件的物品", Modifier.weight(1f), style = MaterialTheme.typography.bodyMedium)
            TextButton(onClick = {
                model.browse.value = BrowseState(filter = InventoryFilter.ALL, searching = true,
                    query = if (expand) browse.query else "")
            }, modifier = Modifier.heightIn(min = 48.dp)) {
                Text(if (expand) "在全部物品中搜索" else "重新输入")
            }
        }
        return
    }
    val scroll = rememberLazyListState()
    LaunchedEffect(browse) { scroll.scrollToItem(0) }
    LazyColumn(Modifier.fillMaxSize().testTag("keyboard-results"), state = scroll) {
        items(items, key = { it.id }) { item ->
            val current = item.id == state.selected?.id
            Surface(color = if (current) MaterialTheme.colorScheme.secondaryContainer else MaterialTheme.colorScheme.surface,
                shape = MaterialTheme.shapes.small,
                modifier = Modifier.fillMaxWidth().testTag("keyboard-result-${item.id}")
                    .semantics { selected = current }.clickable {
                        focus.clearFocus()
                        keyboard?.hide()
                        if (item.is_container) model.browse.value = browse.copy(location = item.id, query = "", searching = false)
                        model.select(item.id)
                    }) {
                Column(Modifier.heightIn(min = 48.dp).padding(horizontal = 8.dp), verticalArrangement = Arrangement.Center) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(if (item.is_container) item.placePath() else item.name, Modifier.weight(1f),
                            style = MaterialTheme.typography.titleSmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        ItemCode(item.suffix(), Modifier.padding(start = 8.dp))
                    }
                    Text(if (item.is_container) "查看位置" else "${item.quantity()} · ${item.locationLabel()}",
                        style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
            HorizontalDivider()
        }
    }
}

@Composable
private fun InventoryList(items:List<StockItem>,state:TerminalState,browse:BrowseState,model:TerminalViewModel,scroll:androidx.compose.foundation.lazy.LazyListState) {
    val focus = LocalFocusManager.current
    val keyboard = LocalSoftwareKeyboardController.current
    val timezone=state.session!!.household.timezone
    val prefs by model.prefs.collectAsStateWithLifecycle()
    val size=LabelSize.from(prefs.labelSize)
    val printed by produceState<Set<String>?>(null,state.session.scope,state.snapshot?.synced_at,size) {
        value=runCatching { model.printJournal.printedFingerprints(state.session.scope) }.getOrNull()
    }
    val batches=remember(state.snapshot) {state.snapshot?.printableBatches().orEmpty()}
    var history by remember {mutableStateOf(false)}
    var batchId by remember(batches.firstOrNull()?.first?.operation_id) {mutableStateOf<String?>(null)}
    val latest=batches.find {it.first.operation_id==batchId} ?: batches.firstOrNull()
    fun alreadyPrinted(item:StockItem)=printed?.let {it.isNotEmpty() && printFingerprint(item,size) in it}==true
    // Align a restored selection with the detail pane once. Never snap back on manual scroll or sync.
    var lastBrowse by remember { mutableStateOf(browse) }
    LaunchedEffect(browse, state.selected?.id) {
        val scopeChanged = lastBrowse != browse
        lastBrowse = browse
        val index = state.selected?.let { selected -> items.indexOfFirst { it.id == selected.id } } ?: -1
        if (scopeChanged) {
            scroll.scrollToItem(0)
        } else if (index >= 0) {
            val layout = scroll.layoutInfo
            val row = layout.visibleItemsInfo.firstOrNull { it.key == state.selected?.id }
            if (row == null || row.offset < layout.viewportStartOffset || row.offset + row.size > layout.viewportEndOffset) {
                scroll.scrollToItem(index)
            }
        }
    }
    Column(Modifier.fillMaxSize()) {
        if(latest!=null && browse.filter==InventoryFilter.RECENT && !browse.searching && browse.query.isBlank() && browse.location==null && browse.opening==0) {
            val (receipt,itemsInBatch)=latest
            val done=itemsInBatch.count(::alreadyPrinted)
            val left=itemsInBatch.size-done
            OutlinedButton(
                onClick={model.printJournal.open(itemsInBatch,size,prefs.printDensity)},
                enabled=!state.busy, shape=MaterialTheme.shapes.small,
                contentPadding=PaddingValues(horizontal=8.dp,vertical=4.dp),modifier=Modifier.fillMaxWidth().heightIn(min=48.dp)
            ) {
                Column(Modifier.weight(1f)) {
                    Text("本批 ${itemsInBatch.size} 件 · ${itemsInBatch.first().name}${if(itemsInBatch.map {it.name}.distinct().size>1) "等" else ""}",
                        style=MaterialTheme.typography.labelMedium,maxLines=1,overflow=TextOverflow.Ellipsis)
                    Text(if(printed==null) "查看本次入库" else if(done==0) "查看并打印 $left 张" else if(left==0) "本机已打完 · 查看或补打" else "本机已打 $done · 继续打印 $left 张",
                        style=MaterialTheme.typography.bodySmall)
                }
                AcIcon(AcGlyph.PRINT)
            }
            Box {
                if(batches.size==1) Text("入库 · "+friendlyDate(receipt.created_at,timezone),style=MaterialTheme.typography.bodySmall,modifier=Modifier.padding(top=4.dp))
                else TextButton(onClick={history=true},contentPadding=PaddingValues(0.dp)) {
                    Text("入库 · "+friendlyDate(receipt.created_at,timezone),style=MaterialTheme.typography.bodySmall)
                    if(batches.size>1) AcIcon(AcGlyph.DOWN,"切换入库批次")
                }
                DropdownMenu(expanded=history,onDismissRequest={history=false}) {
                    batches.forEach { (entry,group) ->
                        DropdownMenuItem(text={Text(friendlyDate(entry.created_at,timezone)+" · "+group.first().name+" "+group.size+" 件 · "+entry.operation_id.takeLast(6))},
                            onClick={batchId=entry.operation_id;history=false})
                    }
                }
            }
        }
        val qualifier=when(browse.filter) {InventoryFilter.RECENT->"${if(browse.days==1) "今天" else "近 ${browse.days} 天"} · ${items.size} 件";InventoryFilter.URGENT->"未来 7 天及已过提醒日 · ${items.size} 件";else->"${items.size} 件"}
        val scopeText = browse.scopeText(state.snapshot?.items.orEmpty())
        if (scopeText.isNotEmpty()) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Text("$scopeText · $qualifier", Modifier.weight(1f), style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.secondary, maxLines = 2, overflow = TextOverflow.Ellipsis)
                IconButton(onClick = { model.browse.value = browse.copy(location = null, opening = 0) }) {
                    AcIcon(AcGlyph.CLOSE, "清除位置和开封筛选")
                }
            }
        } else Text(qualifier,style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant,modifier=Modifier.padding(vertical=4.dp))
        if(items.isEmpty()) {
            val missing=browse.filter==InventoryFilter.RECENT && state.snapshot?.items?.any {it.canConsume && it.label_updated_at==null}==true
            Column(Modifier.fillMaxWidth().padding(top=16.dp),verticalArrangement=Arrangement.spacedBy(8.dp)) {
                Text(if(missing) "同步后可查看最近变化" else "没有符合条件的物品",style=MaterialTheme.typography.bodyMedium)
                val expand = browse.query.isNotBlank() && (browse.filter != InventoryFilter.ALL || scopeText.isNotEmpty())
                TextButton(onClick = {
                    model.browse.value = BrowseState(filter = InventoryFilter.ALL,
                        query = if (expand) browse.query else "", searching = expand)
                }) { Text(if (expand) "在全部物品中搜索" else if (browse.query.isNotBlank()) "清除搜索" else "查看全部") }
            }
        }
        LazyColumn(state=scroll,modifier=Modifier.weight(1f).testTag("inventory-list")) {
            items(items,key={it.id}) { item ->
                val selected=state.selected?.id==item.id
                Surface(color=if(selected) MaterialTheme.colorScheme.secondaryContainer else MaterialTheme.colorScheme.surface,shape=MaterialTheme.shapes.small,
                    modifier=Modifier.fillMaxWidth().clickable {
                        if (browse.searching) { focus.clearFocus(); keyboard?.hide() }
                        if (item.is_container) model.browse.value = browse.copy(location = item.id, query = "", searching = false)
                        model.select(item.id)
                    }.semantics { this.selected=selected }) {
                    Row(Modifier.heightIn(min=60.dp).padding(horizontal=8.dp,vertical=8.dp),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(8.dp)) {
                        Column(Modifier.weight(1f),verticalArrangement=Arrangement.spacedBy(2.dp)) {
                            Text(if (item.is_container) item.placePath() else item.name,style=MaterialTheme.typography.titleSmall,maxLines=2,overflow=TextOverflow.Ellipsis)
                            if (!item.is_container) {
                                val date = if (browse.filter == InventoryFilter.URGENT) item.reminderTitle() else
                                    item.expiry_date?.let { "${item.dateTitle()} ${it.shortDate(timezone)}" }
                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    ItemCode(item.suffix())
                                    val meta = listOfNotNull(date, if (alreadyPrinted(item)) "已打" else null)
                                    if (meta.isNotEmpty()) Text(meta.joinToString(" · "), style = MaterialTheme.typography.labelSmall)
                                }
                            }
                            Text(if(item.is_container) "查看位置" else "${item.quantity()} · ${item.locationLabel().substringAfter(" / ")}",
                                style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant,maxLines=1,overflow=TextOverflow.Ellipsis)
                        }
                        Text(when(browse.filter) {InventoryFilter.RECENT->recentLabel(item,timezone);InventoryFilter.URGENT->item.reminder.date?.shortDate(timezone) ?: "未记录";else->lifecycleLabel(item)},
                            style=MaterialTheme.typography.bodySmall,color=if(selected) MaterialTheme.colorScheme.onSecondaryContainer else if(browse.filter==InventoryFilter.URGENT) MaterialTheme.colorScheme.tertiary else MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier=Modifier.widthIn(max=76.dp),maxLines=2,overflow=TextOverflow.Ellipsis)
                    }
                }
                HorizontalDivider(color=MaterialTheme.colorScheme.outlineVariant)
            }
        }
    }
}
