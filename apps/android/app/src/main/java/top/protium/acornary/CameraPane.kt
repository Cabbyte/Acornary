package top.protium.acornary

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.view.PreviewView
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.currentStateAsState
import kotlinx.coroutines.delay
import java.util.Locale

@Composable
@OptIn(ExperimentalLayoutApi::class)
fun CameraPane(onItem: (String) -> Unit, onActive: (Boolean) -> Unit, onReset: () -> Unit = {}) {
    val context = LocalContext.current
    val lifecycle = LocalLifecycleOwner.current
    val lifecycleState by lifecycle.lifecycle.currentStateAsState()
    var allowed by remember { mutableStateOf(false) }
    var denied by remember { mutableStateOf(false) }
    val permission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) {
        allowed = it
        denied = !it
    }
    var result by remember { mutableStateOf<String?>(null) }
    var itemRead by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var attempt by remember { mutableIntStateOf(0) }
    var automaticZoom by remember { mutableStateOf(true) }
    var zoom by remember { mutableFloatStateOf(1f) }
    var maxZoom by remember { mutableFloatStateOf(1f) }
    var zoomMenu by remember { mutableStateOf(false) }
    var session by remember { mutableStateOf<FrontScanner?>(null) }
    val currentAuto by rememberUpdatedState(automaticZoom)
    val currentItem by rememberUpdatedState(onItem)
    val currentActive by rememberUpdatedState(onActive)
    LaunchedEffect(lifecycleState) {
        allowed = ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED
    }
    val active = allowed && lifecycleState.isAtLeast(Lifecycle.State.RESUMED) && !itemRead && result == null && error == null
    DisposableEffect(active) { currentActive(active); onDispose { currentActive(false) } }
    LaunchedEffect(active, attempt) { if (active) { delay(120_000); result = "扫描已暂停" } }
    Column(Modifier.fillMaxSize().then(if (active) Modifier else Modifier.verticalScroll(rememberScrollState())), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        if (!allowed) {
            Text("前摄扫码", style = MaterialTheme.typography.titleMedium)
            Text("图像不保存、不上传。")
            Button(onClick = { permission.launch(Manifest.permission.CAMERA) }) { Text("允许使用相机") }
            if (denied) TextButton(onClick = { context.startActivity(Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${context.packageName}"))) }) { Text("打开权限设置") }
        } else {
            if (active) {
                var showHint by remember { mutableStateOf(false) }
                var showFocusTip by remember { mutableStateOf(false) }
                LaunchedEffect(attempt) { delay(6_000); showFocusTip = true }
                LaunchedEffect(showHint) { if (showHint) { delay(2500); showHint = false } }
                val preview = remember { PreviewView(context).apply {
                    implementationMode = PreviewView.ImplementationMode.COMPATIBLE
                    scaleType = PreviewView.ScaleType.FIT_CENTER
                } }
                DisposableEffect(lifecycle, preview, attempt) {
                    var listening = true
                    var hinted = false
                    val currentAttempt = attempt
                    val capture = FrontScanner(context, lifecycle, preview, { currentAuto },
                        { ratio, maximum -> zoom = ratio; maxZoom = maximum },
                        scan@{ match ->
                            if (!listening || currentAttempt != attempt || result != null || itemRead) return@scan
                            listening = !match.stopsScan
                            when (match) {
                                is LabelMatch.Item -> {
                                    itemRead = true
                                    currentItem(match.id)
                                }
                                LabelMatch.PrintTest -> result = "已识别测试标签"
                                LabelMatch.MultipleItems -> error = "请只对准一张标签"
                                LabelMatch.Unrelated -> {
                                    if (hinted) return@scan
                                    hinted = true
                                    showHint = true
                                }
                            }
                        }, { if(listening) error = it })
                    session = capture; capture.start()
                    onDispose { listening=false; session = null; capture.close() }
                }
                Card(Modifier.weight(1f).fillMaxWidth()) {
                    AndroidView({ preview }, Modifier.fillMaxSize().pointerInput(Unit) {
                        detectTapGestures { point -> session?.focus(point.x, point.y) }
                    })
                }
                Row(Modifier.fillMaxWidth(),verticalAlignment=androidx.compose.ui.Alignment.CenterVertically) {
                    Box(Modifier.weight(1f)) {
                        if (showHint || showFocusTip) Text(
                            if (showHint) "非松仓标签" else "点按对焦 · 10–20 cm",
                            style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                    Box {
                        TextButton(onClick={zoomMenu=true}) {Text(if(automaticZoom) "自动 · ${String.format(Locale.ROOT,"%.1f",zoom)}×" else "${String.format(Locale.ROOT,"%.1f",zoom)}×");AcIcon(AcGlyph.DOWN)}
                        DropdownMenu(expanded=zoomMenu,onDismissRequest={zoomMenu=false}) {
                            DropdownMenuItem(text={Text("自动放大")},onClick={automaticZoom=true;session?.zoom(1f);zoomMenu=false})
                            listOf(1f,2f,3f).filter {it<=maxZoom}.forEach {ratio->DropdownMenuItem(text={Text("${ratio.toInt()}×")},onClick={automaticZoom=false;session?.zoom(ratio);zoomMenu=false})}
                        }
                    }
                }
            } else {
                if (!itemRead) Text(error ?: result ?: "相机已暂停", style = MaterialTheme.typography.bodyLarge)
                Button(onClick = { onReset(); itemRead = false; error = null; result = null; attempt++ }) {
                    Text(if (itemRead) "扫描下一件" else "继续扫描")
                }
            }
        }
    }
}
