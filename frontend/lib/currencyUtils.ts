/**
 * Currency formatting utilities for consistent money display across the app
 */

/**
 * Format a number as currency with locale-specific formatting
 * @param amount - The numeric amount to format
 * @param locale - Optional locale code (default: 'en-KE')
 * @param currency - Optional currency code (default: 'KES')
 * @param minimumFractionDigits - Minimum decimal places (default: 0)
 * @returns Formatted currency string (e.g., "KES 100,000" or "KSh 100,000")
 */
export const formatCurrency = (
  amount: number,
  locale: string = 'en-KE',
  currency: string = 'KES',
  minimumFractionDigits: number = 0
): string => {
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: currency,
    minimumFractionDigits,
    maximumFractionDigits: minimumFractionDigits,
  }).format(amount);
};

/**
 * Format a number with comma separators (no currency symbol)
 * Useful for displaying amounts alongside a separate currency label
 * @param amount - The numeric amount to format
 * @param minimumFractionDigits - Minimum decimal places (default: 0)
 * @returns Formatted number string (e.g., "100,000")
 */
export const formatNumberWithCommas = (
  amount: number,
  minimumFractionDigits: number = 0
): string => {
  return new Intl.NumberFormat('en-KE', {
    minimumFractionDigits,
    maximumFractionDigits: minimumFractionDigits,
  }).format(amount);
};
