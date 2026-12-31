export class PayslipService {
  /**
   * Extract dominant color from logo buffer for payslip branding.
   */
  static extractDominantColor(logoBuffer: Buffer): string {
    try {
      const sampleSize = 1000;
      const colors: { r: number; g: number; b: number }[] = [];

      for (let i = 0; i < Math.min(logoBuffer.length - 2, sampleSize * 3); i += 3) {
        const r = logoBuffer[i];
        const g = logoBuffer[i + 1];
        const b = logoBuffer[i + 2];

        if (r > 240 && g > 240 && b > 240) continue;
        if (r < 15 && g < 15 && b < 15) continue;

        colors.push({ r, g, b });
      }

      if (colors.length === 0) {
        return '#111827';
      }

      const avgR = colors.reduce((sum, color) => sum + color.r, 0) / colors.length;
      const avgG = colors.reduce((sum, color) => sum + color.g, 0) / colors.length;
      const avgB = colors.reduce((sum, color) => sum + color.b, 0) / colors.length;

      const enhanceFactor = 1.2;
      const enhancedR = Math.min(255, Math.round(avgR * enhanceFactor));
      const enhancedG = Math.min(255, Math.round(avgG * enhanceFactor));
      const enhancedB = Math.min(255, Math.round(avgB * enhanceFactor));
      const toHex = (value: number) => value.toString(16).padStart(2, '0');

      return `#${toHex(enhancedR)}${toHex(enhancedG)}${toHex(enhancedB)}`;
    } catch (error) {
      console.error('Error extracting dominant color:', error);
      return '#111827';
    }
  }
}
