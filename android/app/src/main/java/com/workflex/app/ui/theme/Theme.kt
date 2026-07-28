package com.workflex.app.ui.theme

import android.app.Activity
import android.os.Build
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.dynamicDarkColorScheme
import androidx.compose.material3.dynamicLightColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.core.view.WindowCompat

private val DarkColorScheme = darkColorScheme(
    primary = DarkPrimary,
    onPrimary = PureBlack,
    primaryContainer = DarkGoldBg,
    onPrimaryContainer = BrightGold,
    secondary = DarkSecondary,
    onSecondary = PureBlack,
    secondaryContainer = MediumGray,
    onSecondaryContainer = VibrantGold,
    tertiary = DarkTertiary,
    background = DarkBackground,
    onBackground = GoldWhite,
    surface = DarkSurface,
    onSurface = GoldWhite,
    surfaceVariant = LightGray,
    onSurfaceVariant = BrightGold
)

private val LightColorScheme = lightColorScheme(
    primary = VibrantGold,
    onPrimary = Color.White,
    primaryContainer = SoftGold,
    onPrimaryContainer = PureBlack,
    secondary = DeepGold,
    onSecondary = Color.White,
    secondaryContainer = Color(0xFFFFE8CC),
    onSecondaryContainer = PureBlack,
    tertiary = RichGold,
    onTertiary = Color.White,
    tertiaryContainer = Color(0xFFFFE082),
    onTertiaryContainer = PureBlack,
    background = Color.White,
    onBackground = PureBlack,
    surface = Color.White,
    onSurface = PureBlack,
    surfaceVariant = SoftGray,
    onSurfaceVariant = DarkGray,
    outline = Color(0xFFBDBDBD),
    error = Color(0xFFD32F2F),
    onError = Color.White
)

@Composable
fun WorkFlexTheme(
    darkTheme: Boolean = false,  // Default to light theme for more stylish appearance
    dynamicColor: Boolean = false,  // Disable dynamic colors to use our brand colors
    content: @Composable () -> Unit
) {
    val colorScheme = when {
        dynamicColor && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S -> {
            val context = LocalContext.current
            if (darkTheme) dynamicDarkColorScheme(context) else dynamicLightColorScheme(context)
        }
        darkTheme -> DarkColorScheme
        else -> LightColorScheme
    }
    
    val view = LocalView.current
    if (!view.isInEditMode) {
        SideEffect {
            val window = (view.context as Activity).window
            // Use WindowCompat for edge-to-edge compatibility (Android 15+)
            WindowCompat.setDecorFitsSystemWindows(window, false)
            val insetsController = WindowCompat.getInsetsController(window, view)
            if (insetsController != null) {
                insetsController.isAppearanceLightStatusBars = true
            }
        }
    }

    MaterialTheme(
        colorScheme = colorScheme,
        typography = Typography,
        content = content
    )
}
