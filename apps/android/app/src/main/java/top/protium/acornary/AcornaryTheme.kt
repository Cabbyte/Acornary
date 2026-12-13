package top.protium.acornary

import androidx.annotation.DrawableRes
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

// Use semantic pairs so the selected text never inherits primary blue on a tinted surface.
private val light = lightColorScheme(
    primary = Color(0xFF2455EB), onPrimary = Color.White,
    primaryContainer = Color(0xFFEBF1FF), onPrimaryContainer = Color(0xFF2048C4),
    secondary = Color(0xFF2048C4), onSecondary = Color.White,
    secondaryContainer = Color(0xFFEBF1FF), onSecondaryContainer = Color(0xFF2048C4),
    background = Color(0xFFF6F8FB), onBackground = Color(0xFF17212E),
    surface = Color.White, onSurface = Color(0xFF17212E),
    surfaceVariant = Color(0xFFF6F8FB), onSurfaceVariant = Color(0xFF536275),
    outline = Color(0xFF738198), outlineVariant = Color(0xFFDCE3ED), surfaceTint = Color.Transparent,
    surfaceDim = Color(0xFFE2E8F0), surfaceBright = Color.White,
    surfaceContainerLowest = Color.White, surfaceContainerLow = Color(0xFFF9FAFC),
    surfaceContainer = Color(0xFFF6F8FB), surfaceContainerHigh = Color(0xFFEFF3F8),
    surfaceContainerHighest = Color(0xFFE2E8F0),
    tertiary = Color(0xFF804500), onTertiary = Color.White,
    tertiaryContainer = Color(0xFFFFF0CE), onTertiaryContainer = Color(0xFF804500),
    error = Color(0xFFAD2534), onError = Color.White,
    errorContainer = Color(0xFFFFE8EC), onErrorContainer = Color(0xFFAD2534),
    inverseSurface = Color(0xFF17212E), inverseOnSurface = Color(0xFFF6F8FB),
    inversePrimary = Color(0xFFB9CAFF)
)
private val dark = darkColorScheme(
    primary = Color(0xFFB4C6FF), onPrimary = Color(0xFF071B58),
    primaryContainer = Color(0xFF203565), onPrimaryContainer = Color(0xFFDCE6FF),
    secondary = Color(0xFFB4C6FF), onSecondary = Color(0xFF071B58),
    secondaryContainer = Color(0xFF203565), onSecondaryContainer = Color(0xFFDCE6FF),
    background = Color(0xFF10161F), onBackground = Color(0xFFEDF2FA),
    surface = Color(0xFF171E29), onSurface = Color(0xFFEDF2FA),
    surfaceVariant = Color(0xFF202B38), onSurfaceVariant = Color(0xFFB8C4D6),
    outline = Color(0xFF8997AC), outlineVariant = Color(0xFF364354), surfaceTint = Color.Transparent,
    surfaceDim = Color(0xFF10161F), surfaceBright = Color(0xFF303D50),
    surfaceContainerLowest = Color(0xFF10161F), surfaceContainerLow = Color(0xFF171E29),
    surfaceContainer = Color(0xFF1C2634), surfaceContainerHigh = Color(0xFF243143),
    surfaceContainerHighest = Color(0xFF303D50),
    tertiary = Color(0xFFFFCF87), onTertiary = Color(0xFF442700),
    tertiaryContainer = Color(0xFF4B3010), onTertiaryContainer = Color(0xFFFFDFAC),
    error = Color(0xFFFFBAC0), onError = Color(0xFF640012),
    errorContainer = Color(0xFF551C29), onErrorContainer = Color(0xFFFFDADE),
    inverseSurface = Color(0xFFEDF2FA), inverseOnSurface = Color(0xFF17212E),
    inversePrimary = Color(0xFF2455EB)
)

@Composable
internal fun ItemCode(code: String, modifier: Modifier = Modifier) {
    Text(
        text = code,
        modifier = modifier.clearAndSetSemantics { contentDescription = "尾号 $code" },
        style = MaterialTheme.typography.bodyMedium,
        fontFamily = FontFamily.Monospace,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
        softWrap = false
    )
}

@Composable
internal fun CompletionLabel(text: String) {
    Surface(
        color = Color(0xFFC5F65B), contentColor = Color(0xFF192915),
        shape = MaterialTheme.shapes.small
    ) {
        Text(text, style = MaterialTheme.typography.labelMedium, modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp))
    }
}

@Composable fun AcornaryTheme(theme: String = "system", content: @Composable () -> Unit) {
    val isDark = when(theme) { "dark" -> true; "light" -> false; else -> isSystemInDarkTheme() }
    fun style(size:Int,line:Int,weight:FontWeight=FontWeight.Normal)=TextStyle(fontFamily=FontFamily.SansSerif,fontSize=size.sp,lineHeight=line.sp,fontWeight=weight)
    MaterialTheme(colorScheme=if(isDark) dark else light,
        shapes=Shapes(RoundedCornerShape(8.dp),RoundedCornerShape(8.dp),RoundedCornerShape(12.dp),RoundedCornerShape(12.dp),RoundedCornerShape(12.dp)),
        typography=Typography(titleLarge=style(20,26,FontWeight.SemiBold),titleMedium=style(16,22,FontWeight.Medium),titleSmall=style(14,20,FontWeight.SemiBold),
            bodyLarge=style(14,21),bodyMedium=style(14,21),bodySmall=style(12,18),labelLarge=style(14,20,FontWeight.Medium),labelMedium=style(12,16),labelSmall=style(12,16)),content=content)
}
enum class AcGlyph(@param:DrawableRes val resource: Int) {
    ITEMS(R.drawable.ac_items), SCAN(R.drawable.ac_lucide_qr_code), SETTINGS(R.drawable.ac_settings),
    SEARCH(R.drawable.ac_lucide_search), FILTER(R.drawable.ac_lucide_sliders_horizontal), SELECT(R.drawable.ac_lucide_list_checks),
    PRINT(R.drawable.ac_lucide_printer), BACK(R.drawable.ac_lucide_chevron_left), DOWN(R.drawable.ac_lucide_chevron_down),
    CLOSE(R.drawable.ac_lucide_x), REFRESH(R.drawable.ac_lucide_refresh_cw), MORE(R.drawable.ac_lucide_ellipsis),
    LOGOUT(R.drawable.ac_lucide_log_out), CHECK(R.drawable.ac_lucide_check), CLOCK(R.drawable.ac_lucide_clock),
    ALERT(R.drawable.ac_lucide_triangle_alert), INFO(R.drawable.ac_lucide_info)
}
@Composable fun AcIcon(glyph: AcGlyph, description: String? = null, modifier: Modifier = Modifier) {
    Icon(painterResource(glyph.resource),description,modifier.size(20.dp))
}

@Composable internal fun AcPanel(title: String,onClose:()->Unit,content:@Composable androidx.compose.foundation.layout.ColumnScope.()->Unit) {
    androidx.compose.ui.window.Dialog(onDismissRequest=onClose,properties=androidx.compose.ui.window.DialogProperties(usePlatformDefaultWidth=false,decorFitsSystemWindows=false)) {
      Box(Modifier.fillMaxSize().safeDrawingPadding().imePadding(),contentAlignment=androidx.compose.ui.Alignment.Center) {
        Surface(shape=MaterialTheme.shapes.medium,modifier=Modifier.widthIn(max=680.dp).fillMaxWidth(.94f).fillMaxHeight(.94f)) {
            androidx.compose.foundation.layout.Column(Modifier.padding(12.dp)) {
                androidx.compose.foundation.layout.Row(verticalAlignment=androidx.compose.ui.Alignment.CenterVertically) {
                    Text(title,Modifier.weight(1f),style=MaterialTheme.typography.titleLarge)
                    IconButton(onClick=onClose) {AcIcon(AcGlyph.CLOSE,"关闭$title")}
                }
                content()
            }
        }
      }
    }
}
