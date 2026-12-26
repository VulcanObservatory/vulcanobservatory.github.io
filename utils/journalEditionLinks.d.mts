export interface EditionFiles { file?: string; html?: string; data_json?: string; data_csv?: string }
export function journalEditionLinks(base: string, issue: EditionFiles, city?: string): { pdf: string | null; html: string | null; json: string | null; csv: string | null; externalPdf: boolean }
