import * as LocalAuthentication from 'expo-local-authentication';

export interface Biometrics {
  /** Qurilmada barmoq izi / Face ID bor va sozlangan. */
  available(): Promise<boolean>;
  authenticate(prompt: string, cancelLabel: string): Promise<boolean>;
}

export const deviceBiometrics: Biometrics = {
  async available() {
    try {
      return (
        (await LocalAuthentication.hasHardwareAsync()) &&
        (await LocalAuthentication.isEnrolledAsync())
      );
    } catch {
      return false;
    }
  },
  async authenticate(prompt, cancelLabel) {
    try {
      const result = await LocalAuthentication.authenticateAsync({
        promptMessage: prompt,
        cancelLabel,
        // Qurilma paroli bilan chetlab o'tish yo'q: zaxira yo'li — ilovaning o'z PIN'i.
        disableDeviceFallback: true,
      });
      return result.success;
    } catch {
      return false;
    }
  },
};
