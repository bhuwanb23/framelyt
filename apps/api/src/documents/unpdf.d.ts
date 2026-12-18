// unpdf ships .d.mts types that this project's moduleResolution cannot
// resolve; declare the small surface used by DocumentExportService.
declare module "unpdf" {
  export function extractText(
    data: Uint8Array,
    options?: { mergePages?: boolean },
  ): Promise<{ totalPages: number; text: string | string[] }>;
}
