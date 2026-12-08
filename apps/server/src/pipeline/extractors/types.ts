export interface ExtractedSection {
  page: number | null;
  rowRef: number | null;
  text: string;
}

export interface ExtractedDoc {
  sections: ExtractedSection[];
  fullText: string;
  charCount: number;
}

export interface Extractor {
  supports(mime: string): boolean;
  extract(buf: Buffer): Promise<ExtractedDoc>;
}
