package top.protium.acornary

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp

@Composable
internal fun InventoryFilters(state: TerminalState, browse: BrowseState, change: (BrowseState) -> Unit, dismiss: () -> Unit) {
    var draft by remember(browse) { mutableStateOf(browse) }
    val places = remember(state.snapshot) { state.snapshot?.items.orEmpty().filter { it.is_container }.sortedBy { it.placePath() } }
    val count = remember(state.snapshot, draft) { visibleInventory(state, draft).size }
    AcPanel("筛选物品", dismiss) {
        Column(Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(6.dp)) {
            if (draft.filter == InventoryFilter.RECENT) {
                FilterGroup("最近范围", listOf("今天", "7 天", "30 天"), listOf(1, 7, 30).indexOf(draft.days)) {
                    draft = draft.copy(days = listOf(1, 7, 30)[it])
                }
            }
            var locations by remember { mutableStateOf(false) }
            FlowRow(horizontalArrangement = Arrangement.spacedBy(12.dp), itemVerticalAlignment = androidx.compose.ui.Alignment.CenterVertically) {
                Text("位置（含下级）", Modifier.widthIn(min = 108.dp), style = MaterialTheme.typography.titleSmall)
                Box {
                    OutlinedButton(onClick = { locations = true }, shape = MaterialTheme.shapes.small, modifier = Modifier.heightIn(min = 48.dp)) {
                        Text(places.firstOrNull { it.id == draft.location }?.placePath()
                            ?: if (draft.location == null) "全部位置" else "所选位置已变更")
                        AcIcon(AcGlyph.DOWN)
                    }
                    DropdownMenu(expanded = locations, onDismissRequest = { locations = false }) {
                        DropdownMenuItem(text = { Text("全部位置") }, onClick = { draft = draft.copy(location = null); locations = false })
                        places.forEach { item ->
                            DropdownMenuItem(text = { Text(item.placePath()) },
                                onClick = { draft = draft.copy(location = item.id); locations = false })
                        }
                    }
                }
            }
            FilterGroup("开封状态", listOf("全部", "已开封", "未开封", "未记录"), draft.opening) {
                draft = draft.copy(opening = it)
            }
        }
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            TextButton(onClick = { draft = draft.copy(days = 7, location = null, opening = 0) }) { Text("重置筛选") }
            Button(onClick = { change(draft); dismiss() }, shape = MaterialTheme.shapes.small, modifier = Modifier.heightIn(min = 48.dp)) {
                Text("查看 $count 件")
            }
        }
    }
}

@Composable private fun FilterGroup(title: String, labels: List<String>, selected: Int, choose: (Int) -> Unit) {
    FlowRow(horizontalArrangement = Arrangement.spacedBy(12.dp), itemVerticalAlignment = androidx.compose.ui.Alignment.CenterVertically) {
        Text(title, Modifier.widthIn(min = 108.dp), style = MaterialTheme.typography.titleSmall)
        labels.forEachIndexed { index, label ->
            FilterChip(selected = selected == index, onClick = { choose(index) },
                label = { Text(label) }, modifier = Modifier.heightIn(min = 48.dp))
        }
    }
}
