package top.protium.acornary

import android.app.Application
import android.content.pm.ActivityInfo
import androidx.activity.enableEdgeToEdge
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.compose.foundation.layout.*
import androidx.compose.material3.Surface
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import androidx.test.platform.app.InstrumentationRegistry
import android.graphics.Bitmap
import java.io.File
import java.time.Instant
import org.junit.Rule
import org.junit.Test
import org.junit.Before
import org.junit.After
import kotlinx.coroutines.runBlocking

/** Fixture UI only; never submit a real inventory command. Full suite runs on the isolated emulator. */
class WorkspaceDesignTest {
 @get:Rule val compose=createAndroidComposeRule<TerminalTestActivity>()
 private var originalDraft=""
 @Before fun preserveInputDraft()=runBlocking {
  InstrumentationRegistry.getInstrumentation().targetContext.terminal.preferences.update {originalDraft=it.draft;it}
 }
 @After fun restoreInputDraft()=runBlocking {
  InstrumentationRegistry.getInstrumentation().targetContext.terminal.preferences.update {it.copy(draft=originalDraft)}
 }
 private val item=StockItem("item_11111111-1111-4111-8111-000000000001","原味鲜奶",1,location="厨房 / 冰箱 / 冷藏",remaining=Amount("500","mL"),accuracy="ESTIMATED",specification="500 mL / 盒",opening_state="SEALED",expiry_kind="USE_BY",expiry_date="2026-11-15",label_updated_at=Instant.now().toString())
 private val household=Household("fixture","布局测试家庭","Asia/Shanghai")
 private val fixture=TerminalState(loading=false,online=true,session=SessionContext(Account("fixture","测试"),household),snapshot=StockSnapshot(household=household,synced_at=Instant.now().toString(),intake_batches=listOf(IntakeBatch("operation_fixture",Instant.now().toString(),listOf(item.id,"item_11111111-1111-4111-8111-000000000002"))),items=listOf(item,item.copy(id="item_11111111-1111-4111-8111-000000000002",name="长名称测试：家庭常备低糖酸奶原味大包装"))),selected=item)
 private fun model()=TerminalViewModel(InstrumentationRegistry.getInstrumentation().targetContext.applicationContext as Application)
 private fun screenshot(name:String) {
  compose.waitForIdle()
  InstrumentationRegistry.getInstrumentation().waitForIdleSync()
  android.os.SystemClock.sleep(350) // Let the window manager finish rotation and display the drawn frame.
  val ctx=InstrumentationRegistry.getInstrumentation().targetContext
  val file=File(ctx.getExternalFilesDir("design-qa"),name+".png");file.parentFile!!.mkdirs()
  val bitmap=InstrumentationRegistry.getInstrumentation().uiAutomation.takeScreenshot()
  file.outputStream().use {bitmap.compress(Bitmap.CompressFormat.PNG,100,it)}
  bitmap.recycle()
  // Fixture-only evidence survives Gradle's removal of the isolated test application.
  val automation=InstrumentationRegistry.getInstrumentation().uiAutomation
  for(command in listOf("mkdir -p /sdcard/Download/acornary-design-qa", "cp ${file.absolutePath} /sdcard/Download/acornary-design-qa/$name.png")) {
   android.os.ParcelFileDescriptor.AutoCloseInputStream(automation.executeShellCommand(command)).use {it.readBytes()}
  }
 }
 private fun workspace(width:Int=785,height:Int=400,scale:Float=1f,reverse:Boolean=false,dark:Boolean=false) {
  val model=model()
  compose.activityRule.scenario.onActivity {
   // Match MainActivity. With adjustPan, Compose can report items behind the IME as visible.
   it.enableEdgeToEdge()
   it.requestedOrientation=if(reverse)ActivityInfo.SCREEN_ORIENTATION_REVERSE_LANDSCAPE else ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE
  }
  compose.setContent {
   val density=LocalDensity.current
   CompositionLocalProvider(LocalDensity provides Density(density.density,scale)) {
    AcornaryTheme(if(dark)"dark" else "light") {
     Box(Modifier.fillMaxSize(),contentAlignment=androidx.compose.ui.Alignment.Center) {
      Surface(Modifier.widthIn(max=width.dp).fillMaxWidth().heightIn(max=height.dp).fillMaxHeight()) {TerminalWorkspace(fixture,model,compose.activity)}
     }
    }
   }
  }
 }
 private fun assertAboveKeyboard(node: SemanticsNodeInteraction) {
  val bottom=node.fetchSemanticsNode().boundsInWindow.bottom
  compose.runOnIdle {
   val root=compose.activity.window.decorView
   val keyboard=ViewCompat.getRootWindowInsets(root)?.getInsets(WindowInsetsCompat.Type.ime())?.bottom ?: 0
   org.junit.Assert.assertTrue("内容被键盘遮挡，底边 $bottom，键盘顶边 ${root.height-keyboard}", bottom <= root.height-keyboard+1)
  }
 }
 @Test fun recentDualPaneOn600dpAndLargeFontsKeepsActionsVisible() {
  workspace(600,360,1.5f,true)
  compose.onNodeWithText("最近",useUnmergedTree=true).assertIsDisplayed()
  compose.onNodeWithText("消耗",useUnmergedTree=true).assertIsDisplayed()
  compose.onNodeWithContentDescription("批量打印当前结果").assertIsDisplayed()
  compose.onNodeWithText("临期提醒").assertDoesNotExist()
  compose.onNode(hasText(item.name) and isSelected() and hasClickAction()).assertIsDisplayed()
  screenshot("workspace-600-reverse-150")
 }
 @Test fun normalAndDarkBrandWorkspaceUsesSameCompactNavigation() {
  workspace(dark=true)
  compose.onNodeWithText("物品",useUnmergedTree=true).assertIsDisplayed()
  compose.onNodeWithText("扫码",useUnmergedTree=true).assertIsDisplayed()
  compose.onNodeWithText("设置",useUnmergedTree=true).assertIsDisplayed()
  screenshot("workspace-pixel3-dark")
 }
 @Test fun mediumFontAndConsumptionKeyboardKeepBothExplicitSubmitsVisible() {
  workspace(scale=1.3f)
  screenshot("workspace-pixel3-light-130")
  compose.onNodeWithText("消耗",useUnmergedTree=true).performClick()
  compose.onNodeWithText("估计消耗量").performClick().performTextInput("50")
  compose.onNodeWithText("mL",useUnmergedTree=true).assertExists()
  android.os.SystemClock.sleep(500)
  compose.waitForIdle()
  compose.onNodeWithText("整件用完",useUnmergedTree=true).assertIsDisplayed()
  compose.onNodeWithText("记录消耗",useUnmergedTree=true).assertIsDisplayed()
  compose.onNode(hasText("整件用完") and hasClickAction()).assertIsNotEnabled()
  compose.onNodeWithText("约 500 → 约 450 mL",substring=true,useUnmergedTree=true).assertExists()
  val minimum=with(compose.density) {48.dp.toPx()}
  for(label in listOf("整件用完","记录消耗")) {
   val bounds=compose.onNode(hasText(label) and hasClickAction()).fetchSemanticsNode().boundsInRoot
   org.junit.Assert.assertTrue("$label 必须保留完整触控高度",bounds.height>=minimum-1)
  }
  screenshot("consumption-keyboard-130")
 }
 @Test fun batchEntryAndScannerResetDoNotRetainThePreviousActions() {
  workspace()
  compose.onNodeWithText("查看并打印 2 张",useUnmergedTree=true).assertIsDisplayed()
  screenshot("intake-receipt")
  compose.onNodeWithText("扫码").performClick()
  compose.onNode(hasText("对准松仓标签") or hasText("查看物品")).assertIsDisplayed()
  compose.onNodeWithText("消耗").assertDoesNotExist()
  compose.onNodeWithText("开封").assertDoesNotExist()
 }
 @Test fun searchReplacesToolbarRatherThanAddingAnotherRow() {
  workspace()
  compose.onNodeWithContentDescription("搜索物品").performClick()
  val field=compose.onNodeWithTag("inventory-search")
  field.assertIsDisplayed().performTextInput("牛奶")
  compose.onNodeWithContentDescription("退出搜索").assertIsDisplayed()
  compose.onNodeWithText("消耗").assertDoesNotExist()
  compose.onNodeWithText("开封").assertDoesNotExist()
  compose.onNodeWithContentDescription("打印标签").assertDoesNotExist()
  screenshot("workspace-search-keyboard")
  field.assertIsFocused()
  compose.onNodeWithText("没有符合条件的物品").assertIsDisplayed()
  val expand=compose.onNodeWithText("在全部物品中搜索").assertIsDisplayed()
  assertAboveKeyboard(expand)
  expand.performTouchInput { click() }
  field.assertTextContains("牛奶").performTextReplacement("鲜奶")
  val result = compose.onNode(hasText(item.name) and hasClickAction())
  result.assertIsDisplayed()
  val height = result.fetchSemanticsNode().boundsInRoot.height
  org.junit.Assert.assertTrue("键盘上方首条结果至少 48 dp", height >= with(compose.density) { 48.dp.toPx() } - 1)
  screenshot("workspace-search-match")
  assertAboveKeyboard(result)
  result.performTouchInput { click() }
  field.assertIsNotFocused().assertTextContains("鲜奶")
 }
 @Test fun reverseLandscapeSearchKeepsQueryWhenKeyboardCloses() {
  workspace(width=600, scale=1.5f, reverse=true)
  compose.onNodeWithContentDescription("搜索物品").performClick()
  val field=compose.onNodeWithTag("inventory-search")
  field.performTextInput("鲜奶")
  screenshot("workspace-search-large")
  val row=compose.onNode(hasText(item.name) and hasClickAction())
  assertAboveKeyboard(row.assertIsDisplayed())
  field.performImeAction()
  compose.waitForIdle()
  field.assertIsNotFocused().assertTextContains("鲜奶")
  row.assertIsDisplayed()
 }
 @Test fun batchPreviewAndStopLayoutHaveSinglePrimaryAction() {
  val model=model()
  val pages=listOf(BatchLabel(item,printFingerprint(item,LabelSize.SMALL)),BatchLabel(item.copy(id="item_11111111-1111-4111-8111-000000000002",name="新的测试标签"),"fixture2"))
  val review=BatchReview("fixture:fixture",LabelSize.SMALL,2,pages,pages.map {it.item.id}.toSet())
  compose.activityRule.scenario.onActivity {it.requestedOrientation=ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE}
  compose.setContent {
   AcornaryTheme("dark") {
    Surface { Column(Modifier.fillMaxSize().padding(12.dp)) { BatchPrintPane(review,model) {} } }
   }
  }
  compose.onNodeWithText("连接 D101").assertIsDisplayed().assertIsEnabled()
  compose.onNodeWithText("已选 2 张").assertIsDisplayed()
  compose.onNodeWithText("本机未记录").assertDoesNotExist()
  screenshot("batch-preview")
 }

 @Test fun consumingTheRemainingBalanceNamesTheOutcomeBeforeSubmit() {
  workspace()
  compose.onNodeWithText("消耗").performClick()
  val field=compose.onNodeWithText("估计消耗量")
  field.performTextReplacement("501")
  compose.onNodeWithText("记录消耗").assertIsNotEnabled()
  compose.onNodeWithText("最多 500 mL").assertExists()
  field.performTextReplacement("500")
  compose.onNodeWithText("最多 500 mL").assertDoesNotExist()
  compose.onNodeWithText("约 500 → 0 mL（估计）",substring=true,useUnmergedTree=true).assertExists()
  compose.onNodeWithText("确认整件用完").assertIsEnabled()
  compose.onNodeWithText("整件用完").assertIsNotEnabled()
 }
}
