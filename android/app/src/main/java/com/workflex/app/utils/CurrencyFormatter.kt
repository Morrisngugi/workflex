package com.workflex.app.utils

import java.text.DecimalFormat
import java.text.DecimalFormatSymbols
import java.util.Locale

/**
 * Utility object for formatting currency values consistently across the Android app
 */
object CurrencyFormatter {
    /**
     * Format a number as currency with comma separators
     * @param amount The numeric amount to format
     * @param currency Optional currency code (default: "KES")
     * @param decimals Number of decimal places (default: 2)
     * @return Formatted currency string (e.g., "KES 100,000.00")
     */
    fun formatCurrency(
        amount: Double,
        currency: String = "KES",
        decimals: Int = 2
    ): String {
        val symbols = DecimalFormatSymbols(Locale("en", "KE"))
        symbols.decimalSeparator = '.'
        symbols.groupingSeparator = ','
        
        val pattern = if (decimals == 0) "#,##0" else "#,##0." + "0".repeat(decimals)
        val decimalFormat = DecimalFormat(pattern, symbols)
        
        return "$currency ${decimalFormat.format(amount)}"
    }

    /**
     * Format a number with comma separators (no currency symbol)
     * @param amount The numeric amount to format
     * @param decimals Number of decimal places (default: 0)
     * @return Formatted number string (e.g., "100,000")
     */
    fun formatNumberWithCommas(
        amount: Double,
        decimals: Int = 0
    ): String {
        val symbols = DecimalFormatSymbols(Locale("en", "KE"))
        symbols.decimalSeparator = '.'
        symbols.groupingSeparator = ','
        
        val pattern = if (decimals == 0) "#,##0" else "#,##0." + "0".repeat(decimals)
        val decimalFormat = DecimalFormat(pattern, symbols)
        
        return decimalFormat.format(amount)
    }
}
