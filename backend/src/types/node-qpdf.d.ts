declare module 'node-qpdf' {
  export interface EncryptOptions {
    password: string;
    outputFile?: string;
    restrictions?: {
      print?: 'full' | 'low' | 'none';
      modify?: 'all' | 'annotate' | 'form' | 'assembly' | 'none';
      extract?: 'y' | 'n';
      annotate?: 'y' | 'n';
      fillin?: 'y' | 'n';
      modifyOther?: 'y' | 'n';
      useAes?: 'y' | 'n';
    };
  }

  export function encrypt(inputFile: string, options: EncryptOptions): Promise<void>;
}
