package top.protium.acornary

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.selection.toggleable
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.error
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import kotlinx.coroutines.launch

@Composable
internal fun DetailPane(state:TerminalState,model:TerminalViewModel,onPrint:((StockItem)->Unit)?=null,
    scroll:ScrollState?=null,editing:(Boolean)->Unit) {
    val item=state.selected
    var consuming by remember(item?.id) {mutableStateOf(false)}
    var notes by rememberSaveable(item?.id) {mutableStateOf(false)}
    var history by rememberSaveable(item?.id) {mutableStateOf(false)}
    var loading by remember(item?.id) {mutableStateOf(false)}
    val scope=rememberCoroutineScope()
    DisposableEffect(consuming) {editing(consuming);onDispose {editing(false)}}
    if(item==null) {Box(Modifier.fillMaxSize(),contentAlignment=Alignment.Center) {Text("选择或扫描一个物品",style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant)};return}
    val timezone=state.session?.household?.timezone
    val enabled=state.online&&!state.busy&&state.pending.isEmpty()&&!state.selectedOffline
    val scrolling=scroll?:rememberScrollState()
    Column(Modifier.fillMaxSize()) {
        Column(Modifier.weight(1f).verticalScroll(scrolling),verticalArrangement=Arrangement.spacedBy(6.dp)) {
            Row(verticalAlignment=Alignment.CenterVertically) {
                Text(item.name,Modifier.weight(1f),style=MaterialTheme.typography.titleLarge,maxLines=2,overflow=TextOverflow.Ellipsis)
                SelectionContainer { ItemCode(item.suffix(), Modifier.padding(start = 8.dp)) }
                if(onPrint!=null && item.canConsume) IconButton(onClick={onPrint(item)},enabled=state.session!=null&&!state.busy) {AcIcon(AcGlyph.PRINT,"打印标签")}
            }
            if(item.brand.isNotBlank()||item.specification.isNotBlank()) Text("${item.brand} ${item.specification}".trim(),color=MaterialTheme.colorScheme.onSurfaceVariant)
            Text(item.locationLabel(), color = MaterialTheme.colorScheme.onSurfaceVariant)
            when {
                item.terminal && item.state == "CONSUMED" -> CompletionLabel(lifecycleLabel(item))
                item.terminal || item.is_container -> Text(lifecycleLabel(item), style = MaterialTheme.typography.titleMedium)
                else -> Text("${item.quantity()} · ${lifecycleLabel(item)}", style = MaterialTheme.typography.titleMedium)
            }
            if (state.selectedOffline) {
                if (state.selectingId == item.id) Text("正在核对物品…", style = MaterialTheme.typography.bodySmall)
                else TextButton(onClick = { model.select(item.id) }) { Text("缓存 · 重新核对") }
            }
            if(item.reminder.date!=null && item.reminder.date!=item.expiry_date) Text("${item.reminderTitle()} ${item.reminder.date}", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.tertiary)
            item.expiry_date?.let { Text("${item.dateTitle()} $it", style = MaterialTheme.typography.bodyMedium) }
            if(item.opened_at!=null) Text("${friendlyDate(item.opened_at,timezone)} 开封${item.after_opening_days?.let { " · 开封后 $it 天" } ?: ""}",style=MaterialTheme.typography.bodySmall)
            else item.after_opening_days?.let {Text("开封后保质期 $it 天",style=MaterialTheme.typography.bodySmall)}
            if(state.notes.isNotEmpty()) {
                HorizontalDivider()
                TextButton(onClick = { notes = !notes }, modifier = Modifier.fillMaxWidth().semantics {
                    stateDescription = if (notes) "已展开" else "已折叠"
                }) {
                    Text("笔记 · ${state.notes.size}", Modifier.weight(1f))
                    AcIcon(AcGlyph.DOWN, modifier = Modifier.rotate(if (notes) 180f else 0f))
                }
                if(notes) state.notes.forEach {note->note.title?.let {Text(it,style=MaterialTheme.typography.titleSmall)};Text(note.body)}
            }
            HorizontalDivider()
            fun fetchHistory() = scope.launch { loading = true; model.history().join(); loading = false }
            TextButton(onClick = {
                history = !history
                if (history && !state.historyLoaded && !loading && state.online) fetchHistory()
            }, modifier = Modifier.fillMaxWidth().semantics { stateDescription = if (history) "已展开" else "已折叠" }) {
                Text("操作历史",Modifier.weight(1f))
                AcIcon(AcGlyph.DOWN, modifier = Modifier.rotate(if (history) 180f else 0f))
            }
            if(history) {
                if(loading) LinearProgressIndicator(Modifier.fillMaxWidth())
                if (!loading && !state.historyLoaded) {
                    TextButton(onClick = { fetchHistory() }, enabled = state.online) {
                        Text(if (state.online) "重新加载历史" else "联网后可加载历史")
                    }
                }
                if(state.historyLoaded&&state.history.isEmpty()) Text("暂无操作历史",style=MaterialTheme.typography.bodySmall)
                state.history.forEach {event->
                    Text("${friendlyDate(event.occurred_at,timezone)} · ${historyLabel(event.event_type)}",style=MaterialTheme.typography.labelMedium)
                    event.changes.map { it.summary(timezone, state.snapshot?.items.orEmpty()) }.distinct().forEach {
                        Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
                if(state.historyCursor!=null) TextButton(onClick={scope.launch {loading=true;model.history().join();loading=false}},enabled=state.online&&!loading) {Text("加载更多")}
            }
        }
        if(item.canConsume) {
            HorizontalDivider()
            Row(Modifier.fillMaxWidth().padding(top=4.dp),horizontalArrangement=Arrangement.spacedBy(8.dp)) {
                if(item.canOpen) OutlinedButton(onClick={model.command("open_item",item)},enabled=enabled,shape=MaterialTheme.shapes.small,modifier=Modifier.heightIn(min=48.dp)) {Text("开封")}
                Button(onClick={consuming=true},enabled=enabled,shape=MaterialTheme.shapes.small,modifier=Modifier.weight(1f).heightIn(min=48.dp)) {Text("消耗")}
            }
        }
    }
    if(consuming) ConsumptionPanel(item,state,model,{consuming=false})
}

@Composable
private fun ConsumptionPanel(item:StockItem,state:TerminalState,model:TerminalViewModel,dismiss:()->Unit) {
    val prefs by model.prefs.collectAsStateWithLifecycle()
    val scope = state.session?.scope ?: return
    val key = item.draftPrefix(scope)
    val saved = prefs.draft.takeIf { it.startsWith(key) }?.removePrefix(key)
    var amount by rememberSaveable(key) { mutableStateOf(saved?.substringAfter('|').orEmpty()) }
    var revision by rememberSaveable(key) { mutableStateOf(saved?.substringBefore('|')?.toIntOrNull() ?: item.revision) }
    val needsReview = revision != item.revision && amount.isNotBlank()
    val enabled=state.online&&!state.busy&&state.pending.isEmpty()&&!state.selectedOffline
    val remaining=item.remaining
    var openNow by remember(item.id,item.revision) {mutableStateOf(false)}
    val partial=remaining!=null&&java.math.BigDecimal(remaining.value).signum()>0
    val mayOpen=partial && item.opening_state=="SEALED" && item.canOpen
    val preview=if(partial && amount.isNotBlank() && !needsReview) runCatching {
        val value=validateAmount(amount,remaining!!)
        java.math.BigDecimal(remaining.value).subtract(java.math.BigDecimal(value)).stripTrailingZeros().toPlainString()
    } else null
    val after = preview?.getOrNull()
    val balance = item.consumptionBalance(after)
    val issue = if (needsReview) "余量已更新，请重新输入" else preview?.exceptionOrNull()?.message
    @Composable fun PartialSubmit(modifier:Modifier) {
        Button(onClick={
            model.command("consume_item_content", item, validateAmount(amount, remaining!!), mayOpen && openNow)
            dismiss()
        }, enabled = enabled && after != null && !needsReview, shape = MaterialTheme.shapes.small,
            contentPadding = PaddingValues(horizontal = 6.dp), modifier = modifier.heightIn(min = 48.dp)) {
            Text(if (after == "0") "确认整件用完" else "记录消耗", maxLines = 2)
        }
    }
    @Composable fun WholeSubmit(modifier:Modifier) {
        OutlinedButton(onClick={model.command("consume_items",item);dismiss()},enabled=enabled&&(!partial||amount.isBlank()),shape=MaterialTheme.shapes.small,
            contentPadding=PaddingValues(horizontal=8.dp),modifier=modifier.heightIn(min=48.dp)) {Text("整件用完",maxLines=1)}
    }
    androidx.compose.ui.window.Dialog(onDismissRequest=dismiss,
        properties=androidx.compose.ui.window.DialogProperties(usePlatformDefaultWidth=false,decorFitsSystemWindows=false)) {
        BoxWithConstraints(Modifier.fillMaxSize().safeDrawingPadding().imePadding(),contentAlignment=Alignment.Center) {
            val compact=maxHeight<132.dp
            Surface(Modifier.widthIn(max=740.dp).fillMaxWidth(.96f),shape=MaterialTheme.shapes.medium) {
                Row(Modifier.padding(8.dp),horizontalArrangement=Arrangement.spacedBy(8.dp),verticalAlignment=Alignment.CenterVertically) {
                    Column(Modifier.weight(1f).heightIn(max=if(compact)72.dp else 128.dp).verticalScroll(rememberScrollState()),verticalArrangement=Arrangement.spacedBy(2.dp)) {
                        Row(verticalAlignment=Alignment.CenterVertically) {
                            Text(item.name,Modifier.weight(1f),style=MaterialTheme.typography.titleSmall,maxLines=if(compact)1 else 2,overflow=TextOverflow.Ellipsis)
                            ItemCode(item.suffix(), Modifier.padding(start = 8.dp))
                            IconButton(onClick=dismiss) {AcIcon(AcGlyph.CLOSE,"关闭消耗物品")}
                        }
                        if(compact) Text(issue ?: balance,style=MaterialTheme.typography.bodySmall, color = if (issue != null) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurface)
                        else {
                            val date = item.expiry_date?.let { item.dateTitle() + " " + it.shortDate(state.session.household.timezone) }
                            Text(listOfNotNull(date, item.locationLabel()).joinToString(" · "),style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant,maxLines=1,overflow=TextOverflow.Ellipsis)
                            Text(balance,style=MaterialTheme.typography.bodySmall)
                            if (after == "0") Text("将移出在库清单", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.tertiary)
                        }
                    }
                    if (partial) Column(Modifier.weight(1f).heightIn(max=if(compact)72.dp else 128.dp).verticalScroll(rememberScrollState())) {
                            OutlinedTextField(amount, { value ->
                                amount = value
                                revision = item.revision
                                model.interact()
                                model.preferences { it.copy(draft = item.draft(scope, value)) }
                            }, label = { Text("估计消耗量", maxLines = 1) }, singleLine = true,
                                trailingIcon = { Text(remaining!!.unit.displayUnit(), style = MaterialTheme.typography.bodyMedium) },
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal), isError = issue != null,
                                modifier = Modifier.fillMaxWidth().semantics { if (issue != null) error(issue) })
                            if (!compact && issue != null) Text(issue, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall)
                            if (mayOpen) Row(Modifier.fillMaxWidth().heightIn(min = 48.dp)
                                .toggleable(value = openNow, enabled = enabled, role = Role.Checkbox, onValueChange = { openNow = it }),
                                verticalAlignment = Alignment.CenterVertically) {
                                Checkbox(checked = openNow, onCheckedChange = null, enabled = enabled)
                                Spacer(Modifier.width(8.dp))
                                Text("同时开封", style = MaterialTheme.typography.bodySmall)
                            }
                    }
                    if(compact) Row(Modifier.width(if(partial)260.dp else 140.dp),horizontalArrangement=Arrangement.spacedBy(8.dp)) {
                        if(partial) PartialSubmit(Modifier.weight(1f))
                        WholeSubmit(Modifier.weight(1f))
                    } else Column(Modifier.width(140.dp),verticalArrangement=Arrangement.spacedBy(8.dp)) {
                        if(partial) PartialSubmit(Modifier.fillMaxWidth())
                        WholeSubmit(Modifier.fillMaxWidth())
                    }
                }
            }
        }
    }
}
