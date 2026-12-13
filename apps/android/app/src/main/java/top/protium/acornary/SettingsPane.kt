package top.protium.acornary

import android.app.AlarmManager
import androidx.activity.ComponentActivity
import android.content.Intent
import android.net.Uri
import android.provider.Settings
import androidx.compose.foundation.clickable
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.toggleable
import androidx.compose.ui.semantics.Role
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle

@Composable internal fun SettingsPane(state:TerminalState,prefs:TerminalPrefs,model:TerminalViewModel,activity:ComponentActivity,switch:()->Unit,login:()->Unit,printer:()->Unit) {
    val page by model.settingsPage.collectAsStateWithLifecycle()
    val device by model.printer.state.collectAsStateWithLifecycle()
    var maintenance by remember {mutableStateOf("")}
    val review by model.printJournal.state.collectAsStateWithLifecycle()
    var leaving by remember(state.session?.scope) { mutableStateOf<String?>(null) }
    val pendingPrints = review?.takeIf { it.id != null }?.pages?.count {
        it.status in setOf("PENDING", "SENDING", "UNCERTAIN")
    } ?: 0
    if (leaving != null) {
        val changing = leaving == "switch"
        val blocked = state.busy || state.pending.isNotEmpty() || device.busy || device.uncertain || review?.busy == true ||
            review?.pages?.any { it.status == "UNCERTAIN" } == true
        AlertDialog(
            onDismissRequest = { leaving = null },
            title = { Text(if (changing) "退出后重新选择家庭？" else "退出当前账号？") },
            text = {
                Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("退出将清除本机的库存缓存和打印记录，云端库存会保留。")
                    if (changing) Text("需要在浏览器中重新登录。取消登录也会保持退出状态。")
                    if (pendingPrints > 0) Text("还有 $pendingPrints 张标签未完成，退出后无法从本机继续。")
                    if (blocked) Text("请先完成正在进行的操作，核对库存和打印结果。", color = MaterialTheme.colorScheme.tertiary)
                }
            },
            confirmButton = {
                TextButton(onClick = {
                    leaving = null
                    if (changing) switch() else model.logout()
                }, enabled = !blocked) { Text(if (changing) "退出并重新选择" else "确认退出") }
            },
            dismissButton = { TextButton(onClick = { leaving = null }) { Text("取消") } }
        )
    }
    LaunchedEffect(page,prefs.enabled) {if(page=="device") maintenance=kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) {TerminalMaintenance.apply(activity,prefs.enabled)}}
    val title=when(page) {"account"->"账号与家庭";"terminal"->"终端与唤醒";"appearance"->"外观";"device"->"设备状态";else->"设置"}
    Column(Modifier.fillMaxSize()) {
        Row(Modifier.heightIn(min=48.dp),verticalAlignment=Alignment.CenterVertically) {
            if(page!="root") IconButton(onClick={model.settingsPage.value="root"}) {AcIcon(AcGlyph.BACK,"返回设置")}
            Text(title,style=MaterialTheme.typography.titleLarge)
        }
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState())) {
            if(page=="root") {
                SettingsLink("账号与家庭",state.session?.let {"${it.account.name} · ${it.household.name}"}?:"尚未登录") {model.settingsPage.value="account"}
                SettingsLink("打印机", "${if(device.connected) "已连接" else if(device.keepConnected) "自动重连" else "连接已暂停"} · ${LabelSize.from(prefs.labelSize).title}",printer)
                SettingsLink("终端与唤醒",if(prefs.enabled) "60 秒待机 · 双击唤醒" else "终端模式已暂停") {model.settingsPage.value="terminal"}
                SettingsLink("外观",when(prefs.theme){"light"->"浅色";"dark"->"深色";else->"跟随系统"}) {model.settingsPage.value="appearance"}
                TextButton(onClick={model.settingsPage.value="device"},modifier=Modifier.heightIn(min=48.dp)) {AcIcon(AcGlyph.INFO);Spacer(Modifier.width(8.dp));Text("设备状态")}
            } else when(page) {
                "account" -> {
                    Text(state.session?.account?.name?:"尚未登录",style=MaterialTheme.typography.titleMedium,modifier=Modifier.padding(vertical=8.dp))
                    Text(state.session?.household?.let {"${it.name} · ${it.timezone}"}?:"使用现有松仓账号连接家庭")
                    if(state.session==null) Button(onClick=login,shape=MaterialTheme.shapes.small,modifier=Modifier.padding(top=12.dp).heightIn(min=48.dp)) {Text("登录松仓")}
                    else {
                        TextButton(onClick = { leaving = "switch" },modifier=Modifier.heightIn(min=48.dp)) {Text("切换家庭")}
                        TextButton(onClick = { leaving = "logout" },modifier=Modifier.heightIn(min=48.dp)) {AcIcon(AcGlyph.LOGOUT);Spacer(Modifier.width(8.dp));Text("退出账号")}
                    }
                }
                "terminal" -> {
                    SettingsSwitch("终端模式","60 秒无操作后待机；插电约 5 分钟同步",prefs.enabled) {next->model.preferences {it.copy(enabled=next)}}
                    SettingsSwitch("挥手唤醒","短暂遮住前摄旁的感应器再移开，也可双击唤醒",prefs.wave,prefs.enabled) {next->model.preferences {it.copy(wave=next)}}
                    Text("待机屏显示", style = MaterialTheme.typography.titleSmall, modifier = Modifier.padding(top = 10.dp))
                    listOf("details" to "物品明细", "counts" to "仅提醒数量", "clock" to "仅时钟").forEach { (key, text) ->
                        OptionRow(text, prefs.ambientMode == key) { model.preferences { it.copy(ambientMode = key) } }
                    }
                }
                "appearance" -> listOf("system" to "跟随系统","light" to "浅色","dark" to "深色").forEach {(key,text)->
                    OptionRow(text, prefs.theme == key) { model.preferences { it.copy(theme = key) } }
                }
                "device" -> {
                    Text(SyncScheduler.description(activity),modifier=Modifier.padding(vertical=8.dp))
                    Text("最后同步：${friendlyDate(state.snapshot?.synced_at,state.session?.household?.timezone)}",style=MaterialTheme.typography.bodySmall)
                    TextButton(onClick={model.refresh()},enabled=state.session!=null&&!state.syncing,modifier=Modifier.heightIn(min=48.dp)) {AcIcon(AcGlyph.REFRESH);Spacer(Modifier.width(8.dp));Text("刷新库存")}
                    if(!activity.getSystemService(AlarmManager::class.java).canScheduleExactAlarms()) TextButton(onClick={activity.startActivity(Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,Uri.parse("package:${activity.packageName}")))}) {Text("允许精确同步闹钟")}
                    HorizontalDivider()
                    Text("$maintenance\nPixel 3 · Android ${android.os.Build.VERSION.RELEASE}\n松仓终端 ${BuildConfig.VERSION_NAME}",style=MaterialTheme.typography.bodySmall,modifier=Modifier.padding(vertical=12.dp))
                    TextButton(onClick={activity.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,Uri.parse("package:${activity.packageName}")))}) {Text("系统权限与应用设置")}
                }
            }
        }
    }
}
@Composable private fun SettingsLink(title:String,summary:String,onClick:()->Unit) {
    ListItem(headlineContent={Text(title,style=MaterialTheme.typography.titleSmall)},supportingContent={Text(summary,style=MaterialTheme.typography.bodySmall,maxLines=1,overflow=androidx.compose.ui.text.style.TextOverflow.Ellipsis)},
        trailingContent={AcIcon(AcGlyph.BACK,modifier=Modifier.rotate(180f))},modifier=Modifier.clickable(onClick=onClick))
    HorizontalDivider()
}
@Composable private fun SettingsSwitch(title:String,summary:String,checked:Boolean,enabled:Boolean=true,onChange:(Boolean)->Unit) {
    ListItem(headlineContent={Text(title)},supportingContent={Text(summary,style=MaterialTheme.typography.bodySmall)},
        modifier = Modifier.toggleable(checked, enabled, Role.Switch, onValueChange = onChange),
        trailingContent={Switch(checked,null,enabled=enabled)})
}
@Composable private fun OptionRow(text: String, checked: Boolean, choose: () -> Unit) {
    Row(Modifier.fillMaxWidth().heightIn(min = 48.dp).selectable(checked, role = Role.RadioButton, onClick = choose)
        .padding(horizontal = 12.dp), verticalAlignment = Alignment.CenterVertically) {
        RadioButton(selected = checked, onClick = null)
        Spacer(Modifier.width(12.dp))
        Text(text)
    }
}
