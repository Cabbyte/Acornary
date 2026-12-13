package top.protium.acornary

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle

internal fun BatchReview.preview(id: String?): BatchLabel? {
    pages.firstOrNull { it.status == "UNCERTAIN" }?.let { return it }
    val ordered = pages.filter { it.item.id in selected }
    if (busy) return pages.find { it.status == "SENDING" } ?: pages.firstOrNull { it.status == "PENDING" }
    return ordered.singleOrNull() ?: pages.find { it.item.id == id } ?: ordered.firstOrNull() ?: pages.firstOrNull()
}

internal fun BatchLabel.statusText(): String? = when (status) {
    "SENDING" -> "正在打印"
    "DONE" -> "打印机已确认"
    "CONFIRMED" -> "已核对出纸"
    "UNCERTAIN" -> "待核对出纸"
    else -> when {
        !item.canConsume -> "已结束，不可打印"
        alreadyPrinted -> "本机已打"
        else -> null
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable internal fun ColumnScope.BatchPrintPane(review:BatchReview,model:TerminalViewModel,
    journal:PrintJournal=model.printJournal,inventoryOverride:TerminalState?=null,printerSettings:()->Unit) {
    val printer by journal.printer.state.collectAsStateWithLifecycle()
    val inventory=inventoryOverride?:model.state.collectAsStateWithLifecycle().value
    var previewId by remember(review.id) {mutableStateOf<String?>(null)}
    val active=review.preview(previewId)
    val ordered=review.pages.filter { it.item.id in review.selected }
    val allSelected=ordered.isNotEmpty() && review.pages.all { !it.item.canConsume || it.status=="UNCERTAIN" || it.item.id in review.selected }
    val repeats=ordered.count { it.alreadyPrinted || it.status in listOf("DONE","CONFIRMED") }
    val completed=review.pages.count {it.status=="DONE"||it.status=="CONFIRMED"}
    val pending = review.pages.firstOrNull { it.status == "UNCERTAIN" }
    val uncertain = pending != null
    val finished=review.id!=null && completed==review.pages.size && ordered.isEmpty()
    Row(Modifier.fillMaxWidth().heightIn(min=48.dp),verticalAlignment=Alignment.CenterVertically) {
        IconButton(onClick={journal.leave()}) {AcIcon(AcGlyph.BACK,if(review.busy) "停止后续并返回" else "取消批量打印")}
        Box(Modifier.weight(1f)) {
            if (finished) CompletionLabel("已完成 $completed 张")
            else Text(if (uncertain) "核对出纸" else if (review.busy) "打印 $completed / ${review.pages.size}" else "已选 ${review.selected.size} 张",
                style = MaterialTheme.typography.titleMedium)
        }
        if(!review.busy && !uncertain) TextButton(onClick=printerSettings,enabled=!review.preparing) {
            Text((if(printer.connected) "D101 已连接 · " else "")+review.size.title+" · 浓度 "+review.density,
                style=MaterialTheme.typography.labelMedium,maxLines=1)
        }
        if(!review.busy && !uncertain && review.pages.size>1 && !finished) TextButton(onClick=journal::selectAll,enabled=!review.preparing) {Text(if(allSelected) "取消全选" else "全选")}
    }
    if(review.preparing) LinearProgressIndicator(Modifier.fillMaxWidth())
    BoxWithConstraints(Modifier.weight(1f).padding(bottom=8.dp)) {
        val left=(maxWidth*.4f).coerceIn(224.dp,320.dp).coerceAtMost(maxWidth-297.dp)
        Row(Modifier.fillMaxSize(),horizontalArrangement=Arrangement.spacedBy(8.dp)) {
            val list = androidx.compose.foundation.lazy.rememberLazyListState()
            LaunchedEffect(pending?.item?.id, review.busy, active?.item?.id) {
                if (active != null && (uncertain || review.busy)) list.scrollToItem(review.pages.indexOf(active))
            }
            LazyColumn(Modifier.width(left).fillMaxHeight(), state = list) {
                items(review.pages,key={it.item.id}) {page->
                    Surface(color=if(active?.item?.id==page.item.id) MaterialTheme.colorScheme.secondaryContainer else MaterialTheme.colorScheme.surface,shape=MaterialTheme.shapes.small,
                        modifier=Modifier.fillMaxWidth().clickable(enabled=!review.busy && !uncertain) {previewId=page.item.id}) {
                        Row(Modifier.heightIn(min=60.dp).padding(end=8.dp),verticalAlignment=Alignment.CenterVertically) {
                            Checkbox(modifier=Modifier.semantics { contentDescription="打印 ${page.item.name}，尾号 ${page.item.suffix()}" },checked=page.item.id in review.selected,onCheckedChange={journal.toggle(page.item.id)},enabled=!review.busy&&!uncertain&&!review.preparing&&page.item.canConsume&&page.status!="UNCERTAIN")
                            Column(Modifier.weight(1f).padding(vertical=6.dp)) {
                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    Text(page.item.name,Modifier.weight(1f),style=MaterialTheme.typography.titleSmall,maxLines=2,overflow=TextOverflow.Ellipsis)
                                    ItemCode(page.item.suffix())
                                }
                                page.item.expiry_date?.let { Text("${page.item.dateTitle()} $it", style = MaterialTheme.typography.labelMedium) }
                                page.statusText()?.let { status ->
                                    Text(status, style = MaterialTheme.typography.bodySmall,
                                        color = if (page.status == "UNCERTAIN") MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant)
                                }
                            }
                        }
                    }
                    HorizontalDivider()
                }
            }
            VerticalDivider()
            Column(Modifier.weight(1f).fillMaxHeight(),verticalArrangement=Arrangement.spacedBy(6.dp)) {
                val previewScroll = rememberScrollState()
                LaunchedEffect(active?.item?.id, uncertain) { previewScroll.scrollTo(0) }
                Column(Modifier.weight(1f).verticalScroll(previewScroll),verticalArrangement=Arrangement.spacedBy(8.dp)) {
                    active?.let {page->
                        val index=ordered.indexOf(page)
                        val position=when {
                            uncertain -> "第 ${review.pages.indexOf(page) + 1} 张"
                            finished -> null
                            index<0 -> "未选"
                            else -> "${index+1} / ${ordered.size}"
                        }
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text(page.item.name, Modifier.weight(1f), style = MaterialTheme.typography.titleSmall)
                            if (!uncertain) ItemCode(page.item.suffix())
                            if (position != null) Text(position, style = MaterialTheme.typography.labelMedium)
                        }
                        val bitmap=remember(page.fingerprint,review.size) {runCatching {LabelRenderer.render(LabelContent.item(page.item),review.size)}}
                        bitmap.getOrNull()?.let {LabelPreview(it)}
                        Text(page.item.locationLabel(),style=MaterialTheme.typography.bodyMedium,maxLines=2,overflow=TextOverflow.Ellipsis)
                        bitmap.exceptionOrNull()?.let {Text(it.message?:"无法生成标签",color=MaterialTheme.colorScheme.error)}
                    }
                    if(review.busy) {
                        LinearProgressIndicator(progress={((completed+printer.progress/100f)/review.pages.size.coerceAtLeast(1)).coerceIn(0f,1f)},modifier=Modifier.fillMaxWidth())
                        if (printer.stopping) Text("当前一张完成后停止",style=MaterialTheme.typography.bodySmall)
                    }
                    review.message?.let {Text(it,style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.primary)}
                    if(!uncertain && printer.uncertain&&!review.busy) {
                        Text(printer.message,color=MaterialTheme.colorScheme.error,style=MaterialTheme.typography.bodySmall)
                        OutlinedButton(onClick=journal.printer::acknowledge,shape=MaterialTheme.shapes.small) {Text("已核对纸张")}
                    }
                    if(!uncertain && !inventory.online && !finished) Text("联网后可打印",color=MaterialTheme.colorScheme.error,style=MaterialTheme.typography.bodySmall)
                }
                if (pending != null) {
                    val suffix = pending.item.suffix()
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        ItemCode(suffix)
                        Text("出纸了吗？", style = MaterialTheme.typography.titleSmall)
                    }
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        listOf(true, false).forEach { printed ->
                            val label = if (printed) "已出纸" else "未出纸，加入补打"
                            OutlinedButton(
                                onClick = { journal.acknowledge(pending.item.id, printed) },
                                enabled = !review.preparing && !review.busy,
                                contentPadding = PaddingValues(horizontal = 6.dp),
                                shape = MaterialTheme.shapes.small,
                                modifier = Modifier.weight(1f).heightIn(min = 48.dp)
                                    .semantics { contentDescription = "尾号 $suffix，$label" }
                            ) { Text(label) }
                        }
                    }
                } else if(review.busy) OutlinedButton(onClick=journal.printer::requestStop,enabled=!printer.stopping,shape=MaterialTheme.shapes.small,modifier=Modifier.fillMaxWidth().heightIn(min=48.dp)) {Text(if(printer.stopping) "正在停止后续…" else "停止后续打印")}
                else if(finished) Button(onClick={journal.leave()},shape=MaterialTheme.shapes.small,modifier=Modifier.fillMaxWidth().heightIn(min=48.dp)) {Text("完成")}
                else if (!printer.connected) Button(onClick = printerSettings, enabled = !review.preparing,
                    shape = MaterialTheme.shapes.small, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) { Text("连接 D101") }
                else Button(onClick=journal::start,enabled=review.selected.isNotEmpty()&&!review.preparing&&printer.connected&&!printer.busy&&!printer.uncertain&&!uncertain&&inventory.online&&inventory.pending.isEmpty()&&!inventory.busy,
                    shape=MaterialTheme.shapes.small,modifier=Modifier.fillMaxWidth().heightIn(min=48.dp)) {Text(if(repeats==1&&ordered.size==1) "补打这张" else if(repeats>0) "打印 ${ordered.size} 张（含补打 $repeats 张）" else if(review.id==null) "开始打印 ${review.selected.size} 张" else "打印选中的 ${review.selected.size} 张")}
            }
        }
    }
}
