package com.example.core.designsystem

import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
import com.example.R

// Police Vault Color Palette (P0-S2)
val Obsidian = Color(0xFF090B0F)
val ObsidianElevated = Color(0xFF12161E)
val Graphite = Color(0xFF252A33)
val GraphiteBorder = Color(0xFF343B47)
val Gold = Color(0xFFC8A45D)
val GoldDark = Color(0xFF9C7B3B)
val GoldContainer = Color(0xFF2B2314)
val Steel = Color(0xFFBFC5CC)
val SteelHighContrast = Color(0xFFE6EAF0)
val SteelMuted = Color(0xFF939CA8)
val AlertAmber = Color(0xFFE2A03F)
val CrimsonAlert = Color(0xFFE05A5A)
val EmeraldVerified = Color(0xFF43B581)

val PoliceVaultColorScheme = darkColorScheme(
  primary = Gold,
  onPrimary = Obsidian,
  primaryContainer = GoldContainer,
  onPrimaryContainer = Gold,
  secondary = Steel,
  onSecondary = Obsidian,
  secondaryContainer = Graphite,
  onSecondaryContainer = SteelHighContrast,
  tertiary = AlertAmber,
  onTertiary = Obsidian,
  background = Obsidian,
  onBackground = SteelHighContrast,
  surface = ObsidianElevated,
  onSurface = SteelHighContrast,
  surfaceVariant = Graphite,
  onSurfaceVariant = Steel,
  outline = GraphiteBorder,
  error = CrimsonAlert,
  onError = Obsidian,
)

val HighContrastVaultColorScheme = darkColorScheme(
  primary = Color(0xFFFFD67A),
  onPrimary = Color.Black,
  primaryContainer = Color(0xFF3A2F12),
  onPrimaryContainer = Color(0xFFFFE5A3),
  secondary = Color.White,
  onSecondary = Color.Black,
  secondaryContainer = Color(0xFF1E242E),
  onSecondaryContainer = Color.White,
  tertiary = Color(0xFFFFB74D),
  onTertiary = Color.Black,
  background = Color.Black,
  onBackground = Color.White,
  surface = Color(0xFF0E1117),
  onSurface = Color.White,
  surfaceVariant = Color(0xFF1D222B),
  onSurfaceVariant = Color(0xFFF1F5F9),
  outline = Color(0xFF8C97A8),
  error = Color(0xFFFF7B7B),
  onError = Color.Black,
)

val InterFontFamily = FontFamily(Font(R.font.inter, FontWeight.Normal))
val DevanagariFontFamily = FontFamily(Font(R.font.noto_sans_devanagari, FontWeight.Normal))
val MonoFontFamily = FontFamily(Font(R.font.jetbrains_mono, FontWeight.Normal))

val PoliceVaultTypography = Typography(
  headlineMedium = TextStyle(
    fontFamily = InterFontFamily,
    fontWeight = FontWeight.SemiBold,
    fontSize = 24.sp,
    lineHeight = 32.sp,
    letterSpacing = (-0.2).sp,
  ),
  titleLarge = TextStyle(
    fontFamily = InterFontFamily,
    fontWeight = FontWeight.SemiBold,
    fontSize = 20.sp,
    lineHeight = 28.sp,
  ),
  titleMedium = TextStyle(
    fontFamily = InterFontFamily,
    fontWeight = FontWeight.Medium,
    fontSize = 16.sp,
    lineHeight = 24.sp,
  ),
  bodyLarge = TextStyle(
    fontFamily = InterFontFamily,
    fontWeight = FontWeight.Normal,
    fontSize = 15.sp,
    lineHeight = 22.sp,
  ),
  bodyMedium = TextStyle(
    fontFamily = InterFontFamily,
    fontWeight = FontWeight.Normal,
    fontSize = 14.sp,
    lineHeight = 20.sp,
  ),
  labelMedium = TextStyle(
    fontFamily = InterFontFamily,
    fontWeight = FontWeight.Medium,
    fontSize = 12.sp,
    lineHeight = 16.sp,
  ),
  labelSmall = TextStyle(
    fontFamily = MonoFontFamily,
    fontWeight = FontWeight.Medium,
    fontSize = 11.sp,
    lineHeight = 16.sp,
  ),
)

@Composable
fun PoliceVaultTheme(
  highContrast: Boolean = false,
  content: @Composable () -> Unit,
) {
  MaterialTheme(
    colorScheme = if (highContrast) HighContrastVaultColorScheme else PoliceVaultColorScheme,
    typography = PoliceVaultTypography,
    content = content,
  )
}
