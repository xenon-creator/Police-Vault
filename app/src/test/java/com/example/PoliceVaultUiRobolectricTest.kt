package com.example

import android.view.WindowManager
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.performTextInput
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36])
class PoliceVaultUiRobolectricTest {

  @get:Rule
  val composeRule = createAndroidComposeRule<MainActivity>()

  @Test
  fun `cold start shows vault setup unlocks and navigates primary tabs with flag secure`() {
    composeRule.waitForIdle()

    // Verify FLAG_SECURE is enforced on MainActivity window
    val flags = composeRule.activity.window.attributes.flags
    assertTrue((flags and WindowManager.LayoutParams.FLAG_SECURE) != 0)

    // Onboarding PIN setup
    composeRule.onNodeWithTag("setup_pin_input").performTextInput("1234")
    composeRule.onNodeWithTag("setup_pin_confirm_input").performTextInput("1234")
    composeRule.onNodeWithTag("setup_vault_button").performScrollTo().performClick()

    // Wait for async PBKDF2 + DataStore write to unlock the vault
    composeRule.waitUntil(timeoutMillis = 10_000L) {
      composeRule.onAllNodesWithTag("home_lock_button").fetchSemanticsNodes().isNotEmpty()
    }
    composeRule.waitForIdle()

    // Home Hub quick actions visible (scroll inside LazyColumn for compact test viewport)
    composeRule.onNodeWithTag("qa_scan_ocr").performScrollTo().assertIsDisplayed()
    composeRule.onNodeWithTag("qa_templates").performScrollTo().assertIsDisplayed()
    composeRule.onNodeWithTag("qa_forensic_suite").performScrollTo().assertIsDisplayed()

    // Navigate across bottom nav tabs
    composeRule.onNodeWithTag("tab_templates").performClick()
    composeRule.waitUntil(timeoutMillis = 5_000L) {
      composeRule.onAllNodesWithTag("templates_add_fab").fetchSemanticsNodes().isNotEmpty()
    }
    composeRule.onNodeWithTag("templates_add_fab").assertIsDisplayed()

    composeRule.onNodeWithTag("tab_scan").performClick()
    composeRule.waitUntil(timeoutMillis = 5_000L) {
      composeRule.onAllNodesWithTag("scan_sample_page").fetchSemanticsNodes().isNotEmpty()
    }
    composeRule.onNodeWithTag("scan_sample_page").performClick()
    composeRule.waitForIdle()
    composeRule.onNodeWithTag("scanner_lazy_list").performScrollToNode(hasTestTag("save_scan_vault_btn"))
    composeRule.onNodeWithTag("save_scan_vault_btn").assertIsDisplayed()

    composeRule.onNodeWithTag("tab_more").performClick()
    composeRule.waitUntil(timeoutMillis = 5_000L) {
      composeRule.onAllNodesWithTag("more_lazy_list").fetchSemanticsNodes().isNotEmpty()
    }
    composeRule.onNodeWithTag("more_lazy_list").performScrollToNode(hasTestTag("more_forensics"))
    composeRule.onNodeWithTag("more_forensics").performClick()
    composeRule.waitUntil(timeoutMillis = 5_000L) {
      composeRule.onAllNodesWithTag("forensic_load_synthetic_btn").fetchSemanticsNodes().isNotEmpty()
    }
    composeRule.onNodeWithTag("forensic_load_synthetic_btn").performScrollTo().assertIsDisplayed()
  }
}
