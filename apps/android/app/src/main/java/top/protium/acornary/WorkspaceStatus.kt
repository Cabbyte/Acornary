package top.protium.acornary

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp

@Composable
internal fun PendingStatus(state: TerminalState, model: TerminalViewModel) {
    val operation = state.pending.firstOrNull() ?: return
    val checking = state.checkingKey == operation.key
    val retry = state.retryKey == operation.key
    val progressing = state.busy || checking
    val text = when {
        checking -> "正在核对"
        state.busy -> "正在记录"
        !state.online -> "离线 · 联网后核对"
        retry -> "未查到结果"
        else -> "结果待核对"
    }
    val colors = MaterialTheme.colorScheme
    Surface(color = if (progressing) colors.primaryContainer else colors.tertiaryContainer,
        contentColor = if (progressing) colors.onPrimaryContainer else colors.onTertiaryContainer,
        shape = MaterialTheme.shapes.small) {
        Row(Modifier.fillMaxWidth().heightIn(min = 44.dp).padding(horizontal = 10.dp),
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            AcIcon(if (progressing) AcGlyph.CLOCK else AcGlyph.ALERT)
            Column(Modifier.weight(1f).padding(vertical = 4.dp).semantics { liveRegion = LiveRegionMode.Polite }) {
                Text(text, style = MaterialTheme.typography.labelMedium)
                Text(operation.description(state.snapshot?.items.orEmpty()), style = MaterialTheme.typography.bodyMedium,
                    maxLines = 2, overflow = TextOverflow.Ellipsis)
            }
            if (state.online && !progressing) {
                TextButton(onClick = { model.resolve(operation, retry) },
                    colors = ButtonDefaults.textButtonColors(contentColor = colors.onTertiaryContainer)) {
                    Text(if (retry) "重试同一笔" else "核对结果")
                }
            }
        }
    }
}

@Composable
internal fun LookupStatus(
    scannedId: String?, scanning: Boolean, state: TerminalState, model: TerminalViewModel, browse: () -> Unit
) {
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(12.dp),
        verticalArrangement = Arrangement.Center, horizontalAlignment = Alignment.CenterHorizontally) {
        if (scannedId == null) {
            AcIcon(AcGlyph.SCAN)
            if (scanning) Text("对准松仓标签", modifier = Modifier.padding(top = 8.dp))
            else TextButton(onClick = browse) { Text("查看物品") }
        } else {
            ItemCode(scannedId.takeLast(6))
            val error = state.lookupError
            Text(error ?: "正在核对物品…", modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite })
            if (error != null) TextButton(onClick = { model.select(scannedId) }) { Text("重试") }
        }
    }
}
